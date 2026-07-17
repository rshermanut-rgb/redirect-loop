import assert from "node:assert/strict";
import test from "node:test";

import {
  INVENTORY_FAILURES,
  createInventory,
  insertInventory,
  inventoryAvailableSpace,
  inventoryQuantity,
  inventoryTotal,
  removeInventory,
  serializeInventory
} from "../src/simulation/inventory.js";

test("bounded inventory inserts to capacity and rejects overflow without partial mutation", () => {
  const empty = createInventory({ capacity: 8, allowedResourceIds: ["iron-ore"] });
  const filled = insertInventory(empty, "iron-ore", 8);
  assert.equal(filled.ok, true);
  assert.equal(inventoryQuantity(filled.inventory, "iron-ore"), 8);
  assert.equal(inventoryTotal(filled.inventory), 8);
  assert.equal(inventoryAvailableSpace(filled.inventory), 0);
  assert.equal(inventoryQuantity(empty, "iron-ore"), 0);

  const overflow = insertInventory(filled.inventory, "iron-ore", 1);
  assert.equal(overflow.ok, false);
  assert.equal(overflow.reason, INVENTORY_FAILURES.CAPACITY_EXCEEDED);
  assert.equal(overflow.inventory, filled.inventory);
  assert.equal(inventoryQuantity(overflow.inventory, "iron-ore"), 8);
});

test("inventory removal is atomic and wrong resources are rejected", () => {
  const seeded = createInventory({
    capacity: 8,
    allowedResourceIds: ["iron-ore"],
    entries: [{ resourceId: "iron-ore", quantity: 4 }]
  });
  const removed = removeInventory(seeded, "iron-ore", 2);
  assert.equal(removed.ok, true);
  assert.equal(inventoryQuantity(removed.inventory, "iron-ore"), 2);
  assert.equal(inventoryQuantity(seeded, "iron-ore"), 4);

  const tooMuch = removeInventory(removed.inventory, "iron-ore", 3);
  assert.equal(tooMuch.ok, false);
  assert.equal(tooMuch.reason, INVENTORY_FAILURES.INSUFFICIENT_QUANTITY);
  assert.equal(tooMuch.inventory, removed.inventory);
  const wrong = insertInventory(seeded, "metal-plates", 1);
  assert.equal(wrong.ok, false);
  assert.equal(wrong.reason, INVENTORY_FAILURES.RESOURCE_NOT_ALLOWED);
  assert.equal(wrong.inventory, seeded);
});

test("multi-resource inventory uses one total capacity and stable serialization", () => {
  let storage = createInventory({
    capacity: 6,
    allowedResourceIds: ["biomass", "iron-ore", "metal-plates", "circuits"]
  });
  storage = insertInventory(storage, "iron-ore", 2).inventory;
  storage = insertInventory(storage, "metal-plates", 4).inventory;
  assert.equal(inventoryTotal(storage), 6);
  assert.equal(insertInventory(storage, "circuits", 1).reason, INVENTORY_FAILURES.CAPACITY_EXCEEDED);
  assert.equal(
    serializeInventory(storage),
    '{"ownerId":"PLAYER","capacity":6,"allowedResourceIds":["biomass","iron-ore","metal-plates","circuits"],"entries":[{"resourceId":"biomass","quantity":0},{"resourceId":"iron-ore","quantity":2},{"resourceId":"metal-plates","quantity":4},{"resourceId":"circuits","quantity":0}]}'
  );
  assert.equal(serializeInventory(storage), serializeInventory(JSON.parse(serializeInventory(storage))));
});

test("inventory validates capacity, quantities, and duplicate resource declarations", () => {
  assert.throws(() => createInventory({ capacity: 0 }), /positive integer/i);
  assert.throws(() => createInventory({ capacity: 8, allowedResourceIds: ["ore", "ore"] }), /unique/i);
  assert.throws(() => createInventory({
    capacity: 1,
    entries: [{ resourceId: "ore", quantity: 2 }]
  }), /exceed/i);
  const empty = createInventory({ capacity: 8, allowedResourceIds: ["ore"] });
  assert.equal(insertInventory(empty, "ore", 0).reason, INVENTORY_FAILURES.INVALID_QUANTITY);
  assert.equal(removeInventory(empty, "ore", 0).reason, INVENTORY_FAILURES.INVALID_QUANTITY);
});
