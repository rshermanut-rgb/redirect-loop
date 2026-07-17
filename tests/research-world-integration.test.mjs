import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceSimulationFrame,
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState,
  setSimulationPaused,
  setSimulationSpeed
} from "../src/simulation/building-placement.js";
import { insertInventory } from "../src/simulation/inventory.js";
import { rebaseLogisticsAudit } from "../src/simulation/logistics.js";
import { RESEARCH_STATUSES } from "../src/simulation/research.js";
import {
  advanceResearchWorldTick,
  createResearchWorld,
  resetResearchWorld
} from "../src/simulation/research-world.js";
import { TRADE_STATUSES } from "../src/simulation/trade.js";
import { acceptTradeWorldContract, activeTradeStation } from "../src/simulation/trade-world.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [researchData, scene, catalog, economy, production, logistics, foundry, trade] =
  await Promise.all([
    "data/research.json",
    "data/demo-scene.json",
    "data/placement-review.json",
    "data/economy.json",
    "data/production.json",
    "data/logistics.json",
    "data/foundry.json",
    "data/trade.json"
  ].map(readJson));
const clone = (value) => JSON.parse(JSON.stringify(value));

function baseWorld(tick = 0) {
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
      contract: { id: "foundry-plates-01" },
      completedTick: 3000,
      completionCount: 1,
      standingByFaction: { FOUNDRY: 1 },
      eventLog: [{
        id: "trade-event-004",
        tick: 3000,
        contractId: "foundry-plates-01",
        factionId: "FOUNDRY",
        type: "TRADE_CONTRACT_COMPLETED"
      }]
    }
  };
}

function withoutResearch(world) {
  const { research, ...rest } = world;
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
    { tradeData: trade, researchData }
  );
}

function placeTradeStation(world) {
  const result = confirmPlacement(world, "trade-station", { x: 18, y: 13 });
  assert.equal(result.ok, true, result.validation.reason);
  return result.state;
}

function fillTradeStation(world) {
  const station = activeTradeStation(world);
  assert.ok(station);
  const insertion = insertInventory(station.machineState.inventories.cargo, "metal-plates", 4);
  assert.equal(insertion.ok, true);
  return rebaseLogisticsAudit({
    ...world,
    placements: world.placements.map((entry) => entry.id === station.id ? {
      ...entry,
      machineState: {
        ...entry.machineState,
        inventories: { ...entry.machineState.inventories, cargo: insertion.inventory }
      }
    } : entry)
  });
}

test("world adapter ignores incomplete or non-canonical trade state", () => {
  for (const mutate of [
    (world) => { world.trade.status = "IN_TRANSIT"; },
    (world) => { world.trade.contract.id = "other"; },
    (world) => { world.trade.completionCount = 2; },
    (world) => { world.trade.eventLog = []; },
    (world) => { world.trade.eventLog[0].factionId = "MERIDIAN"; }
  ]) {
    const source = baseWorld(5000);
    mutate(source);
    const world = createResearchWorld(source, researchData);
    assert.equal(world.research.status, RESEARCH_STATUSES.MONITORING);
    assert.equal(world.research.sourceTradeCompletion, null);
    assert.deepEqual(world.research.eventLog, []);
  }
});

test("world adapter responds once at max tick 3600 or completedTick plus twenty", () => {
  let source = baseWorld(3599);
  let world = createResearchWorld(source, researchData);
  assert.equal(world.research.status, RESEARCH_STATUSES.MONITORING);
  world = advanceResearchWorldTick(world, 3600);
  assert.equal(world.research.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.equal(world.research.detectedTick, 3600);
  assert.equal(world.research.eventLog.length, 1);

  source = baseWorld(4019);
  source.trade.completedTick = 4000;
  source.trade.eventLog[0].tick = 4000;
  world = createResearchWorld(source, researchData);
  assert.equal(world.research.status, RESEARCH_STATUSES.MONITORING);
  assert.equal(world.research.scheduledResponseTick, 4020);
  world = advanceResearchWorldTick(world, 4020);
  assert.equal(world.research.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.equal(world.research.eventLog[0].tick, 4020);
  assert.equal(advanceResearchWorldTick(world, 9000).research.eventLog.length, 1);
});

test("research transition mutates no resources, transactions, standing, structures, or power", () => {
  const source = baseWorld(3600);
  const before = clone(source);
  const world = createResearchWorld(source, researchData);
  assert.equal(world.research.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.deepEqual(withoutResearch(world), before);
  assert.deepEqual(source, before, "source world was mutated");
  assert.equal(world.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(world.resources.find((entry) => entry.id === "circuits").quantity, 5);
});

test("research-world reset changes only Research state", () => {
  const detected = createResearchWorld(baseWorld(3600), researchData);
  const beforeWorld = withoutResearch(detected);
  const reset = resetResearchWorld(detected);
  assert.equal(reset.research.status, RESEARCH_STATUSES.MONITORING);
  assert.equal(reset.research.tick, 0);
  assert.equal(reset.research.sourceTradeCompletion, null);
  assert.deepEqual(reset.research.eventLog, []);
  assert.equal(reset.research.nextEventSequence, 1);
  assert.deepEqual(withoutResearch(reset), beforeWorld);
});

test("ordinary world observes the real trade once and keeps Research deterministic across pause and speed", () => {
  let world = advanceSimulationTicks(ordinaryWorld(), 2400);
  assert.equal(world.trade.status, TRADE_STATUSES.OFFER_AVAILABLE);
  world = acceptTradeWorldContract(world).world;
  world = fillTradeStation(placeTradeStation(world));
  world = advanceSimulationTicks(world, 31);

  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);
  assert.equal(world.trade.completionCount, 1);
  assert.equal(world.research.status, RESEARCH_STATUSES.MONITORING);
  assert.equal(world.research.sourceTradeCompletion.eventId, "trade-event-004");
  assert.equal(world.research.sourceTradeCompletion.completedTick, world.trade.completedTick);
  assert.equal(world.research.scheduledResponseTick, 3600);

  const beforeResponse = advanceSimulationTicks(world, 3598 - world.clock.tick);
  assert.equal(beforeResponse.clock.tick, 3598);
  assert.equal(beforeResponse.research.status, RESEARCH_STATUSES.MONITORING);

  const at3599 = advanceSimulationFrame(beforeResponse, 100).state;
  const paused = setSimulationPaused(at3599, true);
  const stopped = advanceSimulationFrame(paused, 10_000);
  assert.equal(stopped.ticks, 0);
  assert.equal(stopped.state.clock.tick, 3599);
  assert.deepEqual(stopped.state.research, paused.research);

  const resumed = advanceSimulationFrame(setSimulationPaused(stopped.state, false), 100);
  assert.equal(resumed.ticks, 1);
  assert.equal(resumed.state.research.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.equal(resumed.state.research.eventLog.length, 1);
  assert.equal(resumed.state.research.eventLog[0].tick, 3600);

  const oneX = advanceSimulationFrame(setSimulationSpeed(beforeResponse, 1), 200);
  const twoX = advanceSimulationFrame(setSimulationSpeed(beforeResponse, 2), 100);
  assert.equal(oneX.ticks, 2);
  assert.equal(twoX.ticks, 2);
  assert.equal(oneX.state.clock.tick, 3600);
  assert.equal(twoX.state.clock.tick, 3600);
  assert.deepEqual(twoX.state.research, oneX.state.research);
});

test("research world adapter has no DOM, Canvas, audio, or deferred-system dependency", async () => {
  const source = await readFile("src/simulation/research-world.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /asteroid|countdown|destruction|time.?loop|persuasion/i);
});
