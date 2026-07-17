import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PLACEMENT_FAILURES,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { POWER_STATES } from "../src/simulation/power-allocation.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function createWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production);
}

function quantity(state, id) {
  return state.resources.find((entry) => entry.id === id)?.quantity;
}

function firstValidAnchor(state, itemId) {
  for (let y = 0; y < state.map.rows; y += 1) {
    for (let x = 0; x < state.map.columns; x += 1) {
      if (validatePlacement(state, itemId, { x, y }).valid) return { x, y };
    }
  }
  return null;
}

test("economy data is the exact authored prototype contract", () => {
  assert.deepEqual(economy.resources, [
    { id: "biomass", displayName: "Biomass", hudLabel: "BIOMASS", costCode: "B", iconAsset: "construction", startingQuantity: 8 },
    { id: "iron-ore", displayName: "Iron Ore", hudLabel: "IRON ORE", costCode: "O", iconAsset: "ore", startingQuantity: 0 },
    { id: "metal-plates", displayName: "Metal Plates", hudLabel: "M PLATES", costCode: "P", iconAsset: "plate", startingQuantity: 48 },
    { id: "circuits", displayName: "Circuits", hudLabel: "CIRCUITS", costCode: "C", iconAsset: "sensor", startingQuantity: 3 }
  ]);
  assert.deepEqual(economy.buildingTypes, [
    { id: "headquarters", cost: [], power: { supply: 0, demand: 0 } },
    { id: "generator", cost: [
      { resourceId: "metal-plates", quantity: 8 },
      { resourceId: "biomass", quantity: 6 },
      { resourceId: "circuits", quantity: 2 }
    ], power: { supply: 4, demand: 0 } },
    { id: "extractor", cost: [
      { resourceId: "metal-plates", quantity: 8 },
      { resourceId: "circuits", quantity: 1 }
    ], power: { supply: 0, demand: 2 } },
    { id: "smelter", cost: [{ resourceId: "metal-plates", quantity: 8 }], power: { supply: 0, demand: 2 } },
    { id: "storage", cost: [{ resourceId: "metal-plates", quantity: 6 }], power: { supply: 0, demand: 0 } },
    { id: "conveyor", cost: [{ resourceId: "metal-plates", quantity: 1 }], power: { supply: 0, demand: 0 } },
    { id: "trade-station", cost: [{ resourceId: "metal-plates", quantity: 4 }], power: { supply: 0, demand: 0 } }
  ]);
});

test("world initialization keeps runtime quantities separate and starts headquarters-only at zero power", () => {
  const sceneBefore = clone(scene);
  const economyBefore = clone(economy);
  const world = createWorld();
  assert.deepEqual(world.resources, [
    { id: "biomass", quantity: 8 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 48 },
    { id: "circuits", quantity: 3 }
  ]);
  assert.deepEqual(world.initialResources, world.resources);
  assert.deepEqual(world.transactions, []);
  assert.equal(world.nextTransactionSequence, 1);
  assert.equal(world.power.totalSupply, 0);
  assert.equal(world.power.totalDemand, 0);
  assert.equal(world.power.allocatedDemand, 0);
  assert.equal(world.power.remainingSupply, 0);
  assert.deepEqual(world.power.assignments.map((assignment) => assignment.structureId), ["authored-001"]);
  assert.deepEqual(
    world.authoredStructures.filter((entry) => entry.owner === "player").map((entry) => entry.buildingType),
    ["headquarters"]
  );
  assert.equal(world.authoredStructures.some((entry) => entry.itemId === "conveyor"), false);
  assert.deepEqual(scene, sceneBefore);
  assert.deepEqual(economy, economyBefore);
});

test("authoritative placement validation combines space, deposit, and ordered affordability", () => {
  const initial = createWorld();
  const initialBefore = clone(initial);
  const validation = validatePlacement(initial, "generator", { x: 18, y: 11 });
  assert.equal(validation.valid, true);
  assert.deepEqual(validation.cost, economy.buildingTypes.find((entry) => entry.id === "generator").cost);
  assert.equal(validation.affordability.affordable, true);
  assert.deepEqual(validation.missingResources, []);
  assert.deepEqual(initial, initialBefore, "validation mutated world state");

  const confirmed = confirmPlacement(initial, "generator", { x: 18, y: 11 });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.transaction.id, "transaction-001");
  assert.equal(confirmed.transaction.referenceId, "placement-001");
  assert.deepEqual(confirmed.state.placements.map((entry) => entry.id), ["placement-001"]);
  assert.equal(confirmed.placement.operationalState, "ONLINE");
  assert.deepEqual(confirmed.state.transactions.map((entry) => entry.id), ["transaction-001"]);
  assert.deepEqual(confirmed.state.resources, [
    { id: "biomass", quantity: 2 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 40 },
    { id: "circuits", quantity: 1 }
  ]);
  assert.equal(confirmed.state.power.totalSupply, 4);
  assert.equal(confirmed.state.power.totalDemand, 0);

  const unaffordable = validatePlacement(confirmed.state, "generator", { x: 27, y: 14 });
  assert.equal(unaffordable.valid, false);
  assert.equal(unaffordable.reason, PLACEMENT_FAILURES.INSUFFICIENT_RESOURCES);
  assert.deepEqual(unaffordable.missingResources, [
    { resourceId: "biomass", required: 6, available: 2, missing: 4 },
    { resourceId: "circuits", required: 2, available: 1, missing: 1 }
  ]);
  const rejected = confirmPlacement(confirmed.state, "generator", { x: 27, y: 14 });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.state, confirmed.state);
  assert.equal(rejected.transaction, null);
  assert.equal(rejected.state.placements.length, 1);
  assert.equal(rejected.state.transactions.length, 1);
});

test("spatial rejection deducts nothing and successful construction inserts and charges once", () => {
  const initial = createWorld();
  const invalid = confirmPlacement(initial, "generator", { x: 7, y: 7 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.validation.reason, PLACEMENT_FAILURES.WATER);
  assert.equal(invalid.state, initial);
  assert.deepEqual(initial.transactions, []);

  const first = confirmPlacement(initial, "storage", { x: 18, y: 11 });
  assert.equal(first.ok, true);
  assert.equal(quantity(first.state, "metal-plates"), 42);
  const repeated = confirmPlacement(first.state, "storage", { x: 18, y: 11 });
  assert.equal(repeated.ok, false);
  assert.equal(repeated.validation.reason, PLACEMENT_FAILURES.PLACED_STRUCTURE);
  assert.equal(repeated.state, first.state);
  assert.equal(quantity(repeated.state, "metal-plates"), 42);
  assert.equal(repeated.state.transactions.length, 1);
  assert.equal(repeated.state.nextPlacementSequence, 2);
  assert.equal(repeated.state.nextTransactionSequence, 2);
});

test("starting resources fund the intended chain, Trade Station, and eight conveyors exactly as authored", () => {
  let world = createWorld();
  const sequence = [
    "generator", "extractor", "smelter", "storage", "trade-station", ...Array(8).fill("conveyor")
  ];
  for (const itemId of sequence) {
    const anchor = firstValidAnchor(world, itemId);
    assert.ok(anchor, `${itemId} should have an affordable valid anchor`);
    const confirmed = confirmPlacement(world, itemId, anchor);
    assert.equal(confirmed.ok, true, `${itemId} confirmation should succeed`);
    world = confirmed.state;
  }
  assert.equal(world.placements.length, 13);
  assert.equal(world.transactions.length, 13);
  assert.deepEqual(world.placements.map((entry) => entry.id), Array.from({ length: 13 }, (_, index) => `placement-${String(index + 1).padStart(3, "0")}`));
  assert.deepEqual(world.transactions.map((entry) => entry.id), Array.from({ length: 13 }, (_, index) => `transaction-${String(index + 1).padStart(3, "0")}`));
  assert.deepEqual(world.resources, [
    { id: "biomass", quantity: 2 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 6 },
    { id: "circuits", quantity: 0 }
  ]);
  assert.equal(world.power.totalSupply, 4);
  assert.equal(world.power.totalDemand, 4);
  assert.equal(world.power.allocatedDemand, 4);
  assert.ok(world.power.assignments.filter((entry) => entry.demand > 0).every((entry) => entry.status === POWER_STATES.POWERED));
});

test("session reset restores economy, deposits, power, and both deterministic ID sequences", () => {
  const initial = createWorld();
  const generator = confirmPlacement(initial, "generator", { x: 18, y: 11 });
  const extractor = confirmPlacement(generator.state, "extractor", { x: 15, y: 14 });
  assert.equal(extractor.state.power.totalSupply, 4);
  assert.equal(extractor.state.power.totalDemand, 2);
  assert.equal(extractor.state.deposits.find((entry) => entry.id === "deposit-001").usedBy, "placement-002");

  const reset = resetSessionPlacements(extractor.state);
  assert.deepEqual(reset.resources, initial.resources);
  assert.deepEqual(reset.initialResources, initial.initialResources);
  assert.deepEqual(reset.transactions, []);
  assert.deepEqual(reset.placements, []);
  assert.equal(reset.nextPlacementSequence, 1);
  assert.equal(reset.nextTransactionSequence, 1);
  assert.ok(reset.deposits.every((entry) => entry.usedBy === null));
  assert.deepEqual(reset.power, initial.power);

  const afterReset = confirmPlacement(reset, "generator", { x: 18, y: 11 });
  assert.equal(afterReset.placement.id, "placement-001");
  assert.equal(afterReset.transaction.id, "transaction-001");
});

test("economy schema rejects scope drift and incomplete authored values", () => {
  const missingEconomy = () => createPlacementWorldState(scene, catalog.items, undefined, production);
  assert.throws(missingEconomy, /authored economy data/i);

  const extraResource = clone(economy);
  extraResource.resources.push({ id: "gold", displayName: "Gold", hudLabel: "GLD", costCode: "G", iconAsset: "ore", startingQuantity: 0 });
  assert.throws(() => createPlacementWorldState(scene, catalog.items, extraResource, production), /exactly 4/i);

  const missingMetadata = clone(economy);
  delete missingMetadata.resources[0].hudLabel;
  assert.throws(() => createPlacementWorldState(scene, catalog.items, missingMetadata, production), /complete UI metadata/i);

  const invalidHeadquarters = clone(economy);
  invalidHeadquarters.buildingTypes[0].power.demand = 1;
  assert.throws(() => createPlacementWorldState(scene, catalog.items, invalidHeadquarters, production), /headquarters/i);

  const missingBuildingType = clone(scene);
  delete missingBuildingType.buildings[0].buildingType;
  assert.throws(() => createPlacementWorldState(missingBuildingType, catalog.items, economy, production), /known building type/i);
});
