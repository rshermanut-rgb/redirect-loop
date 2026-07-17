import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceSimulationFrame,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  setSimulationPaused,
  setSimulationSpeed
} from "../src/simulation/building-placement.js";
import { insertInventory, inventoryQuantity } from "../src/simulation/inventory.js";
import {
  CONVEYOR_DIRECTIONS,
  CONVEYOR_STATES,
  DEFAULT_CONVEYOR_DIRECTION,
  LOGISTICS_TARGET_TYPES,
  auditLogisticsConservation,
  conveyorDirectionOffset,
  createTransferIntentions,
  describeConveyorTarget,
  portWorldPositions,
  rebaseLogisticsAudit,
  rotateConveyorDirection,
  synchronizeConveyorStates
} from "../src/simulation/logistics.js";
import { createLogisticsReviewWorld } from "../src/simulation/logistics-review.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const logistics = JSON.parse(await readFile("data/logistics.json", "utf8"));
const review = JSON.parse(await readFile("data/logistics-review.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function createWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production, logistics);
}

function place(state, itemId, anchor, direction = null) {
  const result = confirmPlacement(
    state,
    itemId,
    anchor,
    direction ? { direction } : {}
  );
  assert.equal(result.ok, true, `${itemId} placement should succeed: ${result.validation.reason}`);
  return result.state;
}

function advanceTicks(state, tickCount, speed = 1) {
  let next = setSimulationSpeed(state, speed);
  const deltaMs = speed === 1 ? 100 : 50;
  for (let tick = 0; tick < tickCount; tick += 1) {
    const result = advanceSimulationFrame(next, deltaMs);
    assert.equal(result.ticks, 1);
    next = result.state;
  }
  return next;
}

function conveyor(state, idOrIndex = 0) {
  const conveyors = state.placements.filter((entry) => entry.buildingType === "conveyor");
  return typeof idOrIndex === "string" ? conveyors.find((entry) => entry.id === idOrIndex) : conveyors[idOrIndex];
}

function machine(state, buildingType) {
  return state.placements.find((entry) => entry.buildingType === buildingType);
}

function seedConveyorItem(state, conveyorId, resourceId, movementProgressTicks) {
  const target = conveyor(state, conveyorId);
  const offset = conveyorDirectionOffset(target.direction);
  const item = {
    id: `item-${String(state.nextItemSequence).padStart(6, "0")}`,
    resourceId,
    currentConveyorId: target.id,
    sourceLocation: { type: "TEST", sourceId: "test-seed" },
    previousTile: { x: target.anchor.x - offset.x, y: target.anchor.y - offset.y },
    movementProgressTicks
  };
  const placements = state.placements.map((entry) => entry.id === target.id ? {
    ...entry,
    machineState: { ...entry.machineState, item, movementProgressTicks }
  } : entry);
  return rebaseLogisticsAudit(synchronizeConveyorStates({
    ...state,
    placements,
    nextItemSequence: state.nextItemSequence + 1
  }));
}

function itemSnapshot(state) {
  return state.placements
    .filter((entry) => entry.buildingType === "conveyor")
    .map((entry) => ({
      id: entry.id,
      state: entry.operationalState,
      item: entry.machineState.item
    }));
}

test("logistics data fixes one-slot cardinal movement to ten ticks and two resources", () => {
  const world = createWorld();
  assert.equal(world.logistics.movementTicksPerTile, 10);
  assert.deepEqual(world.logistics.supportedResourceIds, ["iron-ore", "metal-plates"]);
  assert.equal(world.nextItemSequence, 1);
  assert.deepEqual(world.logisticsAudit.starting, { "iron-ore": 0, "metal-plates": 0 });
});

test("Conveyor direction defaults east, rotates both ways, persists, and returns east after reset", () => {
  assert.equal(DEFAULT_CONVEYOR_DIRECTION, CONVEYOR_DIRECTIONS.EAST);
  assert.equal(rotateConveyorDirection("EAST"), "SOUTH");
  assert.equal(rotateConveyorDirection("SOUTH"), "WEST");
  assert.equal(rotateConveyorDirection("WEST"), "NORTH");
  assert.equal(rotateConveyorDirection("NORTH"), "EAST");
  assert.equal(rotateConveyorDirection("EAST", -1), "NORTH");
  assert.deepEqual(conveyorDirectionOffset("NORTH"), { x: 0, y: -1 });
  assert.deepEqual(conveyorDirectionOffset("EAST"), { x: 1, y: 0 });
  assert.deepEqual(conveyorDirectionOffset("SOUTH"), { x: 0, y: 1 });
  assert.deepEqual(conveyorDirectionOffset("WEST"), { x: -1, y: 0 });

  let world = place(createWorld(), "conveyor", { x: 17, y: 12 }, "NORTH");
  assert.equal(conveyor(world).direction, "NORTH");
  world = resetSessionPlacements(world);
  world = place(world, "conveyor", { x: 17, y: 12 });
  assert.equal(conveyor(world).direction, "EAST");
});

test("machine ports use the exact fixed lower-row contact and external target tiles", () => {
  const world = createWorld();
  const structure = (buildingType) => ({ buildingType, anchor: { x: 10, y: 20 } });
  assert.deepEqual(portWorldPositions(structure("extractor"), world.logistics), [{
    id: "output",
    kind: "OUTPUT",
    side: "EAST",
    inventoryId: "output",
    resourceIds: ["iron-ore"],
    contactTile: { x: 11, y: 21 },
    targetTile: { x: 12, y: 21 }
  }]);
  assert.deepEqual(portWorldPositions(structure("smelter"), world.logistics), [{
    id: "input",
    kind: "INPUT",
    side: "WEST",
    inventoryId: "input",
    resourceIds: ["iron-ore"],
    contactTile: { x: 10, y: 21 },
    targetTile: { x: 9, y: 21 }
  }, {
    id: "output",
    kind: "OUTPUT",
    side: "EAST",
    inventoryId: "output",
    resourceIds: ["metal-plates"],
    contactTile: { x: 11, y: 21 },
    targetTile: { x: 12, y: 21 }
  }]);
  assert.deepEqual(portWorldPositions(structure("storage"), world.logistics), [{
    id: "input",
    kind: "INPUT",
    side: "WEST",
    inventoryId: "contents",
    resourceIds: ["iron-ore", "metal-plates"],
    contactTile: { x: 10, y: 21 },
    targetTile: { x: 9, y: 21 }
  }, {
    id: "output",
    kind: "OUTPUT",
    side: "EAST",
    inventoryId: "contents",
    resourceIds: ["metal-plates"],
    contactTile: { x: 11, y: 21 },
    targetTile: { x: 12, y: 21 }
  }]);
  assert.deepEqual(portWorldPositions(structure("trade-station"), world.logistics), [{
    id: "input",
    kind: "INPUT",
    side: "WEST",
    inventoryId: "cargo",
    resourceIds: ["metal-plates"],
    contactTile: { x: 10, y: 21 },
    targetTile: { x: 9, y: 21 }
  }]);
  assert.deepEqual(portWorldPositions(structure("generator"), world.logistics), []);
  assert.deepEqual(portWorldPositions(structure("headquarters"), world.logistics), []);
});

test("empty belts distinguish no upstream source from a recognized waiting input", () => {
  const line = createLogisticsReviewWorld(createWorld(), review, "straight-eastbound");
  assert.equal(conveyor(line, 0).operationalState, CONVEYOR_STATES.MOVING_ORE);
  assert.equal(conveyor(line, 1).operationalState, CONVEYOR_STATES.WAITING_FOR_INPUT);
  assert.equal(conveyor(line, 2).operationalState, CONVEYOR_STATES.WAITING_FOR_INPUT);

  const isolated = place(createWorld(), "conveyor", { x: 17, y: 12 }, "NORTH");
  assert.equal(conveyor(isolated).operationalState, CONVEYOR_STATES.EMPTY);
});

test("an item takes exactly ten ticks to enter the next Conveyor and retains stable provenance", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "straight-eastbound");
  const itemId = conveyor(start, 0).machineState.item.id;
  const nine = advanceTicks(start, 9);
  assert.equal(conveyor(nine, 0).machineState.item.movementProgressTicks, 9);
  assert.equal(conveyor(nine, 1).machineState.item, null);

  const ten = advanceTicks(nine, 1);
  assert.equal(conveyor(ten, 0).machineState.item, null);
  assert.equal(conveyor(ten, 1).machineState.item.id, itemId);
  assert.equal(conveyor(ten, 1).machineState.item.currentConveyorId, conveyor(ten, 1).id);
  assert.equal(conveyor(ten, 1).machineState.item.movementProgressTicks, 0);
  assert.equal(conveyor(ten, 1).machineState.movementProgressTicks, 0);
  assert.deepEqual(conveyor(ten, 1).machineState.item.previousTile, { x: 17, y: 12 });
});

test("pause freezes a mid-belt item and 1x/2x match after equal tick counts", () => {
  const start = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "straight-eastbound"), 4);
  const paused = setSimulationPaused(start, true);
  const frozen = advanceSimulationFrame(paused, 1000);
  assert.equal(frozen.ticks, 0);
  assert.deepEqual(itemSnapshot(frozen.state), itemSnapshot(paused));

  const one = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "corner-path"), 17, 1);
  const two = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "corner-path"), 17, 2);
  assert.deepEqual(itemSnapshot(one), itemSnapshot(two));
});

test("different destination directions create a deterministic corner without changing timing", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "corner-path");
  const afterFirstTile = advanceTicks(start, 10);
  assert.equal(conveyor(afterFirstTile, 1).direction, "NORTH");
  assert.deepEqual(conveyor(afterFirstTile, 1).machineState.item.previousTile, { x: 17, y: 14 });
  const afterCorner = advanceTicks(afterFirstTile, 10);
  assert.equal(conveyor(afterCorner, 2).machineState.item.resourceId, "iron-ore");
  assert.deepEqual(conveyor(afterCorner, 2).machineState.item.previousTile, { x: 18, y: 14 });
});

test("snapshot occupancy blocks one tick and movement resumes after the destination clears", () => {
  let world = createWorld();
  world = place(world, "conveyor", { x: 17, y: 12 }, "EAST");
  world = place(world, "conveyor", { x: 18, y: 12 }, "EAST");
  world = place(world, "conveyor", { x: 19, y: 12 }, "EAST");
  world = seedConveyorItem(world, conveyor(world, 0).id, "iron-ore", 9);
  world = seedConveyorItem(world, conveyor(world, 1).id, "metal-plates", 9);

  const firstTick = advanceTicks(world, 1);
  assert.equal(conveyor(firstTick, 0).operationalState, CONVEYOR_STATES.BLOCKED);
  assert.equal(conveyor(firstTick, 1).machineState.item, null);
  assert.equal(conveyor(firstTick, 2).machineState.item.resourceId, "metal-plates");

  const secondTick = advanceTicks(firstTick, 1);
  assert.equal(conveyor(secondTick, 0).machineState.item, null);
  assert.equal(conveyor(secondTick, 1).machineState.item.resourceId, "iron-ore");
});

test("Extractor output enters only its fixed Conveyor target and allocates a stable item ID atomically", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "extractor-output");
  const extractor = machine(start, "extractor");
  assert.equal(inventoryQuantity(extractor.machineState.inventories.output, "iron-ore"), 1);
  const before = clone(start);
  const { state: after } = advanceSimulationFrame(start, 100);
  assert.deepEqual(start, before, "simulation mutated its input world");
  assert.equal(inventoryQuantity(machine(after, "extractor").machineState.inventories.output, "iron-ore"), 0);
  assert.equal(conveyor(after).machineState.item.id, "item-000001");
  assert.equal(conveyor(after).machineState.item.resourceId, "iron-ore");
  assert.deepEqual(conveyor(after).machineState.item.previousTile, { x: 16, y: 14 });
  assert.equal(after.nextItemSequence, 2);
});

test("machines never transfer directly or through a non-port side", () => {
  let adjacent = createWorld();
  adjacent = place(adjacent, "generator", { x: 20, y: 11 });
  adjacent = place(adjacent, "extractor", { x: 15, y: 13 });
  adjacent = place(adjacent, "smelter", { x: 17, y: 13 });
  adjacent = advanceTicks(adjacent, 60);
  assert.ok(inventoryQuantity(machine(adjacent, "extractor").machineState.inventories.output, "iron-ore") > 0);
  assert.equal(inventoryQuantity(machine(adjacent, "smelter").machineState.inventories.input, "iron-ore"), 0);

  let wrongSide = createWorld();
  wrongSide = place(wrongSide, "smelter", { x: 21, y: 13 });
  wrongSide = place(wrongSide, "conveyor", { x: 21, y: 12 }, "SOUTH");
  wrongSide = seedConveyorItem(wrongSide, conveyor(wrongSide).id, "iron-ore", 9);
  wrongSide = advanceTicks(wrongSide, 1);
  assert.equal(conveyor(wrongSide).operationalState, CONVEYOR_STATES.INVALID_OUTPUT);
  assert.equal(inventoryQuantity(machine(wrongSide, "smelter").machineState.inventories.input, "iron-ore"), 0);
  assert.equal(describeConveyorTarget(wrongSide, conveyor(wrongSide)).type, LOGISTICS_TARGET_TYPES.BLOCKED_TERRAIN);
});

test("Conveyor delivers one Ore atomically into the Smelter input port", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "conveyor-to-smelter");
  const after = advanceTicks(start, 1);
  assert.equal(conveyor(after).machineState.item, null);
  assert.equal(inventoryQuantity(machine(after, "smelter").machineState.inventories.input, "iron-ore"), 1);
  const target = describeConveyorTarget(start, conveyor(start));
  assert.equal(target.type, LOGISTICS_TARGET_TYPES.SMELTER);
  assert.equal(target.portId, "input");
  assert.equal(target.acceptsResource, true);
});

test("Smelter output crosses real Conveyors and enters Storage", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "smelter-to-storage");
  const afterMachineTransfer = advanceTicks(start, 1);
  assert.equal(inventoryQuantity(machine(afterMachineTransfer, "smelter").machineState.inventories.output, "metal-plates"), 0);
  assert.equal(conveyor(afterMachineTransfer, 0).machineState.item.resourceId, "metal-plates");
  const delivered = advanceTicks(afterMachineTransfer, 20);
  assert.equal(conveyor(delivered, 1).machineState.item, null);
  assert.equal(inventoryQuantity(machine(delivered, "storage").machineState.inventories.contents, "metal-plates"), 1);
});

test("full and invalid machine destinations reject without deleting or partially inserting", () => {
  const fullSmelter = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "full-smelter-input"), 1);
  assert.equal(conveyor(fullSmelter).operationalState, CONVEYOR_STATES.BLOCKED);
  assert.equal(conveyor(fullSmelter).machineState.item.resourceId, "iron-ore");
  assert.equal(inventoryQuantity(machine(fullSmelter, "smelter").machineState.inventories.input, "iron-ore"), 8);

  const fullStorage = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "full-storage"), 1);
  assert.equal(conveyor(fullStorage).operationalState, CONVEYOR_STATES.BLOCKED);
  assert.equal(conveyor(fullStorage).machineState.item.resourceId, "metal-plates");
  assert.equal(inventoryQuantity(machine(fullStorage, "storage").machineState.inventories.contents, "metal-plates"), 16);

  const wrongResource = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "invalid-resource-smelter"), 1);
  assert.equal(conveyor(wrongResource).operationalState, CONVEYOR_STATES.INVALID_OUTPUT);
  assert.equal(conveyor(wrongResource).machineState.item.resourceId, "metal-plates");
  assert.equal(inventoryQuantity(machine(wrongResource, "smelter").machineState.inventories.input, "iron-ore"), 0);
});

test("two sources targeting one slot resolve by lowest deterministic source ID", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "two-sources-one-destination");
  const intentionResult = createTransferIntentions(start);
  assert.deepEqual(intentionResult.intentions.map((entry) => entry.sourceId), ["placement-001", "placement-002"]);
  const after = advanceTicks(start, 1);
  assert.equal(conveyor(after, "placement-001").machineState.item, null);
  assert.equal(conveyor(after, "placement-002").machineState.item.resourceId, "metal-plates");
  assert.equal(conveyor(after, "placement-003").machineState.item.resourceId, "iron-ore");
  assert.equal(conveyor(after, "placement-003").machineState.item.id, "item-000001");
});

test("complete chain conserves every item over a long deterministic run and never changes construction funds", () => {
  const start = createLogisticsReviewWorld(createWorld(), review, "complete-chain");
  const constructionResources = clone(start.resources);
  const after = advanceTicks(start, 2000);
  assert.deepEqual(after.resources, constructionResources);
  assert.ok(inventoryQuantity(machine(after, "storage").machineState.inventories.contents, "metal-plates") > 0);
  const audit = auditLogisticsConservation(after);
  assert.equal(audit.conserved, true);
  assert.ok(audit.resources.every((entry) => entry.delta === 0));
  assert.ok(audit.resources.find((entry) => entry.resourceId === "iron-ore").producedQuantity > 0);
  assert.ok(audit.resources.find((entry) => entry.resourceId === "iron-ore").recipeConsumedQuantity > 0);
  assert.ok(audit.resources.find((entry) => entry.resourceId === "metal-plates").recipeProducedQuantity > 0);
  const itemIds = after.placements
    .map((entry) => entry.machineState?.item?.id)
    .filter(Boolean);
  assert.equal(new Set(itemIds).size, itemIds.length, "a physical item ID was duplicated");
});

test("ordinary reset clears logistics state, IDs, clock, power, and machine contents", () => {
  const running = advanceTicks(createLogisticsReviewWorld(createWorld(), review, "complete-chain"), 80, 2);
  const reset = resetSessionPlacements(running);
  assert.deepEqual(reset.placements, []);
  assert.equal(reset.nextPlacementSequence, 1);
  assert.equal(reset.nextItemSequence, 1);
  assert.equal(reset.clock.tick, 0);
  assert.equal(reset.clock.speed, 1);
  assert.equal(reset.clock.paused, false);
  assert.equal(reset.power.totalSupply, 0);
  assert.equal(reset.power.allocatedDemand, 0);
  assert.deepEqual(reset.logisticsAudit, {
    resourceIds: ["iron-ore", "metal-plates"],
    starting: { "iron-ore": 0, "metal-plates": 0 },
    sourceProduced: { "iron-ore": 0, "metal-plates": 0 },
    recipeConsumed: { "iron-ore": 0, "metal-plates": 0 },
    recipeProduced: { "iron-ore": 0, "metal-plates": 0 },
    externalRemoved: { "iron-ore": 0, "metal-plates": 0 }
  });
});

test("logistics core has no browser, Canvas, wall-clock, contract, faction AI, or catastrophe dependencies", async () => {
  for (const path of [
    "src/simulation/logistics.js",
    "src/simulation/logistics-review.js"
  ]) {
    const source = await readFile(path, "utf8");
    assert.equal(/\b(document|window|canvas|getContext|requestAnimationFrame|performance|Date|setTimeout|setInterval)\b/.test(source), false, path);
    assert.equal(/trade contract|faction ai|asteroid|destruction|time loop/i.test(source), false, path);
  }
});
