import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceSimulationFrame,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  setSimulationPaused,
  setSimulationSpeed,
  toggleSimulationPause
} from "../src/simulation/building-placement.js";
import {
  insertInventory,
  inventoryQuantity,
  inventoryTotal,
  removeInventory,
  serializeInventory
} from "../src/simulation/inventory.js";
import { MACHINE_STATES } from "../src/simulation/production.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function createWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production);
}

function place(state, itemId, anchor) {
  const result = confirmPlacement(state, itemId, anchor);
  assert.equal(result.ok, true, `${itemId} placement should succeed`);
  return result.state;
}

function machine(state, buildingType) {
  return state.placements.find((entry) => entry.buildingType === buildingType);
}

function advanceTicks(state, tickCount, speed = 1) {
  let next = setSimulationSpeed(state, speed);
  const deltaMs = speed === 1 ? 100 : 50;
  for (let tick = 0; tick < tickCount; tick += 1) {
    const advanced = advanceSimulationFrame(next, deltaMs);
    assert.equal(advanced.ticks, 1);
    next = advanced.state;
  }
  return next;
}

function replaceMachineState(state, placementId, updater) {
  const placements = state.placements.map((placement) => placement.id === placementId ? updater(placement) : placement);
  return advanceSimulationFrame({ ...state, placements }, 0).state;
}

test("production data contains the exact fixed timing, recipe, and capacity prototypes", () => {
  assert.deepEqual(production.clock, {
    ticksPerSecond: 10,
    maxFrameDeltaMs: 250,
    supportedSpeeds: [1, 2],
    defaultSpeed: 1
  });
  const byId = Object.fromEntries(production.machineTypes.map((entry) => [entry.id, entry]));
  assert.deepEqual(byId.extractor, {
    id: "extractor",
    kind: "extractor",
    cycleTicks: 20,
    output: { resourceId: "iron-ore", quantity: 1, capacity: 8 }
  });
  assert.deepEqual(byId.smelter, {
    id: "smelter",
    kind: "processor",
    cycleTicks: 30,
    input: { resourceId: "iron-ore", quantity: 2, capacity: 8 },
    output: { resourceId: "metal-plates", quantity: 1, capacity: 8 }
  });
  assert.equal(byId.storage.totalCapacity, 32);
  assert.deepEqual(byId["trade-station"], {
    id: "trade-station",
    kind: "cargo",
    cargo: { resourceId: "metal-plates", capacity: 4 }
  });
  assert.equal(byId.generator.initialState, "ONLINE");
  assert.equal(byId.conveyor.initialState, "LOGISTICS NOT CONNECTED");
});

test("ordinary start contains only player headquarters, factions, construction resources, and zero power", () => {
  const world = createWorld();
  assert.deepEqual(world.authoredStructures.filter((entry) => entry.owner === "player").map((entry) => entry.buildingType), ["headquarters"]);
  assert.equal(world.authoredStructures.filter((entry) => entry.owner !== "player").length, 3);
  assert.ok(world.authoredStructures.filter((entry) => entry.owner !== "player").every((entry) => !entry.machineState));
  assert.deepEqual(world.placements, []);
  assert.equal(scene.conveyors.length, 0);
  assert.deepEqual(world.power, {
    totalSupply: 0,
    totalDemand: 0,
    allocatedDemand: 0,
    remainingSupply: 0,
    assignments: [{
      structureId: "authored-001",
      buildingType: "headquarters",
      supply: 0,
      demand: 0,
      allocatedDemand: 0,
      status: "NOT REQUIRED"
    }]
  });
  assert.deepEqual(world.resources, [
    { id: "biomass", quantity: 8 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 48 },
    { id: "circuits", quantity: 3 }
  ]);
  assert.equal(world.clock.tick, 0);
  assert.equal(world.clock.speed, 1);
  assert.equal(world.clock.paused, false);
});

test("generator, storage, conveyor, and Trade Station receive their exact non-production states", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "storage", { x: 24, y: 13 });
  world = place(world, "conveyor", { x: 20, y: 12 });
  world = place(world, "trade-station", { x: 27, y: 13 });
  assert.equal(machine(world, "generator").operationalState, MACHINE_STATES.ONLINE);
  assert.deepEqual(machine(world, "generator").machineState.inventories, {});
  assert.equal(machine(world, "storage").operationalState, MACHINE_STATES.EMPTY);
  assert.equal(machine(world, "storage").machineState.inventories.contents.capacity, 32);
  assert.equal(machine(world, "conveyor").operationalState, MACHINE_STATES.LOGISTICS_NOT_CONNECTED);
  assert.deepEqual(machine(world, "conveyor").machineState.inventories, {});
  assert.equal(machine(world, "trade-station").operationalState, MACHINE_STATES.EMPTY);
  assert.deepEqual(machine(world, "trade-station").machineState.inventories.cargo, {
    ownerId: "PLAYER",
    capacity: 4,
    allowedResourceIds: ["metal-plates"],
    entries: [{ resourceId: "metal-plates", quantity: 0 }]
  });
});

test("extractor produces one local ore every twenty powered ticks and never changes construction inventory", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "extractor", { x: 15, y: 14 });
  const ledgerBefore = clone({ resources: world.resources, transactions: world.transactions });
  const resourceReference = world.resources;
  world = advanceTicks(world, 19);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 19);
  assert.equal(inventoryQuantity(machine(world, "extractor").machineState.inventories.output, "iron-ore"), 0);
  world = advanceTicks(world, 1);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 0);
  assert.equal(inventoryQuantity(machine(world, "extractor").machineState.inventories.output, "iron-ore"), 1);
  assert.equal(world.resources, resourceReference, "production should retain the construction-resource ledger reference");
  assert.deepEqual({ resources: world.resources, transactions: world.transactions }, ledgerBefore);
  assert.equal(world.resources.find((entry) => entry.id === "iron-ore").quantity, 0);
});

test("1x and 2x produce identical machine results after the same integer tick count", () => {
  let base = createWorld();
  base = place(base, "generator", { x: 18, y: 11 });
  base = place(base, "extractor", { x: 15, y: 14 });
  const oneX = advanceTicks(base, 40, 1);
  const twoX = advanceTicks(base, 40, 2);
  assert.equal(oneX.clock.tick, 40);
  assert.equal(twoX.clock.tick, 40);
  assert.deepEqual(oneX.placements, twoX.placements);
  assert.deepEqual(oneX.resources, twoX.resources);
  assert.deepEqual(oneX.power, twoX.power);
});

test("extractor blocks at capacity and resumes from retained progress when space exists", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "extractor", { x: 15, y: 14 });
  world = advanceTicks(world, 160);
  let extractor = machine(world, "extractor");
  assert.equal(inventoryQuantity(extractor.machineState.inventories.output, "iron-ore"), 8);
  assert.equal(extractor.machineState.progressTicks, 0);
  assert.equal(extractor.operationalState, MACHINE_STATES.BLOCKED_OUTPUT);
  world = advanceTicks(world, 40);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 0);

  world = replaceMachineState(world, extractor.id, (placement) => {
    const removed = removeInventory(placement.machineState.inventories.output, "iron-ore", 1);
    assert.equal(removed.ok, true);
    return {
      ...placement,
      machineState: {
        ...placement.machineState,
        inventories: { ...placement.machineState.inventories, output: removed.inventory }
      }
    };
  });
  assert.equal(machine(world, "extractor").operationalState, MACHINE_STATES.RUNNING);
  world = advanceTicks(world, 20);
  extractor = machine(world, "extractor");
  assert.equal(inventoryQuantity(extractor.machineState.inventories.output, "iron-ore"), 8);
  assert.equal(extractor.operationalState, MACHINE_STATES.BLOCKED_OUTPUT);
});

test("unpowered and paused extractors preserve progress and resume deterministically", () => {
  let world = place(createWorld(), "extractor", { x: 15, y: 14 });
  assert.equal(machine(world, "extractor").operationalState, MACHINE_STATES.UNPOWERED);
  world = advanceTicks(world, 20);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 0);
  world = place(world, "generator", { x: 18, y: 11 });
  world = advanceTicks(world, 7);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 7);

  world = setSimulationPaused(world, true);
  const paused = advanceSimulationFrame(world, 10_000);
  assert.equal(paused.ticks, 0);
  assert.equal(machine(paused.state, "extractor").machineState.progressTicks, 7);
  world = toggleSimulationPause(paused.state);
  world = advanceTicks(world, 13, 2);
  assert.equal(machine(world, "extractor").machineState.progressTicks, 0);
  assert.equal(inventoryQuantity(machine(world, "extractor").machineState.inventories.output, "iron-ore"), 1);
});

test("smelter is starved without input and consumes exactly two ore when a cycle begins", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "smelter", { x: 21, y: 13 });
  let smelter = machine(world, "smelter");
  assert.equal(smelter.operationalState, MACHINE_STATES.STARVED_INPUT);
  world = advanceTicks(world, 30);
  assert.equal(machine(world, "smelter").machineState.progressTicks, 0);

  world = replaceMachineState(world, smelter.id, (placement) => {
    const inserted = insertInventory(placement.machineState.inventories.input, "iron-ore", 4);
    assert.equal(inserted.ok, true);
    return {
      ...placement,
      machineState: {
        ...placement.machineState,
        inventories: { ...placement.machineState.inventories, input: inserted.inventory }
      }
    };
  });
  world = advanceTicks(world, 1);
  smelter = machine(world, "smelter");
  assert.equal(smelter.machineState.cycleActive, true);
  assert.equal(smelter.machineState.progressTicks, 1);
  assert.equal(inventoryQuantity(smelter.machineState.inventories.input, "iron-ore"), 2);
  assert.equal(inventoryQuantity(smelter.machineState.inventories.output, "metal-plates"), 0);
  world = advanceTicks(world, 29);
  smelter = machine(world, "smelter");
  assert.equal(smelter.machineState.cycleActive, false);
  assert.equal(smelter.machineState.progressTicks, 0);
  assert.equal(inventoryQuantity(smelter.machineState.inventories.input, "iron-ore"), 2);
  assert.equal(inventoryQuantity(smelter.machineState.inventories.output, "metal-plates"), 1);
});

test("smelter rejects partial input and blocks before consuming when output is full", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "smelter", { x: 21, y: 13 });
  const smelterId = machine(world, "smelter").id;
  world = replaceMachineState(world, smelterId, (placement) => {
    const inserted = insertInventory(placement.machineState.inventories.input, "iron-ore", 1);
    return {
      ...placement,
      machineState: {
        ...placement.machineState,
        inventories: { ...placement.machineState.inventories, input: inserted.inventory }
      }
    };
  });
  world = advanceTicks(world, 30);
  assert.equal(machine(world, "smelter").operationalState, MACHINE_STATES.STARVED_INPUT);
  assert.equal(inventoryQuantity(machine(world, "smelter").machineState.inventories.input, "iron-ore"), 1);

  world = replaceMachineState(world, smelterId, (placement) => {
    const input = insertInventory(placement.machineState.inventories.input, "iron-ore", 1).inventory;
    const output = insertInventory(placement.machineState.inventories.output, "metal-plates", 8).inventory;
    return {
      ...placement,
      machineState: { ...placement.machineState, inventories: { input, output } }
    };
  });
  assert.equal(machine(world, "smelter").operationalState, MACHINE_STATES.BLOCKED_OUTPUT);
  const before = serializeInventory(machine(world, "smelter").machineState.inventories.input);
  world = advanceTicks(world, 30);
  assert.equal(serializeInventory(machine(world, "smelter").machineState.inventories.input), before);
  assert.equal(machine(world, "smelter").machineState.progressTicks, 0);
});

test("smelter pauses while unpowered and resumes without duplicate output or lost progress", () => {
  let world = place(createWorld(), "smelter", { x: 21, y: 13 });
  const smelterId = machine(world, "smelter").id;
  world = replaceMachineState(world, smelterId, (placement) => {
    const input = insertInventory(placement.machineState.inventories.input, "iron-ore", 2).inventory;
    return { ...placement, machineState: { ...placement.machineState, inventories: { ...placement.machineState.inventories, input } } };
  });
  world = advanceTicks(world, 15);
  assert.equal(machine(world, "smelter").operationalState, MACHINE_STATES.UNPOWERED);
  assert.equal(machine(world, "smelter").machineState.progressTicks, 0);
  assert.equal(inventoryQuantity(machine(world, "smelter").machineState.inventories.input, "iron-ore"), 2);

  world = place(world, "generator", { x: 18, y: 11 });
  world = advanceTicks(world, 12);
  assert.equal(machine(world, "smelter").machineState.progressTicks, 12);
  world = setSimulationPaused(world, true);
  world = advanceSimulationFrame(world, 250).state;
  assert.equal(machine(world, "smelter").machineState.progressTicks, 12);
  world = setSimulationPaused(world, false);
  world = advanceTicks(world, 18);
  const smelter = machine(world, "smelter");
  assert.equal(inventoryQuantity(smelter.machineState.inventories.output, "metal-plates"), 1);
  assert.equal(inventoryQuantity(smelter.machineState.inventories.input, "iron-ore"), 0);
  assert.equal(smelter.machineState.progressTicks, 0);
});

test("storage reports empty, partial, and full from one total-capacity inventory", () => {
  let world = place(createWorld(), "storage", { x: 24, y: 13 });
  const storageId = machine(world, "storage").id;
  assert.equal(machine(world, "storage").operationalState, MACHINE_STATES.EMPTY);
  world = replaceMachineState(world, storageId, (placement) => {
    let contents = insertInventory(placement.machineState.inventories.contents, "iron-ore", 5).inventory;
    contents = insertInventory(contents, "metal-plates", 3).inventory;
    return { ...placement, machineState: { ...placement.machineState, inventories: { contents } } };
  });
  assert.equal(machine(world, "storage").operationalState, MACHINE_STATES.PARTIALLY_FILLED);
  assert.equal(inventoryTotal(machine(world, "storage").machineState.inventories.contents), 8);
  world = replaceMachineState(world, storageId, (placement) => {
    const contents = insertInventory(placement.machineState.inventories.contents, "circuits", 24).inventory;
    return { ...placement, machineState: { ...placement.machineState, inventories: { contents } } };
  });
  assert.equal(machine(world, "storage").operationalState, MACHINE_STATES.FULL);
  assert.equal(inventoryTotal(machine(world, "storage").machineState.inventories.contents), 32);
});

test("reset clears machine state, production progress, time, speed, pause, IDs, resources, power, and deposit use", () => {
  const initial = createWorld();
  let world = place(initial, "generator", { x: 18, y: 11 });
  world = place(world, "extractor", { x: 15, y: 14 });
  world = advanceTicks(world, 20, 2);
  world = setSimulationPaused(world, true);
  const reset = resetSessionPlacements(world);
  assert.deepEqual(reset.placements, []);
  assert.deepEqual(reset.resources, initial.resources);
  assert.deepEqual(reset.transactions, []);
  assert.equal(reset.nextPlacementSequence, 1);
  assert.equal(reset.nextTransactionSequence, 1);
  assert.ok(reset.deposits.every((entry) => entry.usedBy === null));
  assert.deepEqual(reset.power, initial.power);
  assert.deepEqual(reset.clock, initial.clock);
  assert.deepEqual(reset.authoredStructures, initial.authoredStructures);
});

test("production modules remain deterministic and independent of DOM, Canvas, wall-clock reads, and deferred systems", async () => {
  const sources = await Promise.all([
    readFile("src/simulation/simulation-clock.js", "utf8"),
    readFile("src/simulation/inventory.js", "utf8"),
    readFile("src/simulation/production.js", "utf8")
  ]);
  const source = sources.join("\n");
  assert.doesNotMatch(source, /\b(document|window|canvas|context|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /\b(conveyorDirection|transferTo|contract|reward|standing|asteroid|destruction|loopReset)\b/i);
});
