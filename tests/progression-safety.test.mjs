import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  PLACEMENT_FAILURES,
  advanceSimulationTicks,
  confirmPlacement,
  createPlacementWorldState
} from "../src/simulation/building-placement.js";
import { acceptTradeWorldContract } from "../src/simulation/trade-world.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, catalog, economy, production, logistics, foundry, trade, research, warnings, finale] =
  await Promise.all([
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

function createWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production, logistics, foundry, {
    tradeData: trade,
    researchData: research,
    warningsData: warnings,
    finaleData: finale
  });
}

function advanceTo(world, tick) {
  return advanceSimulationTicks(world, tick - world.clock.tick);
}

function place(world, itemId, anchor, options = {}) {
  const result = confirmPlacement(world, itemId, anchor, options);
  assert.equal(result.ok, true, `${itemId} failed at ${anchor.x},${anchor.y}: ${result.validation.reason}`);
  return result.state;
}

test("the one-line prototype rejects duplicate expensive machines without spending or advancing IDs", () => {
  for (const buildingType of ["smelter", "storage"]) {
    const initial = createWorld();
    const first = confirmPlacement(initial, buildingType, { x: 18, y: 11 });
    assert.equal(first.ok, true);
    const before = structuredClone(first.state);
    const duplicate = confirmPlacement(first.state, buildingType, { x: 27, y: 14 });
    assert.equal(duplicate.ok, false);
    assert.equal(duplicate.validation.reason, PLACEMENT_FAILURES.SINGLE_LINE_BUILDING_EXISTS);
    assert.equal(duplicate.state, first.state);
    assert.deepEqual(duplicate.state, before);
  }
});

test("a pre-warning late trade still preserves every exact canonical warning and finale tick", () => {
  let world = createWorld();
  world = place(world, "generator", { x: 18, y: 11 });
  world = place(world, "extractor", { x: 15, y: 13 });
  world = place(world, "smelter", { x: 18, y: 13 });
  world = place(world, "conveyor", { x: 17, y: 14 }, { direction: "EAST" });
  world = place(world, "storage", { x: 21, y: 13 });
  world = place(world, "conveyor", { x: 20, y: 14 }, { direction: "EAST" });
  world = advanceTo(world, 2400);
  const accepted = acceptTradeWorldContract(world);
  assert.equal(accepted.ok, true);
  world = advanceTo(accepted.world, 4087);
  world = place(world, "conveyor", { x: 23, y: 14 }, { direction: "EAST" });
  world = place(world, "trade-station", { x: 24, y: 13 });
  world = advanceTo(world, 4730);

  assert.equal(world.trade.completedTick, 4161);
  assert.equal(world.research.detectedTick, 4181);
  assert.deepEqual(world.warnings.eventLog.map((event) => event.tick), [4200, 4350, 4500, 4650]);
  assert.deepEqual(world.finale.eventLog.map((event) => event.tick), [4660, 4680, 4700, 4715, 4720, 4724, 4730]);
  assert.equal(world.finale.terminal, true);
});

