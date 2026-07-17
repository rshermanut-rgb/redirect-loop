import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  RESEARCH_SENSOR_FRAME_HEIGHT,
  RESEARCH_SENSOR_FRAME_WIDTH,
  drawResearchSensor,
  researchSensorFrame
} from "../src/rendering/research-rendering.js";
import { currentResearchNotification } from "../src/ui/hud.js";
import { formatResearchSelectionInfo } from "../src/ui/selection-info.js";

test("Research sensor sweep is tick-driven and detection holds its confirmed frame", () => {
  assert.deepEqual([0, 6, 12, 18, 24, 30, 36, 42].map((tick) =>
    researchSensorFrame({ clock: { tick }, research: { status: "MONITORING" } })),
  [0, 1, 2, 3, 4, 3, 2, 1]);
  assert.equal(researchSensorFrame({
    clock: { tick: 9000 },
    research: { status: "UNUSUAL_READING" }
  }), 5);
});

test("Research sensor renders one native frame on integer coordinates without rescaling", () => {
  const calls = [];
  const context = { drawImage: (...args) => calls.push(args) };
  const image = { id: "research-sweep" };
  assert.equal(drawResearchSensor(
    context,
    { researchSensorSweep: image },
    { x: 101.9, y: 42.7 },
    { clock: { tick: 12 }, research: { status: "MONITORING" } }
  ), true);
  assert.deepEqual(calls, [[
    image,
    2 * RESEARCH_SENSOR_FRAME_WIDTH,
    0,
    RESEARCH_SENSOR_FRAME_WIDTH,
    RESEARCH_SENSOR_FRAME_HEIGHT,
    101,
    42,
    RESEARCH_SENSOR_FRAME_WIDTH,
    RESEARCH_SENSOR_FRAME_HEIGHT
  ]]);
});

test("Research sensor selection exposes only monitoring or the unresolved reading", () => {
  const sensor = { ownerId: "MERIDIAN", name: "Meridian Sensor" };
  assert.deepEqual(formatResearchSelectionInfo(sensor, {
    research: { status: "MONITORING" }
  }), [
    "RESEARCH DIRECTORATE | SENSOR",
    "STATUS MONITORING",
    "HIGH ATMOSPHERE | SWEEP ACTIVE"
  ]);
  assert.deepEqual(formatResearchSelectionInfo(sensor, {
    research: { status: "UNUSUAL_READING" }
  }), [
    "RESEARCH DIRECTORATE | SENSOR",
    "STATUS UNUSUAL READING",
    "NOISY RETURN | SOURCE UNKNOWN"
  ]);
  assert.equal(formatResearchSelectionInfo({ ownerId: "FOUNDRY" }, {}), null);
});

test("Research notification is non-blocking, deterministic, and expires after eighty ticks", () => {
  const event = {
    id: "research-event-001",
    tick: 3600,
    factionId: "MERIDIAN",
    type: "MERIDIAN_ANOMALY_DETECTED"
  };
  const world = { clock: { tick: 3600 }, research: { eventLog: [event] } };
  assert.deepEqual(currentResearchNotification(world), {
    event,
    eventType: "MERIDIAN_ANOMALY_DETECTED",
    lines: ["NOISY HIGH-ALT RETURN", "SOURCE UNRESOLVED"]
  });
  assert.ok(currentResearchNotification({ ...world, clock: { tick: 3679 } }));
  assert.equal(currentResearchNotification({ ...world, clock: { tick: 3680 } }), null);
});

test("Research presentation uses only finished bitmap assets and deferred systems stay absent", async () => {
  const [assets, renderer, researchRendering, hud] = await Promise.all([
    readFile("src/rendering/assets.js", "utf8"),
    readFile("src/rendering/renderer.js", "utf8"),
    readFile("src/rendering/research-rendering.js", "utf8"),
    readFile("src/ui/hud.js", "utf8")
  ]);
  assert.match(assets, /research_sensor_sweep\.png/);
  assert.match(assets, /institute_scientist\.png/);
  assert.match(assets, /research_telemetry\.png/);
  assert.match(renderer, /drawResearchSensor/);
  assert.doesNotMatch(researchRendering, /\b(?:fillRect|strokeRect|arc|ellipse|rotate|scale)\s*\(/);
  assert.doesNotMatch(`${researchRendering}\n${hud}`, /asteroid.?impact|destruction|time.?loop|persuasion/i);
});
