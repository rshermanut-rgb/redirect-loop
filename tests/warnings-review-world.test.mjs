import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createResearchState } from "../src/simulation/research.js";
import { createSimulationClock } from "../src/simulation/simulation-clock.js";
import {
  createWarningsReviewWorld,
  resetWarningsReviewWorld
} from "../src/simulation/warnings-review.js";
import { createWarningsState } from "../src/simulation/warnings.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [production, researchData, warningsData, catalog] = await Promise.all([
  "data/production.json",
  "data/research.json",
  "data/warnings.json",
  "data/warnings-review.json"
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
    warnings: createWarningsState(warningsData)
  };
}

function outsideReviewState(world) {
  const { clock, research, warnings, ...rest } = world;
  return rest;
}

test("all eight Warnings review worlds use the real Research and warning cores", () => {
  for (const scenario of catalog.scenarios) {
    const world = createWarningsReviewWorld(baseWorld(), catalog, scenario.id);
    assert.equal(world.clock.tick, scenario.targetTick, scenario.id);
    assert.equal(world.clock.paused, scenario.paused, scenario.id);
    assert.equal(world.warnings.status, scenario.expectedStatus, scenario.id);
    assert.equal(world.warnings.currentStageId, scenario.expectedStageId, scenario.id);
    assert.deepEqual(world.warnings.eventLog.map((event) => event.type),
      scenario.expectedEventTypes, scenario.id);
    assert.deepEqual(world.warnings.completedStageIds,
      world.warnings.eventLog.map((event) => event.stageId), scenario.id);
    assert.deepEqual(world.warnings.review, { active: true, scenarioId: scenario.id });

    if (scenario.includeResearchDetection) {
      assert.equal(world.research.status, "UNUSUAL_READING", scenario.id);
      assert.equal(world.research.detectedTick, catalog.source.detectedTick, scenario.id);
      assert.equal(world.research.eventLog.length, 1, scenario.id);
      assert.equal(world.warnings.sourceResearchDetection.eventId,
        world.research.eventLog[0].id, scenario.id);
      assert.equal(world.warnings.scheduledStartTick, catalog.stages[0].tick, scenario.id);
    } else {
      assert.equal(world.research.status, "MONITORING", scenario.id);
      assert.equal(world.warnings.sourceResearchDetection, null, scenario.id);
      assert.equal(world.warnings.scheduledStartTick, catalog.stages[0].tick, scenario.id);
    }
  }
});

test("stage review events preserve exact cumulative timing and provenance", () => {
  const world = createWarningsReviewWorld(baseWorld(), catalog, "signal-breakup");
  assert.deepEqual(world.warnings.eventLog.map((event) => event.tick),
    [4200, 4350, 4500, 4650]);
  assert.deepEqual(world.warnings.eventLog.map((event) => event.id), [
    "warning-event-001",
    "warning-event-002",
    "warning-event-003",
    "warning-event-004"
  ]);
  for (const event of world.warnings.eventLog) {
    assert.equal(event.factionId, "MERIDIAN");
    assert.equal(event.sourceResearchEventId, "research-event-001");
    assert.equal(event.sourceResearchDetectedTick, 3600);
    assert.equal(event.sourceContractId, "foundry-plates-01");
    assert.equal(event.sourceTradeEventId, "warnings-review-trade-event-004");
    assert.equal(event.sourceTradeCompletedTick, 3500);
  }
});

test("Warnings review reset reconstructs the same frozen scenario and IDs", () => {
  const initial = createWarningsReviewWorld(baseWorld(), catalog, "shadow-pass");
  const advanced = {
    ...initial,
    clock: { ...initial.clock, tick: 9999, paused: false },
    warnings: { ...initial.warnings, tick: 9999 }
  };
  const reset = resetWarningsReviewWorld(advanced, catalog);
  assert.equal(reset.warnings.review.scenarioId, "shadow-pass");
  assert.equal(reset.clock.tick, 4500);
  assert.equal(reset.clock.paused, true);
  assert.equal(reset.research.status, "UNUSUAL_READING");
  assert.deepEqual(reset.warnings.eventLog.map((event) => event.id), [
    "warning-event-001",
    "warning-event-002",
    "warning-event-003"
  ]);
});

test("Warnings review changes only clock, Research, and warning fixture state", () => {
  const source = baseWorld();
  const before = clone(source);
  const world = createWarningsReviewWorld(source, catalog, "signal-breakup");
  assert.deepEqual(outsideReviewState(world), outsideReviewState(before));
  assert.deepEqual(source, before, "Warnings review mutated its source world");
  assert.equal(world.trade.status, "LOCKED");
  assert.equal(world.trade.standingByFaction.FOUNDRY, 0);
  assert.equal(world.resources.find((entry) => entry.id === "circuits").quantity, 5);
});

test("Warnings review module remains deterministic and excludes later systems", async () => {
  const source = await readFile("src/simulation/warnings-review.js", "utf8");
  assert.doesNotMatch(source,
    /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /impactTick|countdown|asteroid|destruction|time.?loop|persuasion/i);
});
