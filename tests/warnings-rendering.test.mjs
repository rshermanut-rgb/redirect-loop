import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import test from "node:test";

import { ASSET_PATHS } from "../src/rendering/assets.js";
import { currentWarningNotification } from "../src/ui/hud.js";
import {
  drawWarningWorldEffects,
  sensorPulseFrame,
  shadowPresentation,
  warningBadgeFrame,
  warningStageIndex
} from "../src/rendering/warning-rendering.js";

const WARNING_ASSETS = Object.freeze({
  sensorPulse: {
    path: "assets/visual/effects/sensor_pulse.png",
    width: 288,
    height: 48,
    frameWidth: 48,
    frameHeight: 48,
    frameCount: 6,
    vertical: false
  },
  warningLight: {
    path: "assets/visual/effects/warning_light.png",
    width: 1344,
    height: 192,
    frameWidth: 448,
    frameHeight: 192,
    frameCount: 3,
    vertical: false
  },
  movingShadow: {
    path: "assets/visual/effects/moving_shadow.png",
    width: 384,
    height: 64,
    frameWidth: 96,
    frameHeight: 64,
    frameCount: 4,
    vertical: false
  },
  warningScanlines: {
    path: "assets/visual/effects/warning_scanlines.png",
    width: 16,
    height: 12,
    frameWidth: 16,
    frameHeight: 12,
    frameCount: 1,
    vertical: false
  },
  glitchStrips: {
    path: "assets/visual/effects/glitch_strips.png",
    width: 480,
    height: 64,
    frameWidth: 480,
    frameHeight: 8,
    frameCount: 8,
    vertical: true
  },
  warningSignals: {
    path: "assets/visual/ui/warning_signals.png",
    width: 48,
    height: 12,
    frameWidth: 12,
    frameHeight: 12,
    frameCount: 4,
    vertical: false
  }
});

function paethPredictor(left, up, upperLeft) {
  const prediction = left + up - upperLeft;
  const leftDistance = Math.abs(prediction - left);
  const upDistance = Math.abs(prediction - up);
  const upperLeftDistance = Math.abs(prediction - upperLeft);
  if (leftDistance <= upDistance && leftDistance <= upperLeftDistance) return left;
  if (upDistance <= upperLeftDistance) return up;
  return upperLeft;
}

function decodeRgbaPng(buffer) {
  assert.deepEqual([...buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  let offset = 8;
  let header = null;
  const compressed = [];
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      header = {
        width: data.readUInt32BE(0),
        height: data.readUInt32BE(4),
        bitDepth: data[8],
        colorType: data[9],
        compression: data[10],
        filter: data[11],
        interlace: data[12]
      };
    } else if (type === "IDAT") {
      compressed.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += length + 12;
  }

  assert.ok(header, "PNG is missing IHDR");
  assert.deepEqual(
    [header.bitDepth, header.colorType, header.compression, header.filter, header.interlace],
    [8, 6, 0, 0, 0],
    "warning sheets must be non-interlaced 8-bit RGBA PNGs"
  );
  assert.ok(compressed.length > 0, "PNG is missing image data");

  const bytesPerPixel = 4;
  const stride = header.width * bytesPerPixel;
  const filtered = inflateSync(Buffer.concat(compressed));
  assert.equal(filtered.length, header.height * (stride + 1));
  const pixels = Buffer.alloc(header.height * stride);
  let sourceOffset = 0;
  for (let y = 0; y < header.height; y += 1) {
    const filterType = filtered[sourceOffset];
    sourceOffset += 1;
    assert.ok(filterType >= 0 && filterType <= 4, `unsupported PNG filter ${filterType}`);
    for (let x = 0; x < stride; x += 1) {
      const raw = filtered[sourceOffset + x];
      const destination = y * stride + x;
      const left = x >= bytesPerPixel ? pixels[destination - bytesPerPixel] : 0;
      const up = y > 0 ? pixels[destination - stride] : 0;
      const upperLeft = y > 0 && x >= bytesPerPixel ?
        pixels[destination - stride - bytesPerPixel] : 0;
      let predictor = 0;
      if (filterType === 1) predictor = left;
      if (filterType === 2) predictor = up;
      if (filterType === 3) predictor = Math.floor((left + up) / 2);
      if (filterType === 4) predictor = paethPredictor(left, up, upperLeft);
      pixels[destination] = (raw + predictor) & 0xff;
    }
    sourceOffset += stride;
  }
  return { ...header, pixels };
}

function frameOpaquePixelCount(image, spec, frameIndex) {
  const startX = spec.vertical ? 0 : frameIndex * spec.frameWidth;
  const startY = spec.vertical ? frameIndex * spec.frameHeight : 0;
  let count = 0;
  for (let y = startY; y < startY + spec.frameHeight; y += 1) {
    for (let x = startX; x < startX + spec.frameWidth; x += 1) {
      if (image.pixels[(y * image.width + x) * 4 + 3] === 255) count += 1;
    }
  }
  return count;
}

function warningWorld(status, tick, scheduledStartTick = 4200) {
  return {
    clock: { tick },
    warnings: { status, tick, scheduledStartTick }
  };
}

test("warning stage and badge indices follow the exact CALM-to-breakup order", () => {
  const statuses = ["CALM", "SENSOR_PULSE", "SKY_SHIFT", "SHADOW_PASS", "SIGNAL_BREAKUP"];
  assert.deepEqual(statuses.map((status) => warningStageIndex({ warnings: { status } })),
    [-1, 0, 1, 2, 3]);
  assert.deepEqual(statuses.map((status) => warningBadgeFrame({ warnings: { status } })),
    [0, 0, 1, 2, 3]);
  assert.equal(warningStageIndex(null), -1);
  assert.equal(warningStageIndex({ warnings: { status: "UNKNOWN" } }), -1);
  assert.equal(warningBadgeFrame({ warnings: { status: "UNKNOWN" } }), 0);
});

test("sensor pulse frames are deterministic, bounded, and accelerate by warning stage", () => {
  assert.deepEqual(Array.from({ length: 13 }, (_, offset) =>
    sensorPulseFrame(warningWorld("SENSOR_PULSE", 4200 + offset))),
  [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, null]);

  const alignedPulseTicks = {
    SENSOR_PULSE: [4200, 60],
    SKY_SHIFT: [4350, 40],
    SHADOW_PASS: [4500, 25],
    SIGNAL_BREAKUP: [4650, 15]
  };
  for (const [status, [pulseTick, period]] of Object.entries(alignedPulseTicks)) {
    assert.equal(sensorPulseFrame(warningWorld(status, pulseTick)), 0, status);
    assert.equal(sensorPulseFrame(warningWorld(status, pulseTick + 11)), 5, status);
    assert.equal(sensorPulseFrame(warningWorld(status, pulseTick + 12)), null, status);
    assert.equal(sensorPulseFrame(warningWorld(status, pulseTick + period)), 0, status);
  }

  assert.equal(sensorPulseFrame(warningWorld("CALM", 9000)), null);
  assert.equal(sensorPulseFrame(warningWorld("SIGNAL_BREAKUP", 9000), { reducedMotion: true }), 2);
  assert.equal(sensorPulseFrame({ warnings: { status: "SENSOR_PULSE", tick: 4204,
    scheduledStartTick: 4200 } }), 2, "warning tick is the deterministic fallback without a clock");
});

test("shadow presentation begins only at SHADOW_PASS and quantizes to four frames", () => {
  assert.equal(shadowPresentation(warningWorld("CALM", 9000)), null);
  assert.equal(shadowPresentation(warningWorld("SKY_SHIFT", 4499)), null);
  assert.equal(shadowPresentation({
    clock: { tick: 4500 },
    warnings: { status: "SHADOW_PASS", scheduledStartTick: null }
  }), null);

  assert.deepEqual(shadowPresentation(warningWorld("SHADOW_PASS", 4500)), {
    frame: 0,
    progress: 0
  });
  assert.equal(shadowPresentation(warningWorld("SHADOW_PASS", 4538)).frame, 1);
  assert.deepEqual(shadowPresentation(warningWorld("SHADOW_PASS", 4575)), {
    frame: 2,
    progress: 0.5
  });
  assert.equal(shadowPresentation(warningWorld("SHADOW_PASS", 4613)).frame, 3);
  assert.deepEqual(shadowPresentation(warningWorld("SIGNAL_BREAKUP", 4650)), {
    frame: 3,
    progress: 1
  });
  assert.deepEqual(shadowPresentation(warningWorld("SIGNAL_BREAKUP", 9000), {
    reducedMotion: true
  }), {
    frame: 2,
    progress: 0.48
  });
});

test("warning rendering-state helpers are pure and return only integer frame indices", () => {
  const world = warningWorld("SHADOW_PASS", 4563);
  const before = JSON.parse(JSON.stringify(world));
  const values = [
    warningStageIndex(world),
    warningBadgeFrame(world),
    sensorPulseFrame(world),
    shadowPresentation(world)?.frame
  ].filter((value) => value !== null && value !== undefined);
  assert.ok(values.every(Number.isInteger));
  assert.deepEqual(world, before);
});

test("signal breakup draws one native authored glitch strip only on its deterministic cadence", () => {
  const calls = [];
  const canvas = { width: 480, height: 270 };
  const context = {
    canvas,
    globalAlpha: 1,
    drawImage(image, ...args) { calls.push({ image, args }); },
    restore() {},
    save() {}
  };
  const assets = {
    warningLight: { id: "warningLight" },
    movingShadow: { id: "movingShadow" },
    warningScanlines: { id: "warningScanlines" },
    glitchStrips: { id: "glitchStrips" }
  };
  const scene = { viewport: { x: 16, y: 16, columns: 28, rows: 12, tileSize: 16 } };
  const world = warningWorld("SIGNAL_BREAKUP", 4660);
  drawWarningWorldEffects(context, assets, scene, world);
  const glitchCalls = calls.filter((entry) => entry.image === assets.glitchStrips);
  assert.equal(glitchCalls.length, 1);
  assert.deepEqual(glitchCalls[0].args.slice(2, 4), [480, 8]);
  assert.deepEqual(glitchCalls[0].args.slice(6, 8), [480, 8]);
  assert.ok(glitchCalls[0].args.every(Number.isInteger));

  calls.length = 0;
  drawWarningWorldEffects(context, assets, scene, world, { reducedMotion: true });
  assert.equal(calls.some((entry) => entry.image === assets.glitchStrips), false);
  calls.length = 0;
  drawWarningWorldEffects(context, assets, scene, warningWorld("SIGNAL_BREAKUP", 4661));
  assert.equal(calls.some((entry) => entry.image === assets.glitchStrips), false);
});

test("all coordinated warning sheets are registered, exact-size, transparent RGBA assets", async () => {
  for (const [assetName, spec] of Object.entries(WARNING_ASSETS)) {
    assert.equal(ASSET_PATHS[assetName], spec.path, `${assetName} registry path`);
    const image = decodeRgbaPng(await readFile(spec.path));
    assert.deepEqual([image.width, image.height], [spec.width, spec.height], assetName);
    assert.equal(spec.frameWidth * (spec.vertical ? 1 : spec.frameCount), spec.width, assetName);
    assert.equal(spec.frameHeight * (spec.vertical ? spec.frameCount : 1), spec.height, assetName);
    assert.ok(Number.isInteger(spec.frameCount) && spec.frameCount > 0, assetName);

    const alphaValues = new Set();
    for (let offset = 3; offset < image.pixels.length; offset += 4) {
      alphaValues.add(image.pixels[offset]);
    }
    assert.deepEqual([...alphaValues].sort((a, b) => a - b), [0, 255],
      `${assetName} must use binary alpha and retain genuine transparent background pixels`);
    for (let frame = 0; frame < spec.frameCount; frame += 1) {
      assert.ok(frameOpaquePixelCount(image, spec, frame) > 0,
        `${assetName} frame ${frame} must contain finished visible pixels`);
    }
  }
});

test("warning rendering stays bitmap-based and contains no catastrophe implementation", async () => {
  const source = await readFile("src/rendering/warning-rendering.js", "utf8");
  assert.doesNotMatch(source, /\b(?:fillRect|strokeRect|arc|ellipse|rotate|scale)\s*\(/);
  assert.doesNotMatch(source, /impactTick|countdown|asteroid|destruction|time.?loop|persuasion/i);
});

test("warning notices select the newest authoritative stage event and expire after eighty ticks", () => {
  const world = {
    clock: { tick: 4500 },
    warnings: {
      eventLog: [
        { id: "warning-event-001", tick: 4200, type: "WARNING_SENSOR_PULSE" },
        { id: "warning-event-002", tick: 4350, type: "WARNING_SKY_SHIFT" },
        { id: "warning-event-003", tick: 4500, type: "WARNING_SHADOW_PASS" }
      ]
    }
  };
  assert.deepEqual(currentWarningNotification(world), {
    event: world.warnings.eventLog[2],
    eventType: "WARNING_SHADOW_PASS",
    lines: ["RESEARCH DIRECTORATE", "MOVING SHADOW / ALT UNKNOWN"]
  });
  assert.ok(currentWarningNotification({ ...world, clock: { tick: 4579 } }));
  assert.equal(currentWarningNotification({ ...world, clock: { tick: 4580 } }), null);
});
