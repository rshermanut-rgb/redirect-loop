import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { advanceSimulationFrame, createPlacementWorldState } from "../src/simulation/building-placement.js";
import { inventoryQuantity, inventoryTotal } from "../src/simulation/inventory.js";
import { MACHINE_STATES } from "../src/simulation/production.js";
import {
  createProductionReviewWorld,
  resetProductionReviewWorld
} from "../src/simulation/production-review.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const review = JSON.parse(await readFile("data/production-review.json", "utf8"));

function baseWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production);
}

function machine(state, buildingType) {
  return state.placements.find((entry) => entry.buildingType === buildingType);
}

test("production review data exposes every required deterministic real-simulation case", () => {
  assert.deepEqual(review.scenarios.map((entry) => entry.id), [
    "extractor-empty",
    "extractor-nearly-full",
    "smelter-starved",
    "smelter-running",
    "smelter-output-full",
    "machine-unpowered",
    "storage-partial"
  ]);
  for (const scenario of review.scenarios) {
    const first = createProductionReviewWorld(baseWorld(), review, scenario.id);
    const second = createProductionReviewWorld(baseWorld(), review, scenario.id);
    assert.deepEqual(first, second, `${scenario.id} must seed deterministically`);
    assert.deepEqual(first.placements.map((entry, index) => entry.id),
      first.placements.map((_, index) => `placement-${String(index + 1).padStart(3, "0")}`));
    assert.deepEqual(first.transactions.map((entry, index) => entry.id),
      first.transactions.map((_, index) => `transaction-${String(index + 1).padStart(3, "0")}`));
    assert.deepEqual(first.productionReview, { active: true, scenarioId: scenario.id });
  }
});

test("review scenarios expose exact machine states and local seeded buffers", () => {
  const empty = createProductionReviewWorld(baseWorld(), review, "extractor-empty");
  assert.equal(machine(empty, "extractor").operationalState, MACHINE_STATES.RUNNING);
  assert.equal(inventoryQuantity(machine(empty, "extractor").machineState.inventories.output, "iron-ore"), 0);

  const nearlyFull = createProductionReviewWorld(baseWorld(), review, "extractor-nearly-full");
  assert.equal(inventoryQuantity(machine(nearlyFull, "extractor").machineState.inventories.output, "iron-ore"), 7);

  const starved = createProductionReviewWorld(baseWorld(), review, "smelter-starved");
  assert.equal(machine(starved, "smelter").operationalState, MACHINE_STATES.STARVED_INPUT);

  const running = createProductionReviewWorld(baseWorld(), review, "smelter-running");
  assert.equal(machine(running, "smelter").operationalState, MACHINE_STATES.RUNNING);
  assert.equal(machine(running, "smelter").machineState.progressTicks, 10);

  const blocked = createProductionReviewWorld(baseWorld(), review, "smelter-output-full");
  assert.equal(machine(blocked, "smelter").operationalState, MACHINE_STATES.BLOCKED_OUTPUT);
  assert.equal(inventoryQuantity(machine(blocked, "smelter").machineState.inventories.output, "metal-plates"), 8);

  const unpowered = createProductionReviewWorld(baseWorld(), review, "machine-unpowered");
  assert.equal(machine(unpowered, "extractor").operationalState, MACHINE_STATES.UNPOWERED);

  const storage = createProductionReviewWorld(baseWorld(), review, "storage-partial");
  assert.equal(machine(storage, "storage").operationalState, MACHINE_STATES.PARTIALLY_FILLED);
  assert.equal(inventoryTotal(machine(storage, "storage").machineState.inventories.contents), 8);
});

test("review simulation advances real seeded state and review reset restores the exact seed", () => {
  const seeded = createProductionReviewWorld(baseWorld(), review, "smelter-running");
  let advanced = seeded;
  for (let tick = 0; tick < 20; tick += 1) {
    advanced = advanceSimulationFrame(advanced, 100).state;
  }
  assert.equal(inventoryQuantity(machine(advanced, "smelter").machineState.inventories.output, "metal-plates"), 1);
  const reset = resetProductionReviewWorld(advanced, review);
  assert.deepEqual(reset, seeded);
});

test("review builder rejects unknown cases without adding a normal gameplay transfer path", async () => {
  assert.throws(() => createProductionReviewWorld(baseWorld(), review, "missing"), /unknown production review scenario/i);
  const placementSource = await readFile("src/simulation/building-placement.js", "utf8");
  assert.doesNotMatch(placementSource, /insertInventory|removeInventory|transferInventory/);
});
