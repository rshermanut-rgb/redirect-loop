import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { insertInventory, inventoryQuantity } from "../src/simulation/inventory.js";
import {
  applyTransferIntentions,
  auditLogisticsConservation,
  auditLogisticsConservationByOwner,
  createTransferIntentions,
  describeConveyorTarget,
  initializeLogisticsStructure,
  normalizeLogisticsData,
  rebaseLogisticsAudit
} from "../src/simulation/logistics.js";
import { OWNER_IDS, normalizeOwnerId, ownerIdOf } from "../src/simulation/owners.js";
import {
  calculatePowerByOwner,
  calculatePowerState
} from "../src/simulation/power-allocation.js";
import {
  advanceProductionTicks,
  advanceProductionTick,
  initializeProductionStructure,
  normalizeProductionData
} from "../src/simulation/production.js";

const economyData = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = normalizeProductionData(
  JSON.parse(await readFile("data/production.json", "utf8")),
  economyData.resources.map((entry) => entry.id)
);
const logistics = normalizeLogisticsData(
  JSON.parse(await readFile("data/logistics.json", "utf8")),
  production
);

function structure(id, owner, buildingType, x, y, width = 2, height = 2) {
  const base = {
    id,
    owner,
    buildingType,
    anchor: { x, y },
    footprint: { x, y, width, height }
  };
  const produced = initializeProductionStructure(base, production);
  return initializeLogisticsStructure(produced, logistics);
}

function seedOutput(machine, resourceId) {
  const inserted = insertInventory(machine.machineState.inventories.output, resourceId, 1);
  assert.equal(inserted.ok, true);
  return {
    ...machine,
    machineState: {
      ...machine.machineState,
      inventories: { ...machine.machineState.inventories, output: inserted.inventory }
    }
  };
}

function flatState(placements) {
  return {
    logistics,
    production,
    power: calculatePowerState(placements, economyData.buildingTypes),
    powerByOwner: calculatePowerByOwner(placements, economyData.buildingTypes),
    map: {
      columns: 12,
      rows: 4,
      terrainRows: Array.from({ length: 4 }, () => "g".repeat(12))
    },
    roads: [],
    scenery: [],
    deposits: [],
    authoredStructures: [],
    placements,
    nextItemSequence: 1,
    nextItemSequenceByOwner: { PLAYER: 1, FOUNDRY: 1, MERIDIAN: 1 },
    logisticsAudit: null,
    logisticsAuditByOwner: null
  };
}

test("canonical owners accept legacy casing but reject unknown simulation owners", () => {
  assert.equal(normalizeOwnerId("player"), OWNER_IDS.PLAYER);
  assert.equal(ownerIdOf({ owner: "foundry" }), OWNER_IDS.FOUNDRY);
  assert.equal(ownerIdOf({ ownerId: "MERIDIAN", owner: "research" }), OWNER_IDS.MERIDIAN);
  assert.throws(() => normalizeOwnerId("unapproved"), /unknown simulation owner/i);
});

test("power allocation creates three stable pools while preserving the PLAYER projection", () => {
  const structures = [
    { id: "p-generator", owner: "player", buildingType: "generator" },
    { id: "p-extractor", ownerId: "PLAYER", buildingType: "extractor" },
    { id: "f-generator", owner: "foundry", buildingType: "generator" },
    { id: "f-extractor", ownerId: "FOUNDRY", buildingType: "extractor" },
    { id: "m-sensor", owner: "meridian", buildingType: null }
  ];
  const pools = calculatePowerByOwner(structures, economyData.buildingTypes);
  assert.deepEqual(Object.keys(pools), ["PLAYER", "FOUNDRY", "MERIDIAN"]);
  assert.equal(pools.PLAYER.totalSupply, 4);
  assert.equal(pools.PLAYER.totalDemand, 2);
  assert.equal(pools.FOUNDRY.totalSupply, 4);
  assert.equal(pools.FOUNDRY.totalDemand, 2);
  assert.equal(pools.MERIDIAN.totalSupply, 0);
  assert.ok(pools.FOUNDRY.assignments.every((entry) => entry.ownerId === "FOUNDRY"));
  assert.deepEqual(
    calculatePowerState(structures, economyData.buildingTypes),
    {
      totalSupply: 4,
      totalDemand: 2,
      allocatedDemand: 2,
      remainingSupply: 2,
      assignments: pools.PLAYER.assignments.map(({ ownerId: _ownerId, ...entry }) => entry)
    }
  );
});

test("machine inventories, power, progress, and events remain owned by their source economy", () => {
  const machines = [
    structure("p-generator", "player", "generator", 0, 0),
    structure("p-extractor", "player", "extractor", 2, 0),
    structure("f-generator", "foundry", "generator", 5, 0),
    structure("f-extractor", "foundry", "extractor", 7, 0)
  ];
  const powerByOwner = calculatePowerByOwner(machines, economyData.buildingTypes);
  const afterNineteen = advanceProductionTicks(machines, powerByOwner, production, 19);
  const final = advanceProductionTick(afterNineteen, powerByOwner, production);
  const player = final.structures.find((entry) => entry.id === "p-extractor");
  const foundry = final.structures.find((entry) => entry.id === "f-extractor");
  assert.equal(player.machineState.inventories.output.ownerId, "PLAYER");
  assert.equal(foundry.machineState.inventories.output.ownerId, "FOUNDRY");
  assert.equal(player.machineState.ownerId, "PLAYER");
  assert.equal(foundry.machineState.ownerId, "FOUNDRY");
  assert.equal(inventoryQuantity(player.machineState.inventories.output, "iron-ore"), 1);
  assert.equal(inventoryQuantity(foundry.machineState.inventories.output, "iron-ore"), 1);
  assert.deepEqual(final.events.map((event) => event.ownerId), ["FOUNDRY", "PLAYER"]);
});

test("same-owner transfers get independent IDs and both conservation audits remain exact", () => {
  const placements = [
    seedOutput(structure("p-extractor", "player", "extractor", 0, 0), "iron-ore"),
    structure("p-belt", "player", "conveyor", 2, 1, 1, 1),
    seedOutput(structure("f-extractor", "foundry", "extractor", 5, 0), "iron-ore"),
    structure("f-belt", "foundry", "conveyor", 7, 1, 1, 1)
  ];
  const state = rebaseLogisticsAudit(flatState(placements));
  const intentionResult = createTransferIntentions(state);
  assert.deepEqual(intentionResult.intentions.map((intent) => intent.ownerId), ["FOUNDRY", "PLAYER"]);
  const applied = applyTransferIntentions(intentionResult.state, intentionResult.intentions).state;
  assert.equal(applied.placements.find((entry) => entry.id === "p-belt").machineState.item.id, "item-000001");
  assert.equal(applied.placements.find((entry) => entry.id === "f-belt").machineState.item.id, "foundry-item-000001");
  assert.deepEqual(applied.nextItemSequenceByOwner, { PLAYER: 2, FOUNDRY: 2, MERIDIAN: 1 });
  assert.equal(auditLogisticsConservation(applied).conserved, true);
  const audits = auditLogisticsConservationByOwner(applied);
  assert.equal(audits.PLAYER.conserved, true);
  assert.equal(audits.FOUNDRY.conserved, true);
});

test("targets and apply-time validation reject every cross-owner transfer", () => {
  const playerExtractor = seedOutput(
    structure("p-extractor", "player", "extractor", 0, 0),
    "iron-ore"
  );
  const foundryBelt = structure("f-belt", "foundry", "conveyor", 2, 1, 1, 1);
  const state = rebaseLogisticsAudit(flatState([playerExtractor, foundryBelt]));
  assert.deepEqual(createTransferIntentions(state).intentions, []);

  const playerBelt = structure("p-belt", "player", "conveyor", 1, 1, 1, 1);
  const adjacentState = flatState([playerBelt, foundryBelt]);
  assert.equal(describeConveyorTarget(adjacentState, playerBelt, "iron-ore").reason, "OWNER MISMATCH");

  assert.throws(() => applyTransferIntentions(state, [{
    id: "intent:p-extractor",
    ownerId: "PLAYER",
    sourceId: "p-extractor",
    sourceType: "MACHINE",
    sourceInventoryId: "output",
    resourceId: "iron-ore",
    previousTile: { x: 1, y: 1 },
    destinationId: "f-belt",
    destinationType: "CONVEYOR",
    destinationKey: "conveyor:f-belt"
  }]), /cannot cross owners/i);
});
