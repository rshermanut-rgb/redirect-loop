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
import { TRADE_EVENT_TYPES, TRADE_STATUSES, normalizeTradeData } from "../src/simulation/trade.js";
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
const clone = (value) => JSON.parse(JSON.stringify(value));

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

function offeredWorld() {
  const world = advanceSimulationTicks(createWorld(), 240);
  assert.equal(world.trade.status, TRADE_STATUSES.OFFER_AVAILABLE);
  return world;
}

function place(world, itemId, anchor, options = {}) {
  const result = confirmPlacement(world, itemId, anchor, options);
  assert.equal(result.ok, true, `${itemId} placement failed: ${result.validation.reason}`);
  return result.state;
}

function updatePlacementInventory(world, buildingType, inventoryId, resourceId, quantity) {
  const target = world.placements.find((entry) => entry.buildingType === buildingType);
  assert.ok(target, `missing ${buildingType}`);
  const source = target.machineState.inventories[inventoryId];
  const insertion = insertInventory(source, resourceId, quantity);
  assert.equal(insertion.ok, true);
  const placements = world.placements.map((entry) => entry.id === target.id ? {
    ...entry,
    machineState: {
      ...entry.machineState,
      inventories: { ...entry.machineState.inventories, [inventoryId]: insertion.inventory }
    }
  } : entry);
  return rebaseLogisticsAudit({ ...world, placements });
}

function resourceQuantity(world, resourceId) {
  return world.resources.find((entry) => entry.id === resourceId)?.quantity ?? null;
}

function localQuantity(world, buildingType, inventoryId, resourceId) {
  const building = world.placements.find((entry) => entry.buildingType === buildingType);
  return inventoryQuantity(building.machineState.inventories[inventoryId], resourceId);
}

function completedWorldWithSurplus() {
  let world = offeredWorld();
  world = acceptTradeWorldContract(world).world;
  world = place(world, "trade-station", { x: 18, y: 13 });
  world = place(world, "storage", { x: 21, y: 13 });
  world = updatePlacementInventory(world, "trade-station", "cargo", "metal-plates", 4);
  world = updatePlacementInventory(world, "storage", "contents", "metal-plates", 3);
  world = advanceSimulationTicks(world, 31);
  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);
  return world;
}

test("the prototype permits exactly one authored contract and one player Trade Station", () => {
  assert.equal(normalizeTradeData(trade).contracts.length, 1);
  assert.equal(trade.contracts[0].id, "foundry-plates-01");
  const duplicateContract = clone(trade);
  duplicateContract.contracts.push({ ...clone(duplicateContract.contracts[0]), id: "foundry-plates-02" });
  assert.throws(() => normalizeTradeData(duplicateContract), /exactly one fixed trade contract/i);

  const locked = createWorld();
  assert.equal(validatePlacement(locked, "trade-station", { x: 18, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);
  let world = offeredWorld();
  assert.equal(validatePlacement(world, "trade-station", { x: 18, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_LOCKED);
  world = acceptTradeWorldContract(world).world;
  world = place(world, "trade-station", { x: 18, y: 13 });
  assert.equal(activeTradeStation(world).id, "placement-001");
  assert.equal(validatePlacement(world, "trade-station", { x: 23, y: 13 }).reason,
    PLACEMENT_FAILURES.TRADE_STATION_EXISTS);
  assert.equal(world.placements.filter((entry) => entry.buildingType === "trade-station").length, 1);
});

test("invalid cargo is rejected and remains physically untouched", () => {
  let world = offeredWorld();
  world = acceptTradeWorldContract(world).world;
  world = place(world, "conveyor", { x: 17, y: 14 }, { direction: "EAST" });
  world = place(world, "trade-station", { x: 18, y: 13 });
  const station = activeTradeStation(world);
  const cargoBefore = clone(station.machineState.inventories.cargo);
  const invalidInsertion = insertInventory(station.machineState.inventories.cargo, "iron-ore", 1);
  assert.equal(invalidInsertion.ok, false);
  assert.equal(invalidInsertion.inventory, station.machineState.inventories.cargo);
  assert.deepEqual(invalidInsertion.inventory, cargoBefore);

  const conveyor = world.placements.find((entry) => entry.buildingType === "conveyor");
  const invalidItem = {
    id: "safeguard-invalid-ore",
    ownerId: "PLAYER",
    resourceId: "iron-ore",
    currentConveyorId: conveyor.id,
    sourceLocation: { type: "SAFEGUARD_SEED", sourceId: conveyor.id },
    previousTile: { x: 16, y: 14 },
    movementProgressTicks: 10
  };
  world = rebaseLogisticsAudit({
    ...world,
    placements: world.placements.map((entry) => entry.id === conveyor.id ? {
      ...entry,
      machineState: { ...entry.machineState, item: invalidItem, movementProgressTicks: 10 }
    } : entry)
  });
  world = advanceSimulationTicks(world, 20);

  const retained = world.placements.find((entry) => entry.id === conveyor.id).machineState.item;
  assert.equal(retained.id, "safeguard-invalid-ore");
  assert.equal(retained.resourceId, "iron-ore");
  assert.equal(inventoryQuantity(activeTradeStation(world).machineState.inventories.cargo, "metal-plates"), 0);
  assert.equal(world.trade.status, TRADE_STATUSES.LOADING);
  assert.equal(world.logisticsAudit.externalRemoved["iron-ore"], 0);
  assert.equal(world.logisticsAudit.externalRemoved["metal-plates"], 0);
  assert.equal(auditLogisticsConservation(world).conserved, true);
});

test("completion removes exactly four Plates, preserves surplus, and grants reward and standing only once", () => {
  const completed = completedWorldWithSurplus();
  assert.equal(completed.trade.completedDispatch.quantity, 4);
  assert.equal(completed.logisticsAudit.externalRemoved["metal-plates"], 4);
  assert.equal(localQuantity(completed, "storage", "contents", "metal-plates"), 3);
  assert.equal(localQuantity(completed, "trade-station", "cargo", "metal-plates"), 0);
  assert.equal(resourceQuantity(completed, "circuits"), 5);
  assert.equal(completed.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(completed.trade.completionCount, 1);
  assert.equal(completed.transactions.filter((entry) => entry.type === "trade-reward").length, 1);
  assert.equal(completed.trade.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.CONTRACT_COMPLETED).length, 1);
  assert.equal(auditLogisticsConservation(completed).conserved, true);

  const muchLater = advanceSimulationTicks(completed, 500);
  assert.equal(localQuantity(muchLater, "storage", "contents", "metal-plates"), 3);
  assert.equal(resourceQuantity(muchLater, "circuits"), 5);
  assert.equal(muchLater.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(muchLater.trade.completionCount, 1);
  assert.equal(muchLater.transactions.filter((entry) => entry.type === "trade-reward").length, 1);
  assert.equal(muchLater.trade.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.CONTRACT_COMPLETED).length, 1);
  assert.equal(auditLogisticsConservation(muchLater).conserved, true);
});

test("reset relocks trade, removes the Station, restores original resources, and restarts every deterministic ID", () => {
  const reset = resetSessionPlacements(completedWorldWithSurplus());
  assert.equal(reset.trade.status, TRADE_STATUSES.LOCKED);
  assert.equal(reset.trade.standingByFaction.FOUNDRY, 0);
  assert.equal(reset.trade.completionCount, 0);
  assert.deepEqual(reset.trade.eventLog, []);
  assert.equal(reset.placements.some((entry) => entry.buildingType === "trade-station"), false);
  assert.deepEqual(reset.resources, reset.initialResources);
  assert.deepEqual(reset.resources, [
    { id: "biomass", quantity: 8 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 48 },
    { id: "circuits", quantity: 3 }
  ]);
  assert.deepEqual(reset.transactions, []);
  assert.equal(reset.clock.tick, 0);
  assert.equal(reset.nextPlacementSequence, 1);
  assert.equal(reset.nextTransactionSequence, 1);
  assert.equal(reset.nextItemSequence, 1);
  assert.deepEqual(reset.nextItemSequenceByOwner, { PLAYER: 1, FOUNDRY: 1, MERIDIAN: 1 });
  assert.equal(reset.trade.nextEventSequence, 1);
  assert.equal(reset.trade.nextDispatchSequence, 1);
  assert.equal(reset.foundry.nextEventSequence, 1);
  assert.equal(reset.foundry.nextStructureSequence, 1);

  let replay = advanceSimulationTicks(reset, 240);
  assert.equal(replay.trade.eventLog[0].id, "trade-event-001");
  replay = acceptTradeWorldContract(replay).world;
  assert.equal(replay.trade.eventLog[1].id, "trade-event-002");
  const stationPlacement = confirmPlacement(replay, "trade-station", { x: 18, y: 13 });
  assert.equal(stationPlacement.placement.id, "placement-001");
  assert.equal(stationPlacement.transaction.id, "transaction-001");
  replay = updatePlacementInventory(stationPlacement.state, "trade-station", "cargo", "metal-plates", 4);
  replay = advanceSimulationTicks(replay, 1);
  assert.equal(replay.trade.completedDispatch.id, "trade-dispatch-001");
  assert.equal(replay.trade.eventLog.at(-1).id, "trade-event-003");
  replay = advanceSimulationTicks(replay, 30);
  assert.equal(replay.trade.eventLog.at(-1).id, "trade-event-004");
  assert.equal(replay.transactions.at(-1).id, "transaction-002");
});
