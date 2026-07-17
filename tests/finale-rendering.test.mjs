import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { ASSET_PATHS } from "../src/rendering/assets.js";
import {
  asteroidPresentation,
  drawEndingScreen,
  drawFinaleWorldEffects,
  finaleStageIndex,
  impactPresentation,
  isFinaleEnding,
  isFinaleTerminal
} from "../src/rendering/finale-rendering.js";
import { currentFinaleNotification } from "../src/ui/hud.js";

const STAGE_TICKS = Object.freeze({
  ASTEROID_VISIBLE: 4660,
  INCOMING_CONFIRMED: 4680,
  SYSTEM_FAILURE: 4700,
  NEAR_IMPACT: 4715,
  IMPACT: 4720,
  DESTROYED: 4724,
  ENDING: 4730
});

function world(stage, tick = STAGE_TICKS[stage] ?? 0) {
  return {
    clock: { tick },
    finale: {
      status: stage ?? "DORMANT",
      currentStageId: stage ?? null,
      config: {
        stages: Object.entries(STAGE_TICKS).map(([id, stageTick]) => ({ id, tick: stageTick }))
      },
      eventLog: stage ? [{ id: "finale-event-001", tick, type: `FINALE_${stage}`, stageId: stage }] : []
    }
  };
}

function contextHarness() {
  const calls = [];
  return {
    calls,
    globalAlpha: 1,
    drawImage(...args) { calls.push(["drawImage", ...args]); },
    save() { calls.push(["save"]); },
    restore() { calls.push(["restore"]); }
  };
}

const assets = Object.freeze({
  asteroidEntry: { id: "asteroidEntry" },
  impactSequence: { id: "impactSequence" },
  finalDebris: { id: "finalDebris" },
  destroyedWorld: { id: "destroyedWorld" },
  endingSignalLost: { id: "endingSignalLost" },
  pixelFont: { id: "pixelFont" }
});

const scene = Object.freeze({ viewport: { x: 16, y: 16, columns: 28, rows: 12, tileSize: 16 } });

test("finale stage helpers preserve the exact dormant-to-ending order", () => {
  const stages = [null, ...Object.keys(STAGE_TICKS)];
  assert.deepEqual(stages.map((stage) => finaleStageIndex(world(stage))), [-1, 0, 1, 2, 3, 4, 5, 6]);
  assert.equal(isFinaleTerminal(world("NEAR_IMPACT")), false);
  assert.equal(isFinaleTerminal(world("IMPACT")), true);
  assert.equal(isFinaleEnding(world("DESTROYED")), false);
  assert.equal(isFinaleEnding(world("ENDING")), true);
});

test("asteroid entry is deterministic, integer-aligned, and becomes increasingly clear", () => {
  const first = asteroidPresentation(world("ASTEROID_VISIBLE", 4660));
  const confirmed = asteroidPresentation(world("INCOMING_CONFIRMED", 4680));
  const near = asteroidPresentation(world("NEAR_IMPACT", 4715));
  assert.deepEqual({ frame: first.frame, x: first.x, y: first.y }, { frame: 0, x: 354, y: -10 });
  assert.ok(confirmed.frame > first.frame);
  assert.ok(near.frame > confirmed.frame);
  for (const presentation of [first, confirmed, near]) {
    assert.equal(Number.isInteger(presentation.x), true);
    assert.equal(Number.isInteger(presentation.y), true);
    assert.equal(Number.isInteger(presentation.frame), true);
  }
  const reduced = asteroidPresentation(world("NEAR_IMPACT", 4715), { reducedMotion: true });
  assert.deepEqual({ x: reduced.x, y: reduced.y }, { x: 322, y: 18 });
  assert.equal(asteroidPresentation(world("IMPACT")), null);
});

test("the exact impact tick uses the contact frame and reduced flash skips it", () => {
  assert.deepEqual(impactPresentation(world("IMPACT", 4720)), { frame: 0, alpha: 1 });
  assert.deepEqual(impactPresentation(world("IMPACT", 4720), { reducedFlash: true }),
    { frame: 2, alpha: 0.72 });
  assert.deepEqual(impactPresentation(world("IMPACT", 4721), { reducedMotion: true }),
    { frame: 3, alpha: 1 });
  assert.deepEqual(impactPresentation(world("DESTROYED", 4724)), { frame: 4, alpha: 1 });
  assert.equal(impactPresentation(world("ENDING", 4730)), null);
});

test("finale world effects draw only native authored frames on integer coordinates", () => {
  let context = contextHarness();
  drawFinaleWorldEffects(context, assets, scene, world("ASTEROID_VISIBLE", 4660));
  const asteroid = context.calls.find((call) => call[0] === "drawImage");
  assert.deepEqual(asteroid.slice(1), [assets.asteroidEntry, 0, 0, 128, 96, 370, 6, 128, 96]);

  context = contextHarness();
  drawFinaleWorldEffects(context, assets, scene, world("IMPACT", 4720));
  const imageCalls = context.calls.filter((call) => call[0] === "drawImage");
  const impact = imageCalls.at(-1);
  assert.deepEqual(impact.slice(1), [assets.impactSequence, 0, 0, 224, 160, 128, 44, 224, 160]);
  for (const call of imageCalls) {
    for (const value of call.slice(2)) assert.equal(Number.isInteger(value), true);
  }

  context = contextHarness();
  drawFinaleWorldEffects(context, assets, scene, world("DESTROYED", 4724));
  const destroyed = context.calls.find((call) => call[1] === assets.destroyedWorld);
  assert.deepEqual(destroyed.slice(1), [assets.destroyedWorld, 16, 16, 448, 192]);
});

test("finale notices stay restrained and the ending is one authored full-screen plate", () => {
  assert.deepEqual(currentFinaleNotification(world("INCOMING_CONFIRMED")).lines,
    ["MERIDIAN CONFIRMS", "INCOMING OBJECT"]);
  assert.deepEqual(currentFinaleNotification(world("IMPACT")).lines,
    ["CHANNEL LOST", "NO RESPONSE"]);
  assert.equal(currentFinaleNotification(world(null)), null);

  const context = contextHarness();
  drawEndingScreen(context, assets);
  assert.deepEqual(context.calls[0], ["drawImage", assets.endingSignalLost, 0, 0, 480, 270]);
  assert.ok(context.calls.length > 10, "bitmap ending copy should be drawn through the approved font sheet");
});

test("catastrophe assets are registered at exact native paths and rendering remains bitmap-only", async () => {
  assert.deepEqual({
    asteroidEntry: ASSET_PATHS.asteroidEntry,
    impactSequence: ASSET_PATHS.impactSequence,
    finalDebris: ASSET_PATHS.finalDebris,
    destroyedWorld: ASSET_PATHS.destroyedWorld,
    endingSignalLost: ASSET_PATHS.endingSignalLost
  }, {
    asteroidEntry: "assets/visual/asteroid/asteroid_entry.png",
    impactSequence: "assets/visual/asteroid/impact_sequence.png",
    finalDebris: "assets/visual/effects/final_debris.png",
    destroyedWorld: "assets/visual/effects/destroyed_world.png",
    endingSignalLost: "assets/visual/ui/ending_signal_lost.png"
  });
  const source = await readFile(new URL("../src/rendering/finale-rendering.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /fillRect|strokeRect|\.arc\(|\.ellipse\(|createLinearGradient|filter\s*=/);
  assert.doesNotMatch(source, /Math\.random|Date\.now|performance\./);
});
