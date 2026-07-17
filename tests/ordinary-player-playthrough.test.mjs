import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements
} from "../src/simulation/building-placement.js";
import { FINALE_STAGE_IDS } from "../src/simulation/finale.js";
import { auditLogisticsConservationByOwner } from "../src/simulation/logistics.js";
import { inventoryQuantity } from "../src/simulation/inventory.js";
import { TRADE_STATUSES } from "../src/simulation/trade.js";
import { acceptTradeWorldContract, activeTradeStation } from "../src/simulation/trade-world.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [
  scene,
  catalog,
  economy,
  production,
  logistics,
  foundry,
  trade,
  research,
  warnings,
  finale
] = await Promise.all([
  "data/demo-scene.json",
  "data/placement.json",
  "data/economy.json",
  "data/production.json",
  "data/logistics.json",
  "data/foundry.json",
  "data/trade.json",
  "data/research.json",
  "data/warnings.json",
  "data/finale.json"
].map(readJson));

function createOrdinaryWorld() {
  return createPlacementWorldState(
    scene,
    catalog.items,
    economy,
    production,
    logistics,
    foundry,
    { tradeData: trade, researchData: research, warningsData: warnings, finaleData: finale }
  );
}

function constructionBalances(world) {
  return Object.fromEntries(world.resources.map((resource) => [resource.id, resource.quantity]));
}

function advanceTo(world, tick) {
  assert.ok(tick >= world.clock.tick, "ordinary audit cannot rewind simulation time");
  return advanceSimulationTicks(world, tick - world.clock.tick);
}

function place(world, itemId, anchor, options = {}) {
  const result = confirmPlacement(world, itemId, anchor, options);
  assert.equal(result.ok, true, `${itemId} placement failed at ${anchor.x},${anchor.y}: ${result.validation.reason}`);
  return result.state;
}

function stationCargo(world) {
  return inventoryQuantity(activeTradeStation(world).machineState.inventories.cargo, "metal-plates");
}

test("ordinary player commands complete the canonical factory, trade, warning, finale, and clean restart", () => {
  const fresh = createOrdinaryWorld();
  let world = fresh;

  assert.equal(world.clock.tick, 0);
  assert.equal(world.placements.length, 0);
  assert.deepEqual(constructionBalances(world), {
    biomass: 8,
    "iron-ore": 0,
    "metal-plates": 48,
    circuits: 3
  });

  world = advanceTo(world, 600);
  world = place(world, "generator", { x: 18, y: 11 });
  assert.deepEqual(constructionBalances(world), {
    biomass: 2,
    "iron-ore": 0,
    "metal-plates": 40,
    circuits: 1
  });

  world = advanceTo(world, 1200);
  world = place(world, "extractor", { x: 15, y: 13 });
  assert.equal(world.power.allocatedDemand, 2);
  assert.deepEqual(constructionBalances(world), {
    biomass: 2,
    "iron-ore": 0,
    "metal-plates": 32,
    circuits: 0
  });

  world = advanceTo(world, 1800);
  world = place(world, "smelter", { x: 18, y: 13 });
  world = place(world, "conveyor", { x: 17, y: 14 }, { direction: "EAST" });
  world = place(world, "storage", { x: 21, y: 13 });
  world = place(world, "conveyor", { x: 20, y: 14 }, { direction: "EAST" });
  assert.equal(world.power.allocatedDemand, 4);
  assert.deepEqual(constructionBalances(world), {
    biomass: 2,
    "iron-ore": 0,
    "metal-plates": 16,
    circuits: 0
  });

  world = advanceTo(world, 2400);
  const playerStorage = world.placements.find((entry) => entry.buildingType === "storage");
  assert.equal(
    inventoryQuantity(playerStorage.machineState.inventories.contents, "metal-plates"),
    17,
    "the unseeded player line should have ample physical Plates when the Foundry opens"
  );
  assert.equal(world.trade.status, TRADE_STATUSES.OFFER_AVAILABLE);
  assert.equal(world.trade.offeredTick, 2400);
  assert.equal(world.foundry.eventLog.at(-1).type, "FOUNDRY_TRADE_READY");

  const acceptance = acceptTradeWorldContract(world);
  assert.equal(acceptance.ok, true);
  world = acceptance.world;
  assert.equal(world.trade.acceptedTick, 2400);

  world = advanceTo(world, 3000);
  world = place(world, "conveyor", { x: 23, y: 14 }, { direction: "EAST" });
  world = place(world, "trade-station", { x: 24, y: 13 });
  assert.deepEqual(constructionBalances(world), {
    biomass: 2,
    "iron-ore": 0,
    "metal-plates": 11,
    circuits: 0
  });

  world = advanceTo(world, 3011);
  assert.equal(stationCargo(world), 1);
  world = advanceTo(world, 3022);
  assert.equal(stationCargo(world), 2);
  world = advanceTo(world, 3033);
  assert.equal(stationCargo(world), 3);
  world = advanceTo(world, 3044);
  assert.equal(world.trade.status, TRADE_STATUSES.IN_TRANSIT);
  assert.equal(world.trade.dispatchedTick, 3044);
  assert.equal(world.trade.completedDispatch.quantity, 4);
  assert.equal(stationCargo(world), 0);

  world = advanceTo(world, 3074);
  assert.equal(world.trade.status, TRADE_STATUSES.COMPLETED);
  assert.equal(world.trade.completedTick, 3074);
  assert.equal(world.trade.standingByFaction.FOUNDRY, 1);
  assert.equal(constructionBalances(world).circuits, 2);

  world = advanceTo(world, 3600);
  assert.equal(world.research.status, "UNUSUAL_READING");
  assert.equal(world.research.detectedTick, 3600);
  for (const [tick, status] of [
    [4200, "SENSOR_PULSE"],
    [4350, "SKY_SHIFT"],
    [4500, "SHADOW_PASS"],
    [4650, "SIGNAL_BREAKUP"]
  ]) {
    world = advanceTo(world, tick);
    assert.equal(world.warnings.status, status);
  }

  for (const [tick, status] of [
    [4660, FINALE_STAGE_IDS.ASTEROID_VISIBLE],
    [4680, FINALE_STAGE_IDS.INCOMING_CONFIRMED],
    [4700, FINALE_STAGE_IDS.SYSTEM_FAILURE],
    [4715, FINALE_STAGE_IDS.NEAR_IMPACT],
    [4720, FINALE_STAGE_IDS.IMPACT],
    [4724, FINALE_STAGE_IDS.DESTROYED],
    [4730, FINALE_STAGE_IDS.ENDING]
  ]) {
    world = advanceTo(world, tick);
    assert.equal(world.finale.status, status);
  }

  assert.equal(world.finale.terminal, true);
  assert.equal(world.finale.gameplayStoppedTick, 4720);
  for (const audit of Object.values(auditLogisticsConservationByOwner(world))) {
    assert.equal(audit.conserved, true);
  }

  assert.deepEqual(resetSessionPlacements(world), fresh);
});
