import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createResourceLedger, getResourceQuantity } from "../src/simulation/resource-ledger.js";
import {
  TRADE_EVENT_TYPES,
  TRADE_FAILURES,
  TRADE_STATUSES,
  acceptTradeContract,
  advanceTradeContract,
  createTradeState,
  normalizeTradeData,
  requestTradeDispatch,
  resetTradeState,
  resolveTradeDispatch,
  synchronizeTradeOffer
} from "../src/simulation/trade.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [tradeData, economy] = await Promise.all([
  readJson("data/trade.json"),
  readJson("data/economy.json")
]);
const clone = (value) => JSON.parse(JSON.stringify(value));

function foundryReadyEvent(tick = 240) {
  return { id: "foundry-event-005", tick, factionId: "FOUNDRY", type: "FOUNDRY_TRADE_READY" };
}

function loadingState() {
  let state = createTradeState(tradeData);
  state = synchronizeTradeOffer(state, [foundryReadyEvent()]).state;
  return acceptTradeContract(state, { tick: 241 }).state;
}

function stationCargo(quantity, overrides = {}) {
  return {
    stationId: "building-007",
    ownerId: "PLAYER",
    resourceId: "metal-plates",
    quantity,
    ...overrides
  };
}

function successfulRemoval(intent, overrides = {}) {
  return {
    ok: true,
    intentId: intent.id,
    stationId: intent.stationId,
    ownerId: intent.ownerId,
    resourceId: intent.resourceId,
    removedQuantity: intent.quantity,
    ...overrides
  };
}

function dispatchedState(dispatchTick = 250) {
  const request = requestTradeDispatch(loadingState(), stationCargo(4));
  return resolveTradeDispatch(request.state, {
    tick: dispatchTick,
    removalResult: successfulRemoval(request.removalIntent)
  }).state;
}

test("trade data defines exactly the approved one-shot Foundry contract", () => {
  const normalized = normalizeTradeData(tradeData);
  assert.deepEqual(normalized.contracts, [{
    id: "foundry-plates-01",
    factionId: "FOUNDRY",
    unlockEventType: "FOUNDRY_TRADE_READY",
    stationOwnerId: "PLAYER",
    stationBuildingType: "trade-station",
    requiredCargo: { resourceId: "metal-plates", quantity: 4 },
    reward: { resourceId: "circuits", quantity: 2 },
    standingDelta: 1,
    packetDurationTicks: 30,
    completionLimit: 1
  }]);
  assert.throws(() => normalizeTradeData({ ...tradeData, contracts: [] }), /exactly one/i);
  const wrongPrice = clone(tradeData);
  wrongPrice.contracts[0].requiredCargo.quantity = 5;
  assert.throws(() => normalizeTradeData(wrongPrice), /exactly 4/i);
});

test("the offer remains locked without the authoritative Foundry signal and opens once with it", () => {
  const initial = createTradeState(tradeData);
  assert.equal(initial.status, TRADE_STATUSES.LOCKED);
  assert.equal(synchronizeTradeOffer(initial, []).state, initial);
  assert.equal(synchronizeTradeOffer(initial, [{
    tick: 240,
    factionId: "PLAYER",
    type: "FOUNDRY_TRADE_READY"
  }]).state, initial);

  const offered = synchronizeTradeOffer(initial, [foundryReadyEvent()]);
  assert.equal(offered.changed, true);
  assert.equal(offered.state.status, TRADE_STATUSES.OFFER_AVAILABLE);
  assert.equal(offered.state.offeredTick, 240);
  assert.deepEqual(offered.event, {
    id: "trade-event-001",
    tick: 240,
    contractId: "foundry-plates-01",
    factionId: "FOUNDRY",
    type: TRADE_EVENT_TYPES.OFFER_AVAILABLE,
    stationId: null,
    removalIntentId: null,
    transactionId: null
  });
  const repeated = synchronizeTradeOffer(offered.state, [foundryReadyEvent()]);
  assert.equal(repeated.changed, false);
  assert.equal(repeated.state, offered.state);
  assert.equal(repeated.state.eventLog.length, 1);
});

test("accept is an explicit idempotent command with stable failure reasons", () => {
  const locked = createTradeState(tradeData);
  assert.equal(acceptTradeContract(locked, { tick: 1 }).reason, TRADE_FAILURES.OFFER_LOCKED);
  assert.equal(acceptTradeContract(locked, { contractId: "other", tick: 1 }).reason,
    TRADE_FAILURES.UNKNOWN_CONTRACT);
  assert.equal(acceptTradeContract(locked, { tick: -1 }).reason, TRADE_FAILURES.INVALID_TICK);

  const offered = synchronizeTradeOffer(locked, [foundryReadyEvent()]).state;
  const accepted = acceptTradeContract(offered, { tick: 241 });
  assert.equal(accepted.ok, true);
  assert.equal(accepted.state.status, TRADE_STATUSES.LOADING);
  assert.equal(accepted.state.acceptedTick, 241);
  assert.equal(accepted.event.id, "trade-event-002");
  const repeated = acceptTradeContract(accepted.state, { tick: 242 });
  assert.equal(repeated.reason, TRADE_FAILURES.ALREADY_ACCEPTED);
  assert.equal(repeated.state, accepted.state);
});

test("loading waits safely for enough player-owned Metal Plates", () => {
  const state = loadingState();
  const insufficient = requestTradeDispatch(state, stationCargo(3));
  assert.equal(insufficient.ok, false);
  assert.equal(insufficient.reason, TRADE_FAILURES.INSUFFICIENT_CARGO);
  assert.equal(insufficient.availableQuantity, 3);
  assert.equal(insufficient.requiredQuantity, 4);
  assert.equal(insufficient.state, state);
  assert.equal(requestTradeDispatch(state, stationCargo(4, { ownerId: "FOUNDRY" })).reason,
    TRADE_FAILURES.WRONG_STATION_OWNER);
  assert.equal(requestTradeDispatch(state, stationCargo(4, { resourceId: "iron-ore" })).reason,
    TRADE_FAILURES.WRONG_CARGO_RESOURCE);
});

test("exact and excess cargo both emit one exact four-Plate removal intent", () => {
  for (const quantity of [4, 9]) {
    const state = loadingState();
    const requested = requestTradeDispatch(state, stationCargo(quantity));
    assert.equal(requested.ok, true);
    assert.deepEqual(requested.removalIntent, {
      id: "trade-dispatch-001",
      contractId: "foundry-plates-01",
      stationId: "building-007",
      ownerId: "PLAYER",
      resourceId: "metal-plates",
      quantity: 4
    });
    assert.equal(requested.state.status, TRADE_STATUSES.LOADING);
    const repeated = requestTradeDispatch(requested.state, stationCargo(quantity));
    assert.equal(repeated.changed, false);
    assert.equal(repeated.removalIntent, requested.state.pendingRemovalIntent);
    assert.equal(repeated.state.nextDispatchSequence, 2);
  }
});

test("dispatch requires a matching atomic removal result and retains a deterministic retry path", () => {
  const requested = requestTradeDispatch(loadingState(), stationCargo(4));
  const mismatch = resolveTradeDispatch(requested.state, {
    tick: 250,
    removalResult: successfulRemoval(requested.removalIntent, { removedQuantity: 3 })
  });
  assert.equal(mismatch.reason, TRADE_FAILURES.REMOVAL_RESULT_MISMATCH);
  assert.equal(mismatch.state, requested.state);

  const rejected = resolveTradeDispatch(requested.state, {
    tick: 250,
    removalResult: { ok: false, intentId: requested.removalIntent.id }
  });
  assert.equal(rejected.reason, TRADE_FAILURES.REMOVAL_REJECTED);
  assert.equal(rejected.state.status, TRADE_STATUSES.LOADING);
  assert.equal(rejected.state.pendingRemovalIntent, null);
  const retry = requestTradeDispatch(rejected.state, stationCargo(4));
  assert.equal(retry.removalIntent.id, "trade-dispatch-002");

  const sent = resolveTradeDispatch(requested.state, {
    tick: 250,
    removalResult: successfulRemoval(requested.removalIntent)
  });
  assert.equal(sent.ok, true);
  assert.equal(sent.state.status, TRADE_STATUSES.IN_TRANSIT);
  assert.equal(sent.state.dispatchedTick, 250);
  assert.equal(sent.state.arrivalTick, 280);
  assert.equal(sent.event.id, "trade-event-003");
  assert.equal(sent.event.removalIntentId, "trade-dispatch-001");
  const duplicateResult = resolveTradeDispatch(sent.state, {
    tick: 251,
    removalResult: successfulRemoval(requested.removalIntent)
  });
  assert.equal(duplicateResult.changed, false);
  assert.equal(duplicateResult.state, sent.state);
});

test("the packet completes on exactly its thirtieth tick and atomically grants reward and standing", () => {
  const state = dispatchedState(250);
  const ledger = createResourceLedger(economy.resources);
  const before = advanceTradeContract(state, 279, { ledger });
  assert.equal(before.state, state);
  assert.equal(before.ledger, ledger);
  assert.equal(before.transaction, null);
  assert.equal(getResourceQuantity(ledger, "circuits"), 3);

  const completed = advanceTradeContract(state, 280, { ledger });
  assert.equal(completed.state.status, TRADE_STATUSES.COMPLETED);
  assert.equal(completed.state.completedTick, 280);
  assert.equal(completed.state.completionCount, 1);
  assert.equal(completed.state.standingByFaction.FOUNDRY, 1);
  assert.equal(completed.state.rewardTransactionId, "transaction-001");
  assert.equal(getResourceQuantity(completed.ledger, "circuits"), 5);
  assert.deepEqual(completed.transaction, {
    id: "transaction-001",
    type: "trade-reward",
    referenceId: "foundry-plates-01",
    buildingType: null,
    grants: [{ resourceId: "circuits", quantity: 2 }]
  });
  assert.equal(completed.events[0].type, TRADE_EVENT_TYPES.CONTRACT_COMPLETED);
  assert.equal(completed.events[0].transactionId, "transaction-001");
});

test("one-shot completion is idempotent and can never grant a second reward", () => {
  const first = advanceTradeContract(dispatchedState(250), 280, {
    ledger: createResourceLedger(economy.resources)
  });
  const repeated = advanceTradeContract(first.state, 500, { ledger: first.ledger });
  assert.equal(repeated.state, first.state);
  assert.equal(repeated.ledger, first.ledger);
  assert.equal(repeated.transaction, null);
  assert.equal(first.state.eventLog.filter((entry) =>
    entry.type === TRADE_EVENT_TYPES.CONTRACT_COMPLETED).length, 1);
  assert.equal(first.ledger.transactions.filter((entry) => entry.type === "trade-reward").length, 1);
  assert.equal(acceptTradeContract(first.state, { tick: 501 }).reason, TRADE_FAILURES.ALREADY_COMPLETED);
  assert.equal(requestTradeDispatch(first.state, stationCargo(99)).reason, TRADE_FAILURES.ALREADY_COMPLETED);
});

test("no processed tick means no transit progress, while advance can read cargo through a pure callback", () => {
  const loading = loadingState();
  let reads = 0;
  const requested = advanceTradeContract(loading, 250, {
    readStationCargo: () => {
      reads += 1;
      return stationCargo(4);
    }
  });
  assert.equal(reads, 1);
  assert.equal(requested.removalIntent.quantity, 4);
  const sent = advanceTradeContract(requested.state, 250, {
    removalResult: successfulRemoval(requested.removalIntent)
  });
  const frozenSnapshot = clone(sent.state);
  assert.deepEqual(sent.state, frozenSnapshot, "state changed without another processed tick");
  for (let repeat = 0; repeat < 5; repeat += 1) {
    const sameTick = advanceTradeContract(sent.state, 250, { ledger: createResourceLedger(economy.resources) });
    assert.equal(sameTick.state, sent.state);
  }
});

test("reset restores the exact locked one-contract state and all deterministic sequences", () => {
  const completed = advanceTradeContract(dispatchedState(), 280, {
    ledger: createResourceLedger(economy.resources)
  }).state;
  const reset = resetTradeState(completed);
  assert.deepEqual(reset, createTradeState(tradeData));
  assert.equal(reset.status, TRADE_STATUSES.LOCKED);
  assert.equal(reset.standingByFaction.FOUNDRY, 0);
  assert.equal(reset.nextEventSequence, 1);
  assert.equal(reset.nextDispatchSequence, 1);
  assert.deepEqual(reset.eventLog, []);
});

test("the trade core has no browser, Canvas, rendering, audio, or wall-clock dependency", async () => {
  const source = await readFile("src/simulation/trade.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|render|audio|performance|Date)\b/);
});
