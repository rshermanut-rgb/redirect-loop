import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { WARNING_STATUSES } from "../src/simulation/warnings.js";
import {
  advanceWarningsWorldTick,
  createWarningsWorld,
  resetWarningsWorld
} from "../src/simulation/warnings-world.js";

const warningsData = JSON.parse(await readFile("data/warnings.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function detectedWorld(tick = 4200) {
  return {
    clock: { tick, speed: 1, paused: false },
    resources: [
      { id: "metal-plates", quantity: 12 },
      { id: "circuits", quantity: 5 }
    ],
    transactions: [{ id: "transaction-001", type: "trade-reward" }],
    placements: [{ id: "building-001", ownerId: "PLAYER" }],
    powerByOwner: {
      PLAYER: { totalSupply: 4, totalDemand: 4 },
      FOUNDRY: { totalSupply: 4, totalDemand: 4 },
      MERIDIAN: { totalSupply: 0, totalDemand: 0 }
    },
    trade: {
      status: "COMPLETED",
      standingByFaction: { FOUNDRY: 1 }
    },
    research: {
      ownerId: "MERIDIAN",
      status: "UNUSUAL_READING",
      tick,
      sourceTradeCompletion: {
        contractId: "foundry-plates-01",
        eventType: "TRADE_CONTRACT_COMPLETED",
        eventId: "trade-event-004",
        completedTick: 3000
      },
      scheduledResponseTick: 3600,
      detectedTick: 3600,
      eventLog: [{
        id: "research-event-001",
        tick: 3600,
        factionId: "MERIDIAN",
        type: "MERIDIAN_ANOMALY_DETECTED",
        sourceContractId: "foundry-plates-01",
        sourceTradeEventId: "trade-event-004",
        sourceTradeCompletedTick: 3000
      }],
      nextEventSequence: 2
    }
  };
}

function withoutWarnings(world) {
  const { warnings, ...rest } = world;
  return rest;
}

test("world adapter accepts the one exact canonical Research detection", () => {
  const world = createWarningsWorld(detectedWorld(4200), warningsData);
  assert.equal(world.warnings.status, WARNING_STATUSES.SENSOR_PULSE);
  assert.equal(world.warnings.scheduledStartTick, 4200);
  assert.equal(world.warnings.eventLog.length, 1);
  assert.equal(world.warnings.eventLog[0].sourceResearchEventId, "research-event-001");
});

test("malformed Research cannot become provenance while the strict deadline still fires", () => {
  for (const mutate of [
    (world) => { world.research.status = "MONITORING"; },
    (world) => { world.research.ownerId = "FOUNDRY"; },
    (world) => { world.research.detectedTick = null; },
    (world) => { world.research.eventLog = []; },
    (world) => { world.research.eventLog.push(clone(world.research.eventLog[0])); },
    (world) => { world.research.eventLog[0].factionId = "FOUNDRY"; },
    (world) => { world.research.eventLog[0].sourceTradeEventId = "trade-event-other"; },
    (world) => { world.research.sourceTradeCompletion.contractId = "other"; },
    (world) => { world.research.nextEventSequence = 3; }
  ]) {
    const source = detectedWorld(9000);
    mutate(source);
    const world = createWarningsWorld(source, warningsData);
    assert.equal(world.warnings.status, WARNING_STATUSES.SIGNAL_BREAKUP);
    assert.equal(world.warnings.sourceResearchDetection, null);
    assert.equal(world.warnings.sourceDeadlineTick, 4200);
    assert.deepEqual(world.warnings.eventLog.map((event) => event.tick), [4200, 4350, 4500, 4650]);
    assert.ok(world.warnings.eventLog.every((event) => event.sourceResearchEventId === undefined));
  }
});

test("world adapter catches up missed stages and changes no economy or map state", () => {
  const source = detectedWorld(9000);
  const before = clone(source);
  const world = createWarningsWorld(source, warningsData);
  assert.equal(world.warnings.status, WARNING_STATUSES.SIGNAL_BREAKUP);
  assert.deepEqual(world.warnings.eventLog.map((event) => event.tick), [4200, 4350, 4500, 4650]);
  assert.deepEqual(withoutWarnings(world), before);
  assert.deepEqual(source, before, "source world was mutated");
});

test("world adapter keeps the fixed broadcast when detection precedes tick 4200", () => {
  const source = detectedWorld(4210);
  source.research.tick = 4210;
  source.research.detectedTick = 4190;
  source.research.scheduledResponseTick = 4190;
  source.research.sourceTradeCompletion.completedTick = 4000;
  source.research.eventLog[0].tick = 4190;
  source.research.eventLog[0].sourceTradeCompletedTick = 4000;
  const world = createWarningsWorld(source, warningsData);
  assert.equal(world.warnings.scheduledStartTick, 4200);
  assert.equal(world.warnings.eventLog[0].tick, 4200);
});

test("warning-world reset changes only warning state and restores exact deterministic IDs", () => {
  const advanced = createWarningsWorld(detectedWorld(9000), warningsData);
  const beforeWorld = withoutWarnings(advanced);
  const reset = resetWarningsWorld(advanced);
  assert.equal(reset.warnings.status, WARNING_STATUSES.CALM);
  assert.equal(reset.warnings.tick, 0);
  assert.equal(reset.warnings.sourceResearchDetection, null);
  assert.equal(reset.warnings.sourceDeadlineTick, null);
  assert.equal(reset.warnings.scheduledStartTick, 4200);
  assert.deepEqual(reset.warnings.completedStageIds, []);
  assert.deepEqual(reset.warnings.eventLog, []);
  assert.equal(reset.warnings.nextEventSequence, 1);
  assert.deepEqual(withoutWarnings(reset), beforeWorld);
});

test("advancing without a warning state is a no-op", () => {
  const world = detectedWorld(4200);
  assert.equal(advanceWarningsWorldTick(world), world);
  assert.equal(resetWarningsWorld(world), world);
});

test("warning world adapter has no DOM, Canvas, audio, or later-system dependency", async () => {
  const source = await readFile("src/simulation/warnings-world.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /impactTick|countdown|asteroid|destruction|time.?loop|persuasion/i);
});
