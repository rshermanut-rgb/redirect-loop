import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceSimulationFrame,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { insertInventory, inventoryQuantity } from "../src/simulation/inventory.js";
import {
  CONVEYOR_STATES,
  LOGISTICS_TARGET_TYPES,
  auditLogisticsConservation,
  createTransferIntentions,
  describeConveyorTarget,
  rebaseLogisticsAudit,
  synchronizeConveyorStates
} from "../src/simulation/logistics.js";
import { MACHINE_STATES } from "../src/simulation/production.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const logistics = JSON.parse(await readFile("data/logistics.json", "utf8"));

const clone = (value) => JSON.parse(JSON.stringify(value));

function createWorld(productionData = production) {
  return createPlacementWorldState(scene, catalog.items, economy, productionData, logistics);
}

function place(state, itemId, anchor) {
  const result = confirmPlacement(state, itemId, anchor);
  assert.equal(result.ok, true, `${itemId} placement should succeed: ${result.validation.reason}`);
  return result.state;
}

function machine(state, buildingType) {
  return state.placements.find((entry) => entry.buildingType === buildingType);
}

function conveyors(state) {
  return state.placements.filter((entry) => entry.buildingType === "conveyor");
}

function seedStoragePlates(state, quantity) {
  const storage = machine(state, "storage");
  const inserted = insertInventory(storage.machineState.inventories.contents, "metal-plates", quantity);
  assert.equal(inserted.ok, true);
  const placements = state.placements.map((entry) => entry.id === storage.id ? {
    ...entry,
    machineState: {
      ...entry.machineState,
      inventories: { ...entry.machineState.inventories, contents: inserted.inventory }
    }
  } : entry);
  return rebaseLogisticsAudit(synchronizeConveyorStates({ ...state, placements }));
}

function advanceTicks(state, tickCount) {
  let next = state;
  for (let tick = 0; tick < tickCount; tick += 1) {
    const result = advanceSimulationFrame(next, 100);
    assert.equal(result.ticks, 1);
    next = result.state;
  }
  return next;
}

function createStorageRoute() {
  let world = createWorld();
  world = place(world, "storage", { x: 18, y: 13 });
  world = place(world, "conveyor", { x: 20, y: 14 });
  world = place(world, "conveyor", { x: 21, y: 14 });
  world = place(world, "conveyor", { x: 22, y: 14 });
  world = place(world, "trade-station", { x: 23, y: 13 });
  return world;
}

test("Trade Station is a sixth buildable with a four-Plate cost and no power demand", () => {
  const initial = createWorld();
  const validation = validatePlacement(initial, "trade-station", { x: 18, y: 13 });
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.cost, [{ resourceId: "metal-plates", quantity: 4 }]);

  const result = confirmPlacement(initial, "trade-station", { x: 18, y: 13 });
  assert.equal(result.ok, true);
  assert.equal(result.transaction.buildingType, "trade-station");
  assert.equal(result.state.resources.find((entry) => entry.id === "metal-plates").quantity, 44);
  assert.equal(result.state.power.totalDemand, 0);
  assert.equal(result.placement.operationalState, MACHINE_STATES.EMPTY);
  assert.deepEqual(result.placement.machineState.inventories.cargo, {
    ownerId: "PLAYER",
    capacity: 4,
    allowedResourceIds: ["metal-plates"],
    entries: [{ resourceId: "metal-plates", quantity: 0 }]
  });

  const reset = resetSessionPlacements(result.state);
  assert.deepEqual(reset.placements, []);
  assert.equal(reset.resources.find((entry) => entry.id === "metal-plates").quantity, 48);
  assert.equal(reset.nextPlacementSequence, 1);
});

test("Trade Station production data rejects cargo capacity or resource drift", () => {
  const wrongCapacity = clone(production);
  wrongCapacity.machineTypes.find((entry) => entry.id === "trade-station").cargo.capacity = 5;
  assert.throws(() => createWorld(wrongCapacity), /exactly four Metal Plates/i);

  const wrongResource = clone(production);
  wrongResource.machineTypes.find((entry) => entry.id === "trade-station").cargo.resourceId = "iron-ore";
  assert.throws(() => createWorld(wrongResource), /exactly four Metal Plates/i);
});

test("Storage emits Plates east and Trade Station accepts them only through its west cargo port", () => {
  const world = seedStoragePlates(createStorageRoute(), 1);
  const storage = machine(world, "storage");
  const station = machine(world, "trade-station");
  const belt = conveyors(world).at(-1);
  const intentions = createTransferIntentions(world).intentions;

  assert.ok(intentions.some((intent) =>
    intent.sourceId === storage.id &&
    intent.sourceInventoryId === "contents" &&
    intent.resourceId === "metal-plates" &&
    intent.destinationId === conveyors(world)[0].id
  ));
  assert.deepEqual(describeConveyorTarget(world, belt, "metal-plates"), {
    type: LOGISTICS_TARGET_TYPES.TRADE_STATION,
    tile: { x: 23, y: 14 },
    structureId: station.id,
    portId: "input",
    inventoryId: "cargo",
    ownerId: "PLAYER",
    acceptsResource: true,
    available: true,
    reason: null
  });

  const rejectedResource = describeConveyorTarget(world, belt, "iron-ore");
  assert.equal(rejectedResource.type, LOGISTICS_TARGET_TYPES.TRADE_STATION);
  assert.equal(rejectedResource.acceptsResource, false);
  assert.equal(rejectedResource.available, false);
  assert.equal(rejectedResource.reason, "RESOURCE REJECTED");
});

test("four physical Plates traverse the route, fill station cargo, and remain conserved", () => {
  const start = seedStoragePlates(createStorageRoute(), 4);
  const delivered = advanceTicks(start, 64);

  assert.equal(inventoryQuantity(machine(delivered, "storage").machineState.inventories.contents, "metal-plates"), 0);
  assert.equal(inventoryQuantity(machine(delivered, "trade-station").machineState.inventories.cargo, "metal-plates"), 4);
  assert.equal(machine(delivered, "trade-station").operationalState, MACHINE_STATES.FULL);
  assert.ok(conveyors(delivered).every((entry) => entry.machineState.item === null));

  const audit = auditLogisticsConservation(delivered);
  const plates = audit.resources.find((entry) => entry.resourceId === "metal-plates");
  assert.equal(audit.conserved, true);
  assert.equal(plates.startingQuantity, 4);
  assert.equal(plates.actualQuantity, 4);
  assert.equal(plates.delta, 0);
});

test("full cargo backpressures the final belt without loss or cross-owner delivery", () => {
  const start = seedStoragePlates(createStorageRoute(), 5);
  const blocked = advanceTicks(start, 100);
  const station = machine(blocked, "trade-station");
  const finalBelt = conveyors(blocked).at(-1);
  assert.equal(inventoryQuantity(station.machineState.inventories.cargo, "metal-plates"), 4);
  assert.equal(finalBelt.operationalState, CONVEYOR_STATES.BLOCKED);
  assert.equal(finalBelt.machineState.item.resourceId, "metal-plates");
  assert.equal(describeConveyorTarget(blocked, finalBelt).reason, "FULL");
  assert.equal(auditLogisticsConservation(blocked).conserved, true);

  const foundryStation = {
    ...station,
    owner: "foundry",
    ownerId: "FOUNDRY",
    machineState: {
      ...station.machineState,
      ownerId: "FOUNDRY",
      inventories: {
        ...station.machineState.inventories,
        cargo: { ...station.machineState.inventories.cargo, ownerId: "FOUNDRY" }
      }
    }
  };
  const ownerMismatchWorld = {
    ...start,
    placements: start.placements.map((entry) => entry.id === station.id ? foundryStation : entry)
  };
  const target = describeConveyorTarget(ownerMismatchWorld, conveyors(ownerMismatchWorld).at(-1), "metal-plates");
  assert.equal(target.type, LOGISTICS_TARGET_TYPES.TRADE_STATION);
  assert.equal(target.available, false);
  assert.equal(target.reason, "OWNER MISMATCH");
});
