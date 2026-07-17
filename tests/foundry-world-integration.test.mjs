import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PLACEMENT_FAILURES,
  advanceSimulationFrame,
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  setSimulationPaused,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { createFoundryReviewWorld } from "../src/simulation/foundry-review.js";
import { auditLogisticsConservationByOwner } from "../src/simulation/logistics.js";
import { OWNER_IDS } from "../src/simulation/owners.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, placement, economy, production, logistics, foundry, foundryReview] = await Promise.all([
  "data/demo-scene.json",
  "data/placement-review.json",
  "data/economy.json",
  "data/production.json",
  "data/logistics.json",
  "data/foundry.json",
  "data/foundry-review.json"
].map(readJson));

function createWorld(timingMode = "ordinary") {
  return createPlacementWorldState(
    scene,
    placement.items,
    economy,
    production,
    logistics,
    foundry,
    { foundryTimingMode: timingMode }
  );
}

function foundryStructures(world) {
  return world.authoredStructures.filter((structure) => structure.ownerId === OWNER_IDS.FOUNDRY);
}

function foundryStorage(world) {
  return foundryStructures(world).find((structure) => structure.siteId === "foundry-storage");
}

function inventoryQuantity(inventory, resourceId) {
  return inventory.entries.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

test("ordinary world starts with separate Foundry core, stockpile, power, and empty expansion history", () => {
  const world = createWorld();
  assert.equal(world.foundry.phase, 0);
  assert.deepEqual(world.foundry.eventLog, []);
  assert.deepEqual(foundryStructures(world).map((entry) => [entry.buildingType, entry.role]), [
    ["headquarters", "CORE"],
    ["generator", "POWER"]
  ]);
  const stockpile = foundryStructures(world).find((entry) => entry.role === "CORE")
    .machineState.inventories.stockpile;
  assert.equal(stockpile.ownerId, OWNER_IDS.FOUNDRY);
  assert.equal(inventoryQuantity(stockpile, "iron-ore"), 2);
  assert.equal(inventoryQuantity(stockpile, "metal-plates"), 1);
  assert.equal(world.power.totalSupply, 0);
  assert.equal(world.powerByOwner.FOUNDRY.totalSupply, 4);
  assert.equal(world.foundry.conservation.conserved, true);
});

test("player placement reports exact Foundry territory and every authored site stays reserved", () => {
  const world = createWorld();
  for (const site of foundry.sites) {
    const validation = validatePlacement(world, site.buildingType === "conveyor" ? "conveyor" : "storage", site.anchor);
    assert.equal(validation.reason, PLACEMENT_FAILURES.FACTION_TERRITORY, site.id);
    assert.equal(validation.blocker.ownerId, OWNER_IDS.FOUNDRY);
    assert.equal(validation.blocker.message, "FACTION TERRITORY — FOUNDRY");
  }
  assert.equal(validatePlacement(world, "generator", { x: 18, y: 11 }).valid, true);
});

test("Foundry expansion creates only approved owned sites and runs the real Ore-to-Plate chain", () => {
  const startingWallet = createWorld().resources;
  let world = advanceSimulationTicks(createWorld(), 1120);
  assert.equal(world.foundry.phase, 2);
  assert.deepEqual(
    foundryStructures(world).filter((entry) => entry.source === "faction-expansion").map((entry) => entry.siteId).sort(),
    ["foundry-extractor", "foundry-ore-belt", "foundry-plate-belt", "foundry-smelter"].sort()
  );
  assert.ok(foundryStructures(world).filter((entry) => entry.source === "faction-expansion")
    .every((entry) => entry.ownerId === OWNER_IDS.FOUNDRY && entry.id.startsWith("foundry-structure-")));
  assert.ok(world.foundry.items.some((item) =>
    item.ownerId === OWNER_IDS.FOUNDRY && item.resourceId === "iron-ore"));
  assert.deepEqual(world.resources, startingWallet, "Foundry production changed the player wallet");

  world = advanceSimulationTicks(world, 1280);
  const storage = foundryStorage(world);
  assert.ok(inventoryQuantity(storage.machineState.inventories.contents, "metal-plates") >= 3);
  assert.equal(world.foundry.phase, 4);
  assert.equal(world.foundry.tradeReady, true);
  assert.equal(world.foundry.eventLog.filter((event) => event.type === "FOUNDRY_TRADE_READY").length, 1);
  const audits = auditLogisticsConservationByOwner(world);
  assert.equal(audits.PLAYER.conserved, true);
  assert.equal(audits.FOUNDRY.conserved, true);
});

test("pause freezes Foundry construction and equal tick counts remain deterministic", () => {
  const constructing = advanceSimulationTicks(createWorld("accelerated"), 12);
  const paused = setSimulationPaused(constructing, true);
  const frozen = advanceSimulationFrame(paused, 250).state;
  assert.equal(frozen.clock.tick, constructing.clock.tick);
  assert.deepEqual(frozen.foundry, paused.foundry);

  const first = advanceSimulationTicks(createWorld("accelerated"), 240);
  const second = advanceSimulationTicks(createWorld("accelerated"), 120);
  const completed = advanceSimulationTicks(second, 120);
  assert.deepEqual(completed.foundry.eventLog, first.foundry.eventLog);
  assert.deepEqual(completed.foundry.sites, first.foundry.sites);
  assert.deepEqual(completed.foundry.resourceTotals, first.foundry.resourceTotals);
});

test("development reset restores both economies and every deterministic Foundry sequence", () => {
  let world = createWorld("accelerated");
  world = confirmPlacement(world, "generator", { x: 18, y: 11 }).state;
  world = advanceSimulationTicks(world, 280);
  assert.ok(world.authoredStructures.some((entry) => entry.source === "faction-expansion"));
  const reset = resetSessionPlacements(world);
  assert.equal(reset.clock.tick, 0);
  assert.equal(reset.clock.paused, false);
  assert.equal(reset.clock.speed, 1);
  assert.equal(reset.placements.length, 0);
  assert.equal(reset.foundry.phase, 0);
  assert.deepEqual(reset.foundry.eventLog, []);
  assert.equal(reset.authoredStructures.some((entry) => entry.source === "faction-expansion"), false);
  assert.deepEqual(reset.nextItemSequenceByOwner, { PLAYER: 1, FOUNDRY: 1, MERIDIAN: 1 });
  assert.equal(reset.foundry.nextStructureSequence, 1);
  assert.equal(reset.foundry.nextEventSequence, 1);
  assert.deepEqual(reset.resources, createWorld("accelerated").resources);
});

test("all ten Foundry review cases are real deterministic world states", () => {
  const worlds = Object.fromEntries(foundryReview.scenarios.map((scenario) => [
    scenario.id,
    createFoundryReviewWorld(createWorld(), foundryReview, scenario.id)
  ]));
  assert.deepEqual(Object.keys(worlds), foundryReview.scenarios.map((entry) => entry.id));
  assert.equal(worlds["construction-site-active"].foundry.sites.some((site) =>
    site.status === "CONSTRUCTING"), true);
  assert.equal(worlds["ore-moving"].foundry.items.some((item) => item.resourceId === "iron-ore"), true);
  assert.ok(worlds["storage-receiving-plates"].foundry.summary.storedPlates >= 1);
  assert.equal(worlds["phase-4-trade-ready"].foundry.tradeReady, true);
  assert.equal(worlds["paused-mid-construction"].clock.paused, true);
  assert.equal(worlds["reset-phase-0"].clock.tick, 0);
  assert.deepEqual(worlds["reset-phase-0"].foundry.eventLog, []);
  assert.ok(Object.values(worlds).every((world) => world.foundry.conservation.conserved));
});
