import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  BUILDABLE_ITEM_IDS,
  PLACEMENT_FAILURES,
  confirmPlacement,
  createPlacementWorldState as createPlacementWorldStateFromData,
  findStructureAtTile,
  resetSessionPlacements,
  validatePlacement
} from "../src/simulation/building-placement.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const reviewCatalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createPlacementWorldState(authoredScene, catalogItems) {
  return createPlacementWorldStateFromData(authoredScene, catalogItems, economy, production);
}

function createWorld() {
  return createPlacementWorldState(scene, reviewCatalog.items);
}

test("placement world accepts exactly the six approved catalog items", () => {
  const world = createWorld();
  assert.deepEqual(BUILDABLE_ITEM_IDS, [
    "generator", "extractor", "smelter", "storage", "conveyor", "trade-station"
  ]);
  assert.deepEqual(world.catalog.map((item) => item.id), BUILDABLE_ITEM_IDS);
  assert.deepEqual(world.catalog.map((item) => item.footprint), [
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 1, height: 1 },
    { width: 2, height: 2 }
  ]);
  assert.throws(() => createPlacementWorldState(scene, reviewCatalog.items.slice(0, 5)), /exactly six/i);
  assert.throws(() => createPlacementWorldState(scene, [...reviewCatalog.items, { id: "marketplace" }]), /exactly six/i);
  assert.throws(() => createPlacementWorldState(scene, reviewCatalog.items.map((item, index) =>
    index === 4 ? { ...item, id: "headquarters" } : item
  )), /unapproved/i);
});

test("catalog footprints are authoritative positive integer data", () => {
  const authoredCatalog = clone(reviewCatalog.items);
  authoredCatalog[0].footprint = { width: 3, height: 1 };
  assert.deepEqual(
    createPlacementWorldState(scene, authoredCatalog).catalog[0].footprint,
    { width: 3, height: 1 }
  );

  for (const footprint of [
    { width: 0, height: 2 },
    { width: -1, height: 2 },
    { width: 1.5, height: 2 },
    { width: 2, height: "2" },
    { width: 2 }
  ]) {
    const malformedCatalog = clone(reviewCatalog.items);
    malformedCatalog[0].footprint = footprint;
    assert.throws(
      () => createPlacementWorldState(scene, malformedCatalog),
      /positive integer dimensions/i
    );
  }
});

test("world state and authored IDs are deterministic without mutating source data", () => {
  const sceneBefore = clone(scene);
  const catalogBefore = clone(reviewCatalog.items);
  const first = createWorld();
  const second = createWorld();
  assert.deepEqual(first, second);
  assert.deepEqual(first.authoredStructures.slice(0, scene.buildings.length).map((entry) => entry.id), [
    "authored-001",
    "authored-002",
    "authored-003",
    "authored-004"
  ]);
  assert.deepEqual(first.deposits.map((deposit) => deposit.id), [
    "deposit-001",
    "deposit-002",
    "deposit-003",
    "deposit-004",
    "deposit-005"
  ]);
  assert.deepEqual(first.deposits.map((deposit) => deposit.availability), [
    "player-claimable",
    "unavailable",
    "unavailable",
    "unavailable",
    "unavailable"
  ]);
  assert.deepEqual(
    first.deposits.filter((deposit) => deposit.availability === "player-claimable").map(({ x, y }) => ({ x, y })),
    [{ x: 16, y: 14 }]
  );
  assert.equal(first.nextPlacementSequence, 1);
  assert.deepEqual(scene, sceneBefore);
  assert.deepEqual(reviewCatalog.items, catalogBefore);
});

test("authoritative validation covers terrain, bounds, roads, and scenery", () => {
  const world = createWorld();
  assert.deepEqual(world.sceneryCollision, { trees: true, details: true });
  assert.ok(world.scenery.every((entry) => entry.blocksPlacement));
  assert.equal(validatePlacement(world, "generator", { x: 18, y: 11 }).valid, true);
  assert.equal(validatePlacement(world, "generator", { x: 7, y: 7 }).reason, PLACEMENT_FAILURES.WATER);
  assert.equal(validatePlacement(world, "generator", { x: 39, y: 23 }).reason, PLACEMENT_FAILURES.OUT_OF_BOUNDS);
  assert.equal(validatePlacement(world, "generator", { x: -1, y: 2 }).reason, PLACEMENT_FAILURES.OUT_OF_BOUNDS);
  assert.equal(validatePlacement(world, "generator", { x: 10.5, y: 10 }).reason, PLACEMENT_FAILURES.INVALID_ANCHOR);
  assert.equal(validatePlacement(world, "generator", { x: 10, y: 10 }).reason, PLACEMENT_FAILURES.ROAD);
  assert.equal(validatePlacement(world, "generator", { x: 12, y: 8 }).reason, PLACEMENT_FAILURES.SCENERY);
  assert.equal(validatePlacement(world, "trade-station", { x: 18, y: 11 }).valid, true);
  assert.equal(validatePlacement(world, "marketplace", { x: 18, y: 11 }).reason, PLACEMENT_FAILURES.UNKNOWN_ITEM);
});

test("authored scenery policy controls tree and detail collision", () => {
  const nonBlockingScene = clone(scene);
  nonBlockingScene.sceneryCollision = { trees: false, details: false };
  const nonBlockingWorld = createPlacementWorldState(nonBlockingScene, reviewCatalog.items);
  assert.ok(nonBlockingWorld.scenery.every((entry) => !entry.blocksPlacement));
  assert.equal(validatePlacement(nonBlockingWorld, "conveyor", { x: 12, y: 8 }).valid, true);
  assert.equal(validatePlacement(nonBlockingWorld, "conveyor", { x: 11, y: 16 }).valid, true);

  const missingPolicyScene = clone(scene);
  delete missingPolicyScene.sceneryCollision;
  assert.throws(
    () => createPlacementWorldState(missingPolicyScene, reviewCatalog.items),
    /explicit boolean scenery collision policy/i
  );
});

test("validation distinguishes authored, faction, and placed occupancy", () => {
  const world = createWorld();
  assert.deepEqual(world.authoredStructures.slice(0, scene.buildings.length).map((building) => building.owner), [
    "player",
    "meridian",
    "foundry",
    "foundry"
  ]);
  assert.equal(validatePlacement(world, "generator", { x: 10, y: 11 }).reason, PLACEMENT_FAILURES.AUTHORED_STRUCTURE);
  assert.equal(validatePlacement(world, "conveyor", { x: 22, y: 8 }).reason, PLACEMENT_FAILURES.FACTION_STRUCTURE);
  assert.equal(validatePlacement(world, "generator", { x: 27, y: 7 }).reason, PLACEMENT_FAILURES.FACTION_STRUCTURE);
  assert.equal(validatePlacement(world, "conveyor", { x: 20, y: 14 }).valid, true);

  const confirmed = confirmPlacement(world, "generator", { x: 18, y: 11 });
  assert.equal(confirmed.ok, true);
  assert.equal(validatePlacement(confirmed.state, "storage", { x: 18, y: 11 }).reason, PLACEMENT_FAILURES.PLACED_STRUCTURE);

  const missingOwnerScene = clone(scene);
  delete missingOwnerScene.buildings[0].owner;
  assert.throws(
    () => createPlacementWorldState(missingOwnerScene, reviewCatalog.items),
    /explicit owner/i
  );
});

test("extractor accepts a deposit anywhere in its two-by-two footprint and marks it used", () => {
  const world = createWorld();
  const validation = validatePlacement(world, "extractor", { x: 15, y: 14 });
  assert.equal(validation.valid, true);
  assert.equal(validation.deposit.id, "deposit-001");
  assert.deepEqual(validation.tiles, [
    { x: 15, y: 14 },
    { x: 16, y: 14 },
    { x: 15, y: 15 },
    { x: 16, y: 15 }
  ]);

  const confirmed = confirmPlacement(world, "extractor", { x: 15, y: 14 });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.placement.id, "placement-001");
  assert.equal(confirmed.placement.buildingType, "extractor");
  assert.equal(confirmed.placement.owner, "player");
  assert.deepEqual(confirmed.placement.requiredDeposit, { id: "deposit-001", x: 16, y: 14 });
  assert.deepEqual(confirmed.placement.occupiedTiles, validation.tiles);
  assert.equal(confirmed.placement.state, "static");
  assert.equal(confirmed.state.deposits.find((deposit) => deposit.id === "deposit-001").usedBy, "placement-001");
  assert.equal(world.deposits.find((deposit) => deposit.id === "deposit-001").usedBy, null);
});

test("extractor reports missing and already-used deposits deterministically", () => {
  const world = createWorld();
  assert.equal(validatePlacement(world, "extractor", { x: 19, y: 11 }).reason, PLACEMENT_FAILURES.DEPOSIT_REQUIRED);
  assert.equal(validatePlacement(world, "extractor", { x: 17, y: 1 }).reason, PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE);
  const usedDepositWorld = {
    ...world,
    deposits: world.deposits.map((deposit) =>
      deposit.id === "deposit-001" ? { ...deposit, usedBy: "placement-099" } : deposit
    )
  };
  assert.equal(validatePlacement(usedDepositWorld, "extractor", { x: 15, y: 14 }).reason, PLACEMENT_FAILURES.DEPOSIT_USED);
});

test("deposit availability is authored exactly once and reserves every ore tile", () => {
  const world = createWorld();
  assert.equal(validatePlacement(world, "conveyor", { x: 16, y: 14 }).reason, PLACEMENT_FAILURES.DEPOSIT_RESERVED);
  assert.equal(validatePlacement(world, "generator", { x: 15, y: 14 }).reason, PLACEMENT_FAILURES.DEPOSIT_RESERVED);
  assert.equal(validatePlacement(world, "conveyor", { x: 18, y: 2 }).reason, PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE);

  const noClaimScene = clone(scene);
  noClaimScene.ironDeposits[0].availability = "unavailable";
  assert.throws(
    () => createPlacementWorldState(noClaimScene, reviewCatalog.items),
    /exactly one player-claimable/i
  );

  const twoClaimScene = clone(scene);
  twoClaimScene.ironDeposits[1].availability = "player-claimable";
  assert.throws(
    () => createPlacementWorldState(twoClaimScene, reviewCatalog.items),
    /exactly one player-claimable/i
  );

  const missingAvailabilityScene = clone(scene);
  delete missingAvailabilityScene.ironDeposits[1].availability;
  assert.throws(
    () => createPlacementWorldState(missingAvailabilityScene, reviewCatalog.items),
    /explicit availability/i
  );
});

test("confirmation is atomic, rejects repeats, and allocates deterministic IDs", () => {
  const original = createWorld();
  const originalBefore = clone(original);
  const invalidValidation = validatePlacement(original, "generator", { x: 7, y: 7 });
  const invalid = confirmPlacement(original, "generator", { x: 7, y: 7 });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.state, original);
  assert.deepEqual(invalid.validation, invalidValidation);
  assert.deepEqual(original, originalBefore);

  const first = confirmPlacement(original, "generator", { x: 18, y: 11 });
  assert.equal(first.ok, true);
  assert.equal(first.placement.id, "placement-001");
  assert.equal(first.state.placements.length, 1);
  assert.equal(first.state.nextPlacementSequence, 2);
  assert.deepEqual(original, originalBefore, "successful confirmation mutated its input world");

  const repeated = confirmPlacement(first.state, "generator", { x: 18, y: 11 });
  assert.equal(repeated.ok, false);
  assert.equal(repeated.validation.reason, PLACEMENT_FAILURES.PLACED_STRUCTURE);
  assert.equal(repeated.state, first.state);
  assert.equal(repeated.state.placements.length, 1);
  assert.equal(repeated.state.nextPlacementSequence, 2);

  const second = confirmPlacement(first.state, "storage", { x: 27, y: 14 });
  assert.equal(second.ok, true);
  assert.equal(second.placement.id, "placement-002");
  assert.deepEqual(second.state.placements.map((placement) => placement.id), ["placement-001", "placement-002"]);
});

test("session reset removes only placements and restores their deposit-use marks", () => {
  const original = createWorld();
  const generator = confirmPlacement(original, "generator", { x: 18, y: 11 });
  const extractor = confirmPlacement(generator.state, "extractor", { x: 15, y: 14 });
  assert.equal(extractor.state.placements.length, 2);
  assert.ok(extractor.state.deposits.some((deposit) => deposit.usedBy));

  const reset = resetSessionPlacements(extractor.state);
  assert.deepEqual(reset.placements, []);
  assert.equal(reset.nextPlacementSequence, 1);
  assert.ok(reset.deposits.every((deposit) => deposit.usedBy === null));
  assert.deepEqual(reset.map, original.map);
  assert.deepEqual(reset.catalog, original.catalog);
  assert.deepEqual(reset.roads, original.roads);
  assert.deepEqual(reset.scenery, original.scenery);
  assert.deepEqual(reset.authoredStructures, original.authoredStructures);

  const afterReset = confirmPlacement(reset, "generator", { x: 18, y: 11 });
  assert.equal(afterReset.placement.id, "placement-001");
});

test("selection lookup resolves a structure through every occupied footprint tile", () => {
  const world = createWorld();
  const confirmed = confirmPlacement(world, "generator", { x: 18, y: 11 });
  for (const tile of [
    { x: 18, y: 11 },
    { x: 19, y: 11 },
    { x: 18, y: 12 },
    { x: 19, y: 12 }
  ]) {
    assert.equal(findStructureAtTile(confirmed.state, tile)?.id, "placement-001");
  }
  assert.equal(findStructureAtTile(confirmed.state, { x: 10, y: 11 })?.id, "authored-001");
  assert.equal(findStructureAtTile(confirmed.state, { x: 12, y: 13 })?.id, "authored-001");
  assert.equal(findStructureAtTile(confirmed.state, { x: 27, y: 7 })?.owner, "foundry");
  assert.equal(findStructureAtTile(confirmed.state, { x: 20, y: 14 }), null);
  assert.equal(findStructureAtTile(confirmed.state, { x: 19, y: 16 }), null);
});

test("placement simulation has no browser, rendering, audio, wall-clock, contract, or catastrophe dependencies", async () => {
  const source = await readFile("src/simulation/building-placement.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|context|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /\b(contract|reward|standing|asteroid)\b/i);
});
