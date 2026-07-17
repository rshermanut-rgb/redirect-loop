import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  createResourceLedger,
  deductResources,
  evaluateAffordability,
  getResourceQuantity,
  grantResources,
  resetResourceLedger
} from "../src/simulation/resource-ledger.js";

const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const building = (id) => economy.buildingTypes.find((entry) => entry.id === id);
const clone = (value) => JSON.parse(JSON.stringify(value));

test("resource ledger exposes deterministic quantity lookup and ordered affordability", () => {
  const ledger = createResourceLedger(economy.resources);
  assert.equal(getResourceQuantity(ledger, "biomass"), 8);
  assert.equal(getResourceQuantity(ledger, "iron-ore"), 0);
  assert.equal(getResourceQuantity(ledger, "metal-plates"), 48);
  assert.equal(getResourceQuantity(ledger, "circuits"), 3);
  assert.equal(getResourceQuantity(ledger, "unknown"), null);

  const affordability = evaluateAffordability(ledger, building("generator").cost);
  assert.equal(affordability.affordable, true);
  assert.deepEqual(affordability.requirements, [
    { resourceId: "metal-plates", required: 8, available: 48, missing: 0 },
    { resourceId: "biomass", required: 6, available: 8, missing: 0 },
    { resourceId: "circuits", required: 2, available: 3, missing: 0 }
  ]);
});

test("deduction is atomic, immutable, ordered, and records deterministic transactions", () => {
  const initial = createResourceLedger(economy.resources);
  const initialBefore = clone(initial);
  const generator = deductResources(initial, building("generator").cost, {
    type: "construction",
    referenceId: "placement-001",
    buildingType: "generator"
  });
  assert.equal(generator.ok, true);
  assert.deepEqual(initial, initialBefore, "deduction mutated its input ledger");
  assert.deepEqual(generator.ledger.resources, [
    { id: "biomass", quantity: 2 },
    { id: "iron-ore", quantity: 0 },
    { id: "metal-plates", quantity: 40 },
    { id: "circuits", quantity: 1 }
  ]);
  assert.deepEqual(generator.transaction, {
    id: "transaction-001",
    type: "construction",
    referenceId: "placement-001",
    buildingType: "generator",
    deductions: [
      { resourceId: "metal-plates", quantity: 8 },
      { resourceId: "biomass", quantity: 6 },
      { resourceId: "circuits", quantity: 2 }
    ]
  });

  const unaffordable = deductResources(generator.ledger, building("generator").cost);
  assert.equal(unaffordable.ok, false);
  assert.equal(unaffordable.ledger, generator.ledger);
  assert.equal(unaffordable.transaction, null);
  assert.deepEqual(unaffordable.affordability.requirements.map((entry) => entry.missing), [0, 4, 1]);
  assert.equal(generator.ledger.transactions.length, 1);
  assert.equal(generator.ledger.nextTransactionSequence, 2);

  const storage = deductResources(generator.ledger, building("storage").cost, {
    type: "construction",
    referenceId: "placement-002",
    buildingType: "storage"
  });
  assert.equal(storage.transaction.id, "transaction-002");
  assert.deepEqual(storage.ledger.transactions.map((entry) => entry.id), ["transaction-001", "transaction-002"]);
});

test("ledger reset restores authored quantities and transaction IDs", () => {
  const initial = createResourceLedger(economy.resources);
  const spent = deductResources(initial, building("generator").cost).ledger;
  const reset = resetResourceLedger(spent);
  assert.deepEqual(reset.resources, initial.resources);
  assert.deepEqual(reset.initialResources, initial.initialResources);
  assert.deepEqual(reset.transactions, []);
  assert.equal(reset.nextTransactionSequence, 1);
  assert.deepEqual(spent.transactions.map((entry) => entry.id), ["transaction-001"]);
});

test("resource grants are atomic, immutable, ordered, and share deterministic transaction IDs", () => {
  const initial = createResourceLedger(economy.resources);
  const initialBefore = clone(initial);
  const reward = grantResources(initial, [{ resourceId: "circuits", quantity: 2 }], {
    type: "trade-reward",
    referenceId: "foundry-plates-01"
  });

  assert.equal(reward.ok, true);
  assert.deepEqual(initial, initialBefore, "grant mutated its input ledger");
  assert.equal(getResourceQuantity(reward.ledger, "circuits"), 5);
  assert.deepEqual(reward.transaction, {
    id: "transaction-001",
    type: "trade-reward",
    referenceId: "foundry-plates-01",
    buildingType: null,
    grants: [{ resourceId: "circuits", quantity: 2 }]
  });

  const spent = deductResources(initial, building("storage").cost).ledger;
  const afterConstruction = grantResources(spent, [{ resourceId: "circuits", quantity: 2 }]);
  assert.equal(afterConstruction.transaction.id, "transaction-002");
  assert.deepEqual(afterConstruction.ledger.transactions.map((entry) => entry.id), [
    "transaction-001", "transaction-002"
  ]);
});

test("resource grants reject malformed input before changing the ledger", () => {
  const ledger = createResourceLedger(economy.resources);
  assert.throws(() => grantResources(ledger, []), /non-empty/i);
  assert.throws(() => grantResources(ledger, [{ resourceId: "unknown", quantity: 1 }]), /unknown resource/i);
  assert.throws(() => grantResources(ledger, [
    { resourceId: "circuits", quantity: 1 },
    { resourceId: "circuits", quantity: 1 }
  ]), /duplicate resource/i);
  assert.throws(() => grantResources(ledger, [{ resourceId: "circuits", quantity: 0 }]), /positive safe integer/i);
  assert.deepEqual(ledger, createResourceLedger(economy.resources));
});

test("ledger rejects malformed resources and costs at the boundary", () => {
  assert.throws(() => createResourceLedger([{ id: "ore", startingQuantity: -1 }]), /non-negative integer/i);
  assert.throws(() => createResourceLedger([
    { id: "ore", startingQuantity: 1 },
    { id: "ore", startingQuantity: 2 }
  ]), /unique/i);
  const ledger = createResourceLedger(economy.resources);
  assert.throws(() => evaluateAffordability(ledger, [{ resourceId: "unknown", quantity: 1 }]), /unknown resource/i);
  assert.throws(() => evaluateAffordability(ledger, [
    { resourceId: "biomass", quantity: 1 },
    { resourceId: "biomass", quantity: 1 }
  ]), /duplicate resource/i);
  assert.throws(() => evaluateAffordability(ledger, [{ resourceId: "biomass", quantity: 0 }]), /positive integer/i);
});
