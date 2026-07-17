import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createFinaleState } from "../src/simulation/finale.js";
import {
  createFinaleReviewWorld,
  resetFinaleReviewWorld
} from "../src/simulation/finale-review.js";
import { canonicalFinaleWarningSignal } from "../src/simulation/finale-world.js";
import { createResearchState } from "../src/simulation/research.js";
import { createSimulationClock } from "../src/simulation/simulation-clock.js";
import { createWarningsState } from "../src/simulation/warnings.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [production, researchData, warningsData, finaleData, catalog] = await Promise.all([
  "data/production.json",
  "data/research.json",
  "data/warnings.json",
  "data/finale.json",
  "data/finale-review.json"
].map(readJson));
const clone = (value) => JSON.parse(JSON.stringify(value));

function baseWorld() {
  return {
    clock: createSimulationClock(production.clock),
    resources: [
      { id: "metal-plates", quantity: 12 },
      { id: "circuits", quantity: 5 }
    ],
    transactions: [{ id: "transaction-001", type: "trade-reward" }],
    placements: [{ id: "building-001", ownerId: "PLAYER" }],
    trade: {
      status: "LOCKED",
      standingByFaction: { FOUNDRY: 0 },
      eventLog: []
    },
    research: createResearchState(researchData),
    warnings: createWarningsState(warningsData),
    finale: createFinaleState(finaleData)
  };
}

function outsideReviewState(world) {
  const { clock, research, warnings, finale, ...rest } = world;
  return rest;
}

function withoutReviewMarker(finale) {
  const { review, ...deterministicFinale } = finale;
  return deterministicFinale;
}

test("all eight finale review worlds use the real Research, warning, and finale cores", () => {
  for (const scenario of catalog.scenarios) {
    const world = createFinaleReviewWorld(baseWorld(), catalog, scenario.id);
    assert.equal(world.clock.tick, scenario.targetTick, scenario.id);
    assert.equal(world.clock.paused, true, scenario.id);
    assert.equal(world.clock.accumulatorMicroseconds, 0, scenario.id);

    assert.equal(world.research.status, "UNUSUAL_READING", scenario.id);
    assert.equal(world.research.detectedTick,
      catalog.source.researchDetection.detectedTick, scenario.id);
    assert.equal(world.research.eventLog.length, 1, scenario.id);
    assert.equal(world.research.eventLog[0].id,
      catalog.source.researchDetection.eventId, scenario.id);

    assert.equal(world.warnings.status, "SIGNAL_BREAKUP", scenario.id);
    assert.equal(world.warnings.currentStageId, "SIGNAL_BREAKUP", scenario.id);
    assert.deepEqual(world.warnings.eventLog.map((event) => event.type),
      catalog.warningStages.map((stage) => stage.eventType), scenario.id);
    assert.deepEqual(world.warnings.completedStageIds,
      catalog.warningStages.map((stage) => stage.id), scenario.id);

    assert.equal(world.finale.status, scenario.expectedStatus, scenario.id);
    assert.equal(world.finale.currentStageId, scenario.expectedStageId, scenario.id);
    assert.deepEqual(world.finale.eventLog.map((event) => event.type),
      scenario.expectedEventTypes, scenario.id);
    assert.deepEqual(world.finale.completedStageIds,
      world.finale.eventLog.map((event) => event.stageId), scenario.id);
    assert.deepEqual(world.finale.review, { active: true, scenarioId: scenario.id });
    assert.ok(canonicalFinaleWarningSignal(world), `${scenario.id} canonical warning signal`);
  }
});

test("finale review events preserve exact cumulative timing, IDs, and provenance", () => {
  const world = createFinaleReviewWorld(baseWorld(), catalog, "ending");
  assert.deepEqual(world.warnings.eventLog.map((event) => event.tick),
    [4200, 4350, 4500, 4650]);
  assert.deepEqual(world.warnings.eventLog.map((event) => event.id), [
    "warning-event-001",
    "warning-event-002",
    "warning-event-003",
    "warning-event-004"
  ]);
  assert.deepEqual(world.finale.eventLog.map((event) => event.tick),
    catalog.finaleStages.map((stage) => stage.tick));
  assert.deepEqual(world.finale.eventLog.map((event) => event.id), [
    "finale-event-001",
    "finale-event-002",
    "finale-event-003",
    "finale-event-004",
    "finale-event-005",
    "finale-event-006",
    "finale-event-007"
  ]);
  for (const event of world.finale.eventLog) {
    assert.equal(event.sourceWarningEventId, "warning-event-004");
    assert.equal(event.sourceWarningEventType, "WARNING_SIGNAL_BREAKUP");
    assert.equal(event.sourceWarningEventTick, 4650);
    assert.equal(event.sourceResearchEventId, "research-event-001");
    assert.equal(event.sourceResearchDetectedTick, 3600);
    assert.equal(event.sourceContractId, "foundry-plates-01");
    assert.equal(event.sourceTradeEventId, "finale-review-trade-event-004");
    assert.equal(event.sourceTradeCompletedTick, 3500);
  }
});

test("impact, destruction, and ending fixtures preserve their exact frozen boundaries", () => {
  const impact = createFinaleReviewWorld(baseWorld(), catalog, "impact");
  const destroyed = createFinaleReviewWorld(baseWorld(), catalog, "destroyed");
  const ending = createFinaleReviewWorld(baseWorld(), catalog, "ending");
  assert.equal(impact.clock.tick, 4720);
  assert.equal(impact.clock.paused, true);
  assert.equal(impact.finale.gameplayStoppedTick, 4720);
  assert.equal(impact.finale.destroyedTick, null);
  assert.equal(destroyed.clock.tick, 4724);
  assert.equal(destroyed.clock.paused, true);
  assert.equal(destroyed.finale.destroyedTick, 4724);
  assert.equal(destroyed.finale.endingTick, null);
  assert.equal(ending.clock.tick, 4730);
  assert.equal(ending.clock.paused, true);
  assert.equal(ending.finale.endingTick, 4730);
  assert.equal(ending.finale.terminal, true);
});

test("reduced presentation variants have identical deterministic ending state", () => {
  const ordinary = createFinaleReviewWorld(baseWorld(), catalog, "ending");
  for (const id of ["ending-reduced-motion", "ending-reduced-flash"]) {
    const reduced = createFinaleReviewWorld(baseWorld(), catalog, id);
    assert.deepEqual(reduced.clock, ordinary.clock, id);
    assert.deepEqual(reduced.research, ordinary.research, id);
    assert.deepEqual(reduced.warnings, ordinary.warnings, id);
    assert.deepEqual(withoutReviewMarker(reduced.finale),
      withoutReviewMarker(ordinary.finale), id);
    assert.doesNotMatch(JSON.stringify(reduced), /reducedMotion|reducedFlash/);
  }
});

test("finale review reset reconstructs the selected frozen scenario and exact IDs", () => {
  const initial = createFinaleReviewWorld(baseWorld(), catalog, "impact");
  const disturbed = {
    ...initial,
    clock: { ...initial.clock, tick: 9999, paused: false },
    research: { ...initial.research, tick: 9999 },
    warnings: { ...initial.warnings, tick: 9999 },
    finale: { ...initial.finale, tick: 9999, currentStageId: "ENDING", terminal: true }
  };
  const reset = resetFinaleReviewWorld(disturbed, catalog);
  assert.equal(reset.finale.review.scenarioId, "impact");
  assert.equal(reset.clock.tick, 4720);
  assert.equal(reset.clock.paused, true);
  assert.equal(reset.finale.status, "IMPACT");
  assert.equal(reset.finale.currentStageId, "IMPACT");
  assert.deepEqual(reset.finale.eventLog.map((event) => event.id), [
    "finale-event-001",
    "finale-event-002",
    "finale-event-003",
    "finale-event-004",
    "finale-event-005"
  ]);
});

test("finale review changes only clock and canonical chain fixture state", () => {
  const source = baseWorld();
  const before = clone(source);
  const world = createFinaleReviewWorld(source, catalog, "destroyed");
  assert.deepEqual(outsideReviewState(world), outsideReviewState(before));
  assert.deepEqual(source, before, "finale review mutated its source world");
  assert.equal(world.trade.status, "LOCKED");
  assert.equal(world.trade.standingByFaction.FOUNDRY, 0);
  assert.equal(world.resources.find((entry) => entry.id === "circuits").quantity, 5);
});

test("finale review simulation remains deterministic and DOM-free", async () => {
  const source = await readFile("src/simulation/finale-review.js", "utf8");
  assert.doesNotMatch(source,
    /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /time.?loop|future.?knowledge|persuasion/i);
});
