import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { POWER_STATES, calculatePowerState } from "../src/simulation/power-allocation.js";

const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

test("power allocation is stable, excludes rivals, and never allocates partial demand", () => {
  const structures = [
    { id: "placement-001", owner: "player", buildingType: "extractor" },
    { id: "authored-004", owner: "player", buildingType: "smelter" },
    { id: "rival-001", owner: "foundry", buildingType: "generator" },
    { id: "authored-002", owner: "player", buildingType: "generator" },
    { id: "authored-003", owner: "player", buildingType: "extractor" },
    { id: "authored-001", owner: "player", buildingType: "headquarters" }
  ];
  const before = clone(structures);
  const power = calculatePowerState(structures, economy.buildingTypes);
  assert.deepEqual(structures, before, "power allocation mutated its structure input");
  assert.deepEqual(
    power.assignments.map((entry) => entry.structureId),
    ["authored-001", "authored-002", "authored-003", "authored-004", "placement-001"]
  );
  assert.equal(power.totalSupply, 4, "rival generator must not join the player pool");
  assert.equal(power.totalDemand, 6);
  assert.equal(power.allocatedDemand, 4);
  assert.equal(power.remainingSupply, 0);
  assert.deepEqual(power.assignments.map((entry) => entry.status), [
    POWER_STATES.NOT_REQUIRED,
    POWER_STATES.NOT_REQUIRED,
    POWER_STATES.POWERED,
    POWER_STATES.POWERED,
    POWER_STATES.UNPOWERED
  ]);
  assert.deepEqual(power.assignments.map((entry) => entry.allocatedDemand), [0, 0, 2, 2, 0]);
});

test("an oversized consumer remains fully unpowered instead of taking a partial allocation", () => {
  const definitions = clone(economy.buildingTypes);
  definitions.find((entry) => entry.id === "extractor").power.demand = 5;
  const power = calculatePowerState([
    { id: "generator", owner: "player", buildingType: "generator" },
    { id: "extractor", owner: "player", buildingType: "extractor" }
  ], definitions);
  assert.equal(power.totalSupply, 4);
  assert.equal(power.totalDemand, 5);
  assert.equal(power.allocatedDemand, 0);
  assert.equal(power.remainingSupply, 4);
  assert.equal(power.assignments.find((entry) => entry.structureId === "extractor").status, POWER_STATES.UNPOWERED);
  assert.equal(power.assignments.find((entry) => entry.structureId === "extractor").allocatedDemand, 0);
});
