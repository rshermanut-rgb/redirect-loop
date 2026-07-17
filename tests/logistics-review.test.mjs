import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { advanceSimulationFrame, createPlacementWorldState } from "../src/simulation/building-placement.js";
import { inventoryQuantity } from "../src/simulation/inventory.js";
import { CONVEYOR_STATES, auditLogisticsConservation } from "../src/simulation/logistics.js";
import {
  createLogisticsReviewWorld,
  resetLogisticsReviewWorld
} from "../src/simulation/logistics-review.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const logistics = JSON.parse(await readFile("data/logistics.json", "utf8"));
const review = JSON.parse(await readFile("data/logistics-review.json", "utf8"));

const REQUIRED_CASES = [
  "straight-eastbound",
  "northbound-line",
  "corner-path",
  "extractor-output",
  "conveyor-to-smelter",
  "smelter-to-storage",
  "blocked-destination",
  "full-smelter-input",
  "full-storage",
  "invalid-resource-smelter",
  "two-sources-one-destination",
  "complete-chain"
];

function baseWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production, logistics);
}

function conveyors(state) {
  return state.placements.filter((entry) => entry.buildingType === "conveyor");
}

function machine(state, buildingType) {
  return state.placements.find((entry) => entry.buildingType === buildingType);
}

function advanceTicks(state, tickCount) {
  let next = state;
  for (let tick = 0; tick < tickCount; tick += 1) {
    next = advanceSimulationFrame(next, 100).state;
  }
  return next;
}

test("logistics review data exposes the exact twelve approved real-simulation cases", () => {
  assert.equal(review.defaultScenarioId, "straight-eastbound");
  assert.deepEqual(review.scenarios.map((scenario) => scenario.id), REQUIRED_CASES);
  for (const scenario of review.scenarios) {
    const first = createLogisticsReviewWorld(baseWorld(), review, scenario.id);
    const second = createLogisticsReviewWorld(baseWorld(), review, scenario.id);
    assert.deepEqual(first, second, `${scenario.id} must seed deterministically`);
    assert.deepEqual(first.logisticsReview, { active: true, scenarioId: scenario.id });
    assert.deepEqual(
      first.placements.map((entry, index) => entry.id),
      first.placements.map((_, index) => `placement-${String(index + 1).padStart(3, "0")}`)
    );
    const seededItems = conveyors(first).map((entry) => entry.machineState.item).filter(Boolean);
    assert.deepEqual(
      seededItems.map((item, index) => item.id),
      seededItems.map((_, index) => `item-${String(index + 1).padStart(6, "0")}`)
    );
    assert.equal(auditLogisticsConservation(first).conserved, true, `${scenario.id} seed must conserve`);
  }
});

test("review cases encode all cardinal, corner, port, blockage, conflict, and full-chain conditions", () => {
  assert.deepEqual(
    conveyors(createLogisticsReviewWorld(baseWorld(), review, "straight-eastbound")).map((entry) => entry.direction),
    ["EAST", "EAST", "EAST"]
  );
  assert.deepEqual(
    conveyors(createLogisticsReviewWorld(baseWorld(), review, "northbound-line")).map((entry) => entry.direction),
    ["NORTH", "NORTH", "NORTH"]
  );
  assert.deepEqual(
    conveyors(createLogisticsReviewWorld(baseWorld(), review, "corner-path")).map((entry) => entry.direction),
    ["EAST", "NORTH", "NORTH"]
  );

  const extractor = createLogisticsReviewWorld(baseWorld(), review, "extractor-output");
  assert.equal(inventoryQuantity(machine(extractor, "extractor").machineState.inventories.output, "iron-ore"), 1);
  assert.equal(conveyors(extractor)[0].operationalState, CONVEYOR_STATES.WAITING_FOR_INPUT);

  const blocked = advanceTicks(createLogisticsReviewWorld(baseWorld(), review, "blocked-destination"), 1);
  assert.equal(conveyors(blocked)[0].operationalState, CONVEYOR_STATES.BLOCKED);

  const invalid = advanceTicks(createLogisticsReviewWorld(baseWorld(), review, "invalid-resource-smelter"), 1);
  assert.equal(conveyors(invalid)[0].operationalState, CONVEYOR_STATES.INVALID_OUTPUT);

  const conflict = createLogisticsReviewWorld(baseWorld(), review, "two-sources-one-destination");
  assert.equal(conveyors(conflict).length, 3);
  assert.equal(conveyors(conflict).filter((entry) => entry.machineState.item).length, 2);

  const complete = createLogisticsReviewWorld(baseWorld(), review, "complete-chain");
  assert.deepEqual(
    complete.placements.map((entry) => entry.buildingType),
    ["generator", "extractor", "conveyor", "conveyor", "conveyor", "conveyor", "smelter", "conveyor", "conveyor", "storage"]
  );
});

test("logistics review reset restores its own exact seed after real movement and production", () => {
  for (const scenarioId of ["corner-path", "extractor-output", "complete-chain"]) {
    const seed = createLogisticsReviewWorld(baseWorld(), review, scenarioId);
    const advanced = advanceTicks(seed, 75);
    const reset = resetLogisticsReviewWorld(advanced, review);
    assert.deepEqual(reset, seed, scenarioId);
  }
});

test("review builder rejects unknown and malformed review state without exposing a normal transfer command", () => {
  assert.throws(
    () => createLogisticsReviewWorld(baseWorld(), review, "missing-case"),
    /Unknown logistics review scenario/
  );
  assert.throws(
    () => resetLogisticsReviewWorld(baseWorld(), review),
    /active review world/
  );
  const ordinary = baseWorld();
  assert.equal(ordinary.logisticsReview, undefined);
  assert.equal(Object.prototype.hasOwnProperty.call(ordinary, "manualTransfer"), false);
});
