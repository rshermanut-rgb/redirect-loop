import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PLACEMENT_FAILURES,
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { insertInventory, inventoryQuantity } from "../src/simulation/inventory.js";
import { auditLogisticsConservation, rebaseLogisticsAudit } from "../src/simulation/logistics.js";
import { TRADE_EVENT_TYPES, TRADE_FAILURES, TRADE_STATUSES } from "../src/simulation/trade.js";
import { acceptTradeWorldContract, activeTradeStation } from "../src/simulation/trade-world.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, catalog, economy, production, logistics, foundry, trade] = await Promise.all([
  "data/demo-scene.json",
  "data/placement-review.json",
  "data/economy.json",
  "data/production.json",
  "data/logistics.json",
  "data/foundry.json",
  "data/trade.json"
].map(readJson));

function createWorld() {
  return createPlacementWorldState(
    scene,
    catalog.items,
    economy,
    production,
    logistics,
    foundry,
    { foundryTimingMode: "accelerated", tradeData: trade }
  );
}

function quantity(world, resourceId) {
  return world.resources.find((entry) => entry.id === resourceId)?.quantity ?? null;
}

function place(world, itemId, anchor) {
  const result = confirmPlacement(world, itemId, anchor);
  assert.equal(result.ok, true, `${itemId} placement failed: ${result.validation.reason}`);
  return result.state;
}

function offeredWorld() {
  const world = advanceSimulationTicks(createWorld(), 240);
  assert.equal(world.foundry.eventLog.some((entry) => entry.type === "FOUNDRY_TRADE_READY"), true);
  assert.equal(world.trade.status, TRADE_STATUSES.OFFER_AVAILABLE);
  return world;
}

function placeStorageRoute(world) {
  let next = place(world, "storage", { x: 18, y: 13 });
  next = place(next, "conveyor", { x: 20, y: 14 });
  next = place(next, "conveyor", { x: 21, y: 14 });
  next = place(next, "conveyor", { x: 22, y: 14 });
  return place(next, "trade-station", { x: 23, y: 13 });
}

function seedStoragePlates(world, quantityToSeed) {
  const storage = world.placements.find((entry) => entry.buildingType === "storage");
  assert.ok(storage, "test route requires Storage");
  const insertion = insertInventory(
    storage.machineState.inventories.contents,
    "metal-plates",
    quantityToSeed
  );
  assert.equal(insertion.ok, true);
  const placements = world.placements.map((entry) => entry.id === storage.id ? {
    ...entry,
    machineState: {
      ...entry.machineState,
      inventories: { ...entry.machineState.inventories, contents: insertion.inventory }
    }
  } : entry);
  return rebaseLogisticsAudit({ ...world, placements });
}

function seedStationCargo(world, quantityToSeed) {
  const station = activeTradeStation(world);
  assert.ok(station, "test world requires a Trade Station");
  const insertion = insertInventory(station.machineState.inventories.cargo, "metal-plates", quantityToSeed);
  assert.equal(insertion.ok, true);
  const placements = world.placements.map((entry) => entry.id === station.id ? {
    ...entry,
    machineState: {
      ...entry.machineState,
      inventories: { ...entry.machineState.inventories, cargo: insertion.inventory }
    }
  } : entry);
  return rebaseLogisticsAudit({ ...world, placements });
}

function advanceUntil(world, predicate, maximumTicks = 120) {
  let next = world;
  for (let count = 0; count < maximumTicks && !predicate(next); count += 1) {
    next = advanceSimulationTicks(next, 1);
  }
  assert.equal(predicate(next), true, `condition was not reached within ${maximumTicks} ticks`);
  return next;
}

test("Foundry readiness unlocks the one offer and acceptance is idempotent", () => {
  const initial = createWorld();
  assert.equal(initial.trade.status, TRADE_STATUSES.LOCKED);
  assert.equal(validatePlacement(initial, "trade-station", { x: 18, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);

  const offered = offeredWorld();
  assert.equal(offered.trade.offeredTick, 240);
  assert.equal(offered.trade.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.OFFER_AVAILABLE).length, 1);
  assert.equal(validatePlacement(offered, "trade-station", { x: 18, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);

  const accepted = acceptTradeWorldContract(offered);
  assert.equal(accepted.ok, true);
  assert.equal(accepted.world.trade.status, TRADE_STATUSES.LOADING);
  assert.equal(accepted.world.trade.acceptedTick, 240);
  assert.equal(validatePlacement(accepted.world, "trade-station", { x: 18, y: 13 }).valid, true);
  const repeated = acceptTradeWorldContract(accepted.world);
  assert.equal(repeated.ok, false);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.reason, TRADE_FAILURES.ALREADY_ACCEPTED);
  assert.equal(repeated.world, accepted.world);
  assert.equal(repeated.world.trade.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.CONTRACT_ACCEPTED).length, 1);
});

test("Trade Station placement is unique and remains locked before the offer and after completion", () => {
  let world = offeredWorld();
  world = acceptTradeWorldContract(world).world;
  world = place(world, "trade-station", { x: 18, y: 13 });
  assert.equal(validatePlacement(world, "trade-station", { x: 23, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_STATION_EXISTS);

  world = seedStationCargo(world, 4);
  world = advanceUntil(world, (candidate) => candidate.trade.status === TRADE_STATUSES.IN_TRANSIT, 2);
  world = advanceSimulationTicks(world, 30);
  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);
  assert.equal(validatePlacement(world, "trade-station", { x: 23, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);
});

test("insufficient Station cargo waits without removal, reward, standing, or conservation drift", () => {
  let world = offeredWorld();
  world = acceptTradeWorldContract(world).world;
  world = place(world, "trade-station", { x: 18, y: 13 });
  world = seedStationCargo(world, 3);
  const beforeTransactions = world.transactions.length;
  const beforeCircuits = quantity(world, "circuits");
  world = advanceSimulationTicks(world, 40);

  const station = activeTradeStation(world);
  assert.equal(world.trade.status, TRADE_STATUSES.LOADING);
  assert.equal(inventoryQuantity(station.machineState.inventories.cargo, "metal-plates"), 3);
  assert.equal(world.logisticsAudit.externalRemoved["metal-plates"], 0);
  assert.equal(quantity(world, "circuits"), beforeCircuits);
  assert.equal(world.trade.standingByFaction.FOUNDRY, 0);
  assert.equal(world.transactions.length, beforeTransactions);
  assert.equal(auditLogisticsConservation(world).conserved, true);
});

test("four physical Plates dispatch once, arrive in 30 ticks, and grant two Circuits plus one standing", () => {
  let world = acceptTradeWorldContract(offeredWorld()).world;
  world = placeStorageRoute(world);
  world = seedStoragePlates(world, 4);
  const circuitsBeforeReward = quantity(world, "circuits");
  const constructionTransactionCount = world.transactions.length;

  world = advanceUntil(world, (candidate) => candidate.trade.status === TRADE_STATUSES.IN_TRANSIT);
  const dispatchTick = world.trade.dispatchedTick;
  const station = activeTradeStation(world);
  assert.equal(world.trade.completedDispatch.quantity, 4);
  assert.equal(world.trade.completedDispatch.ownerId, "PLAYER");
  assert.equal(world.trade.completedDispatch.stationId, station.id);
  assert.equal(inventoryQuantity(station.machineState.inventories.cargo, "metal-plates"), 0);
  assert.equal(world.logisticsAudit.externalRemoved["metal-plates"], 4);
  assert.equal(auditLogisticsConservation(world).conserved, true);
  assert.equal(quantity(world, "circuits"), circuitsBeforeReward);
  assert.equal(world.trade.standingByFaction.FOUNDRY, 0);

  world = advanceSimulationTicks(world, 29);
  assert.equal(world.clock.tick, dispatchTick + 29);
  assert.equal(world.trade.status, TRADE_STATUSES.IN_TRANSIT);
  assert.equal(quantity(world, "circuits"), circuitsBeforeReward);
  assert.equal(world.trade.summary.packetProgressTicks, 29);

  world = advanceSimulationTicks(world, 1);
  assert.equal(world.clock.tick, dispatchTick + 30);
  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);
  assert.equal(world.trade.completedTick, dispatchTick + 30);
  assert.equal(world.trade.summary.packetProgressTicks, 30);
  assert.equal(quantity(world, "circuits"), circuitsBeforeReward + 2);
  assert.equal(world.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(world.trade.completionCount, 1);
  assert.equal(world.transactions.length, constructionTransactionCount + 1);
  assert.equal(world.transactions.at(-1).type, "trade-reward");

  const completed = world;
  world = advanceSimulationTicks(world, 100);
  assert.equal(quantity(world, "circuits"), circuitsBeforeReward + 2);
  assert.equal(world.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(world.trade.completionCount, 1);
  assert.equal(world.transactions.filter((entry) => entry.type === "trade-reward").length, 1);
  assert.equal(world.trade.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.CONTRACT_COMPLETED).length, 1);
  assert.equal(auditLogisticsConservation(world).conserved, true);
  assert.notEqual(world, completed, "simulation should continue after completed trade");
});

test("development reset removes the Station and relocks the exact one-shot contract", () => {
  let world = offeredWorld();
  world = acceptTradeWorldContract(world).world;
  world = place(world, "trade-station", { x: 18, y: 13 });
  world = seedStationCargo(world, 4);
  world = advanceUntil(world, (candidate) => candidate.trade.status === TRADE_STATUSES.IN_TRANSIT, 2);
  world = advanceSimulationTicks(world, 30);
  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);

  const reset = resetSessionPlacements(world);
  assert.equal(reset.clock.tick, 0);
  assert.equal(reset.trade.status, TRADE_STATUSES.LOCKED);
  assert.equal(reset.trade.completionCount, 0);
  assert.equal(reset.trade.standingByFaction.FOUNDRY, 0);
  assert.deepEqual(reset.trade.eventLog, []);
  assert.equal(reset.trade.nextEventSequence, 1);
  assert.equal(reset.trade.nextDispatchSequence, 1);
  assert.equal(reset.placements.length, 0);
  assert.equal(quantity(reset, "circuits"), 3);
  assert.deepEqual(reset.transactions, []);
  assert.equal(validatePlacement(reset, "trade-station", { x: 18, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);
});
