import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PLACEMENT_FAILURES,
  advanceSimulationFrame,
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  setSimulationPaused,
  setSimulationSpeed,
  toggleSimulationPause,
  validatePlacement
} from "../src/simulation/building-placement.js";
import {
  FINALE_STAGE_IDS,
  FINALE_STATUSES
} from "../src/simulation/finale.js";
import {
  advanceFinaleWorldTick,
  canonicalFinaleWarningSignal,
  createFinaleWorld,
  finaleWorldGameplayStopped,
  finaleWorldTerminal,
  resetFinaleWorld
} from "../src/simulation/finale-world.js";
import {
  advanceWarningsTick,
  createWarningsState
} from "../src/simulation/warnings.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const logistics = JSON.parse(await readFile("data/logistics.json", "utf8"));
const foundry = JSON.parse(await readFile("data/foundry.json", "utf8"));
const trade = JSON.parse(await readFile("data/trade.json", "utf8"));
const research = JSON.parse(await readFile("data/research.json", "utf8"));
const warningsData = JSON.parse(await readFile("data/warnings.json", "utf8"));
const finaleData = JSON.parse(await readFile("data/finale.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function detection() {
  return {
    factionId: "MERIDIAN",
    status: "UNUSUAL_READING",
    eventType: "MERIDIAN_ANOMALY_DETECTED",
    eventId: "research-event-001",
    detectedTick: 3600,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "trade-event-004",
    sourceTradeCompletedTick: 3000
  };
}

function canonicalWarnings() {
  return advanceWarningsTick(createWarningsState(warningsData), {
    tick: 4650,
    researchDetection: detection()
  });
}

function warningWorld(tick = 4650) {
  return {
    clock: {
      tick,
      speed: 1,
      paused: false,
      accumulatorMicroseconds: 0
    },
    mapMarker: { id: "unchanged" },
    resources: [{ id: "metal-plates", quantity: 12 }],
    warnings: canonicalWarnings()
  };
}

function withoutFinale(world) {
  const { finale, ...rest } = world;
  return rest;
}

function withoutFinaleAndClock(world) {
  const { finale, clock, ...rest } = world;
  return rest;
}

function ordinaryWorld() {
  return createPlacementWorldState(
    scene,
    catalog.items,
    economy,
    production,
    logistics,
    foundry,
    {
      tradeData: trade,
      researchData: research,
      warningsData,
      finaleData
    }
  );
}

function ordinaryWorldWithDeadlineSignal() {
  return advanceSimulationTicks(ordinaryWorld(), 4650);
}

test("world adapter accepts only the complete canonical tick-4650 warning state", () => {
  const signal = canonicalFinaleWarningSignal(warningWorld());
  assert.deepEqual(signal, {
    factionId: "MERIDIAN",
    status: "SIGNAL_BREAKUP",
    stageId: "SIGNAL_BREAKUP",
    eventType: "WARNING_SIGNAL_BREAKUP",
    eventId: "warning-event-004",
    eventTick: 4650,
    sourceResearchEventId: "research-event-001",
    sourceResearchDetectedTick: 3600,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "trade-event-004",
    sourceTradeCompletedTick: 3000
  });
  const world = createFinaleWorld(warningWorld(), finaleData);
  assert.equal(world.finale.status, FINALE_STATUSES.DORMANT);
  assert.deepEqual(world.finale.sourceWarningEvent, signal);
});

test("world adapter leaves finale dormant for partial, duplicate, reordered, or malformed warning state", () => {
  const mutations = [
    (world) => { world.warnings.status = "SHADOW_PASS"; },
    (world) => { world.warnings.tick = 4649; },
    (world) => { world.warnings.currentStageId = "SHADOW_PASS"; },
    (world) => { world.warnings.scheduledStartTick = 4201; },
    (world) => { world.warnings.completedStageIds.reverse(); },
    (world) => { world.warnings.eventLog.pop(); },
    (world) => { world.warnings.eventLog.push(clone(world.warnings.eventLog.at(-1))); },
    (world) => { world.warnings.eventLog[3].id = "warning-event-other"; },
    (world) => { world.warnings.eventLog[3].tick = 4651; },
    (world) => { world.warnings.eventLog[2].sourceResearchEventId = "other"; },
    (world) => { world.warnings.sourceResearchDetection.sourceContractId = "other"; },
    (world) => { world.warnings.nextEventSequence = 6; }
  ];
  for (const mutate of mutations) {
    const source = warningWorld();
    mutate(source);
    const world = createFinaleWorld(source, finaleData);
    assert.equal(world.finale.status, FINALE_STATUSES.DORMANT);
    assert.equal(world.finale.sourceWarningEvent, null);
    assert.deepEqual(world.finale.eventLog, []);
  }
});

test("world adapter changes only finale state before the terminal clock boundary", () => {
  const source = warningWorld();
  const before = clone(source);
  let world = createFinaleWorld(source, finaleData);
  world = advanceFinaleWorldTick(world, 4660);
  assert.equal(world.finale.status, FINALE_STAGE_IDS.ASTEROID_VISIBLE);
  assert.deepEqual(withoutFinale(world), before);
  assert.deepEqual(source, before, "source world was mutated");

  const reset = resetFinaleWorld(world);
  assert.deepEqual(reset.finale, createFinaleWorld({ clock: { tick: 0 } }, finaleData).finale);
  assert.deepEqual(withoutFinale(reset), before);
});

test("ordinary simulation reaches the strict finale without auto-completing progression", () => {
  let world = ordinaryWorldWithDeadlineSignal();
  assert.equal(world.clock.tick, 4650);
  assert.equal(world.finale.sourceWarningEvent.eventId, "warning-event-004");
  assert.equal(world.finale.sourceWarningEvent.sourceDeadlineTick, 4200);
  assert.equal(world.trade.status, "OFFER_AVAILABLE");
  assert.equal(world.trade.completedTick, null);
  assert.equal(world.research.status, "MONITORING");

  world = advanceSimulationTicks(world, 69);
  assert.equal(world.clock.tick, 4719);
  assert.equal(world.finale.status, FINALE_STAGE_IDS.NEAR_IMPACT);
  assert.equal(world.finale.eventLog.length, 4);
  assert.equal(world.warnings.tick, 4719);
  assert.equal(world.research.tick, 4719);
  const lastOrdinaryState = clone(withoutFinaleAndClock(world));

  const impact = advanceSimulationTicks(world, 1);
  assert.equal(impact.clock.tick, 4720);
  assert.equal(impact.finale.status, FINALE_STAGE_IDS.IMPACT);
  assert.equal(impact.finale.gameplayStoppedTick, 4720);
  assert.equal(finaleWorldGameplayStopped(impact), true);
  assert.deepEqual(withoutFinaleAndClock(impact), lastOrdinaryState);

  const validation = validatePlacement(impact, "generator", { x: 18, y: 11 });
  assert.equal(validation.valid, false);
  assert.equal(validation.reason, PLACEMENT_FAILURES.GAMEPLAY_STOPPED);
  const placement = confirmPlacement(impact, "generator", { x: 18, y: 11 });
  assert.equal(placement.ok, false);
  assert.equal(placement.state, impact);
  assert.equal(setSimulationPaused(impact, true), impact);
  assert.equal(setSimulationSpeed(impact, 2), impact);
  assert.equal(toggleSimulationPause(impact), impact);

  const destroyed = advanceSimulationTicks(impact, 4);
  assert.equal(destroyed.clock.tick, 4724);
  assert.equal(destroyed.finale.status, FINALE_STAGE_IDS.DESTROYED);
  assert.equal(destroyed.finale.destroyedTick, 4724);
  assert.deepEqual(withoutFinaleAndClock(destroyed), lastOrdinaryState);

  const beforeEnding = advanceSimulationTicks(destroyed, 5);
  assert.equal(beforeEnding.clock.tick, 4729);
  const endingFrame = advanceSimulationFrame(beforeEnding, 250);
  const ending = endingFrame.state;
  assert.equal(endingFrame.ticks, 1, "the clock reports only the tick processed before terminal clamp");
  assert.equal(ending.clock.tick, 4730);
  assert.equal(ending.clock.paused, true);
  assert.equal(ending.clock.accumulatorMicroseconds, 0);
  assert.equal(ending.finale.status, FINALE_STAGE_IDS.ENDING);
  assert.equal(ending.finale.endingTick, 4730);
  assert.equal(finaleWorldTerminal(ending), true);
  assert.deepEqual(withoutFinaleAndClock(ending), lastOrdinaryState);

  assert.equal(advanceSimulationTicks(ending, 1000), ending);
  assert.equal(advanceSimulationFrame(ending, 10_000).state, ending);
  assert.equal(setSimulationPaused(ending, false), ending);
  assert.equal(setSimulationSpeed(ending, 2), ending);
  assert.equal(toggleSimulationPause(ending), ending);
});

test("clean restart restores the exact tick-zero world including dormant finale IDs", () => {
  const ending = advanceSimulationTicks(ordinaryWorldWithDeadlineSignal(), 1000);
  assert.equal(ending.clock.tick, 4730);
  assert.equal(ending.finale.terminal, true);

  const reset = resetSessionPlacements(ending);
  const fresh = ordinaryWorld();
  assert.deepEqual(reset, fresh);
  assert.equal(reset.clock.tick, 0);
  assert.equal(reset.clock.speed, 1);
  assert.equal(reset.clock.paused, false);
  assert.equal(reset.finale.status, FINALE_STATUSES.DORMANT);
  assert.equal(reset.finale.sourceWarningEvent, null);
  assert.deepEqual(reset.finale.completedStageIds, []);
  assert.deepEqual(reset.finale.eventLog, []);
  assert.equal(reset.finale.nextEventSequence, 1);
});

test("finale world integration is deterministic and has no DOM, Canvas, audio, or wall-time dependency", async () => {
  const sources = await Promise.all([
    readFile("src/simulation/finale-world.js", "utf8"),
    readFile("src/simulation/building-placement.js", "utf8")
  ]);
  assert.doesNotMatch(sources.join("\n"), /\b(document|window|canvas|getContext|audio|performance|Date|setTimeout|setInterval)\b/);
});
