import { OWNER_IDS } from "./owners.js";
import { grantResources } from "./resource-ledger.js";

export const TRADE_STATUSES = Object.freeze({
  LOCKED: "LOCKED",
  OFFER_AVAILABLE: "OFFER_AVAILABLE",
  LOADING: "ACCEPTED/LOADING",
  IN_TRANSIT: "IN_TRANSIT",
  COMPLETED: "COMPLETED"
});

export const TRADE_EVENT_TYPES = Object.freeze({
  OFFER_AVAILABLE: "TRADE_OFFER_AVAILABLE",
  CONTRACT_ACCEPTED: "TRADE_CONTRACT_ACCEPTED",
  CARGO_DISPATCHED: "TRADE_CARGO_DISPATCHED",
  CONTRACT_COMPLETED: "TRADE_CONTRACT_COMPLETED"
});

export const TRADE_FAILURES = Object.freeze({
  INVALID_TICK: "INVALID TICK",
  UNKNOWN_CONTRACT: "UNKNOWN CONTRACT",
  OFFER_LOCKED: "OFFER LOCKED",
  ALREADY_ACCEPTED: "ALREADY ACCEPTED",
  ALREADY_COMPLETED: "ALREADY COMPLETED",
  NOT_LOADING: "CONTRACT NOT LOADING",
  NO_STATION_CARGO: "NO STATION CARGO",
  WRONG_STATION_OWNER: "WRONG STATION OWNER",
  WRONG_CARGO_RESOURCE: "WRONG CARGO RESOURCE",
  INSUFFICIENT_CARGO: "INSUFFICIENT CARGO",
  NO_PENDING_REMOVAL: "NO PENDING CARGO REMOVAL",
  REMOVAL_RESULT_MISMATCH: "CARGO REMOVAL RESULT MISMATCH",
  REMOVAL_REJECTED: "CARGO REMOVAL REJECTED",
  REWARD_LEDGER_REQUIRED: "REWARD LEDGER REQUIRED"
});

const CONTRACT_ID = "foundry-plates-01";
const clone = (value) => JSON.parse(JSON.stringify(value));

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} must be a positive integer.`);
}

function validTick(tick) {
  return Number.isInteger(tick) && tick >= 0;
}

function requireTick(tick) {
  if (!validTick(tick)) throw new Error("Trade tick must be a non-negative integer.");
}

function eventId(sequence) {
  return `trade-event-${String(sequence).padStart(3, "0")}`;
}

function dispatchId(sequence) {
  return `trade-dispatch-${String(sequence).padStart(3, "0")}`;
}

function appendEvent(state, tick, type, details = {}) {
  const event = {
    id: eventId(state.nextEventSequence),
    tick,
    contractId: state.contract.id,
    factionId: state.contract.factionId,
    type,
    stationId: details.stationId ?? null,
    removalIntentId: details.removalIntentId ?? null,
    transactionId: details.transactionId ?? null
  };
  return {
    state: {
      ...state,
      eventLog: [...state.eventLog, event],
      nextEventSequence: state.nextEventSequence + 1
    },
    event
  };
}

export function normalizeTradeData(data) {
  if (!Number.isInteger(data?.initialStanding) || data.initialStanding < 0) {
    throw new Error("Trade data requires a non-negative integer initial standing.");
  }
  if (!Array.isArray(data.contracts) || data.contracts.length !== 1) {
    throw new Error("The prototype requires exactly one fixed trade contract.");
  }
  const contract = data.contracts[0];
  if (contract?.id !== CONTRACT_ID || contract.factionId !== OWNER_IDS.FOUNDRY ||
      contract.unlockEventType !== "FOUNDRY_TRADE_READY" ||
      contract.stationOwnerId !== OWNER_IDS.PLAYER || contract.stationBuildingType !== "trade-station") {
    throw new Error("Trade contract identity, owners, station, or unlock signal does not match the approved prototype.");
  }
  if (contract.requiredCargo?.resourceId !== "metal-plates" || contract.requiredCargo.quantity !== 4) {
    throw new Error("The fixed Foundry contract must require exactly 4 Metal Plates.");
  }
  if (contract.reward?.resourceId !== "circuits" || contract.reward.quantity !== 2) {
    throw new Error("The fixed Foundry contract must reward exactly 2 Circuits.");
  }
  if (contract.standingDelta !== 1 || contract.packetDurationTicks !== 30 || contract.completionLimit !== 1) {
    throw new Error("The fixed Foundry contract requires +1 standing, a 30-tick packet, and one completion.");
  }
  positiveInteger(contract.requiredCargo.quantity, "Trade cargo quantity");
  positiveInteger(contract.reward.quantity, "Trade reward quantity");
  return clone(data);
}

export function createTradeState(data) {
  const config = normalizeTradeData(data);
  const contract = clone(config.contracts[0]);
  return {
    config,
    contract,
    status: TRADE_STATUSES.LOCKED,
    offeredTick: null,
    acceptedTick: null,
    dispatchedTick: null,
    arrivalTick: null,
    completedTick: null,
    completionCount: 0,
    standingByFaction: { [contract.factionId]: config.initialStanding },
    pendingRemovalIntent: null,
    completedDispatch: null,
    rewardTransactionId: null,
    eventLog: [],
    nextEventSequence: 1,
    nextDispatchSequence: 1
  };
}

export function resetTradeState(state) {
  return createTradeState(state.config);
}

export function synchronizeTradeOffer(state, factionEvents, tick = null) {
  if (!Array.isArray(factionEvents)) throw new Error("Trade offer synchronization requires a faction event array.");
  if (state.status !== TRADE_STATUSES.LOCKED) {
    return { changed: false, state, event: null };
  }
  const signal = factionEvents.find((entry) =>
    entry?.type === state.contract.unlockEventType && entry.factionId === state.contract.factionId);
  if (!signal) return { changed: false, state, event: null };
  const offeredTick = tick ?? signal.tick;
  requireTick(offeredTick);
  const offered = appendEvent({
    ...state,
    status: TRADE_STATUSES.OFFER_AVAILABLE,
    offeredTick
  }, offeredTick, TRADE_EVENT_TYPES.OFFER_AVAILABLE);
  return { changed: true, state: offered.state, event: offered.event };
}

export function acceptTradeContract(state, { contractId = state.contract.id, tick } = {}) {
  if (!validTick(tick)) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.INVALID_TICK, state, event: null };
  }
  if (contractId !== state.contract.id) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.UNKNOWN_CONTRACT, state, event: null };
  }
  if (state.status === TRADE_STATUSES.LOCKED) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.OFFER_LOCKED, state, event: null };
  }
  if (state.status === TRADE_STATUSES.COMPLETED) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.ALREADY_COMPLETED, state, event: null };
  }
  if (state.status !== TRADE_STATUSES.OFFER_AVAILABLE) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.ALREADY_ACCEPTED, state, event: null };
  }
  const accepted = appendEvent({
    ...state,
    status: TRADE_STATUSES.LOADING,
    acceptedTick: tick
  }, tick, TRADE_EVENT_TYPES.CONTRACT_ACCEPTED);
  return { ok: true, changed: true, reason: null, state: accepted.state, event: accepted.event };
}

function normalizeStationCargo(state, stationCargo) {
  if (!stationCargo || typeof stationCargo.stationId !== "string" || stationCargo.stationId.length === 0 ||
      !Number.isInteger(stationCargo.quantity) || stationCargo.quantity < 0) {
    return { ok: false, reason: TRADE_FAILURES.NO_STATION_CARGO };
  }
  if (stationCargo.ownerId !== state.contract.stationOwnerId) {
    return { ok: false, reason: TRADE_FAILURES.WRONG_STATION_OWNER };
  }
  if (stationCargo.resourceId !== state.contract.requiredCargo.resourceId) {
    return { ok: false, reason: TRADE_FAILURES.WRONG_CARGO_RESOURCE };
  }
  return {
    ok: true,
    cargo: {
      stationId: stationCargo.stationId,
      ownerId: stationCargo.ownerId,
      resourceId: stationCargo.resourceId,
      quantity: stationCargo.quantity
    }
  };
}

export function requestTradeDispatch(state, stationCargo) {
  if (state.status !== TRADE_STATUSES.LOADING) {
    return {
      ok: false,
      changed: false,
      reason: state.status === TRADE_STATUSES.COMPLETED ?
        TRADE_FAILURES.ALREADY_COMPLETED : TRADE_FAILURES.NOT_LOADING,
      state,
      removalIntent: null
    };
  }
  if (state.pendingRemovalIntent) {
    return { ok: true, changed: false, reason: null, state, removalIntent: state.pendingRemovalIntent };
  }
  const normalized = normalizeStationCargo(state, stationCargo);
  if (!normalized.ok) {
    return { ok: false, changed: false, reason: normalized.reason, state, removalIntent: null };
  }
  const required = state.contract.requiredCargo.quantity;
  if (normalized.cargo.quantity < required) {
    return {
      ok: false,
      changed: false,
      reason: TRADE_FAILURES.INSUFFICIENT_CARGO,
      availableQuantity: normalized.cargo.quantity,
      requiredQuantity: required,
      state,
      removalIntent: null
    };
  }
  const removalIntent = {
    id: dispatchId(state.nextDispatchSequence),
    contractId: state.contract.id,
    stationId: normalized.cargo.stationId,
    ownerId: normalized.cargo.ownerId,
    resourceId: normalized.cargo.resourceId,
    quantity: required
  };
  return {
    ok: true,
    changed: true,
    reason: null,
    state: {
      ...state,
      pendingRemovalIntent: removalIntent,
      nextDispatchSequence: state.nextDispatchSequence + 1
    },
    removalIntent
  };
}

function removalResultMatches(intent, result) {
  return result?.intentId === intent.id && result.stationId === intent.stationId &&
    result.ownerId === intent.ownerId && result.resourceId === intent.resourceId &&
    result.removedQuantity === intent.quantity;
}

export function resolveTradeDispatch(state, { tick, removalResult } = {}) {
  if (!validTick(tick)) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.INVALID_TICK, state, event: null };
  }
  if (state.status === TRADE_STATUSES.IN_TRANSIT || state.status === TRADE_STATUSES.COMPLETED) {
    return {
      ok: true,
      changed: false,
      reason: null,
      state,
      event: null,
      dispatch: state.completedDispatch
    };
  }
  const intent = state.pendingRemovalIntent;
  if (!intent) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.NO_PENDING_REMOVAL, state, event: null };
  }
  if (removalResult?.intentId !== intent.id) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.REMOVAL_RESULT_MISMATCH, state, event: null };
  }
  if (removalResult.ok !== true) {
    return {
      ok: false,
      changed: true,
      reason: TRADE_FAILURES.REMOVAL_REJECTED,
      state: { ...state, pendingRemovalIntent: null },
      event: null
    };
  }
  if (!removalResultMatches(intent, removalResult)) {
    return { ok: false, changed: false, reason: TRADE_FAILURES.REMOVAL_RESULT_MISMATCH, state, event: null };
  }
  const dispatch = { ...intent, dispatchedTick: tick };
  const dispatched = appendEvent({
    ...state,
    status: TRADE_STATUSES.IN_TRANSIT,
    pendingRemovalIntent: null,
    completedDispatch: dispatch,
    dispatchedTick: tick,
    arrivalTick: tick + state.contract.packetDurationTicks
  }, tick, TRADE_EVENT_TYPES.CARGO_DISPATCHED, {
    stationId: intent.stationId,
    removalIntentId: intent.id
  });
  return {
    ok: true,
    changed: true,
    reason: null,
    state: dispatched.state,
    event: dispatched.event,
    dispatch
  };
}

function completeTrade(state, tick, ledger) {
  if (!ledger) {
    return {
      ok: false,
      changed: false,
      reason: TRADE_FAILURES.REWARD_LEDGER_REQUIRED,
      state,
      ledger,
      event: null,
      transaction: null
    };
  }
  const reward = grantResources(ledger, [{
    resourceId: state.contract.reward.resourceId,
    quantity: state.contract.reward.quantity
  }], {
    type: "trade-reward",
    referenceId: state.contract.id
  });
  const completionTick = state.arrivalTick ?? tick;
  const completed = appendEvent({
    ...state,
    status: TRADE_STATUSES.COMPLETED,
    completedTick: completionTick,
    completionCount: state.completionCount + 1,
    standingByFaction: {
      ...state.standingByFaction,
      [state.contract.factionId]: state.standingByFaction[state.contract.factionId] +
        state.contract.standingDelta
    },
    rewardTransactionId: reward.transaction.id
  }, completionTick, TRADE_EVENT_TYPES.CONTRACT_COMPLETED, {
    stationId: state.completedDispatch?.stationId ?? null,
    removalIntentId: state.completedDispatch?.id ?? null,
    transactionId: reward.transaction.id
  });
  return {
    ok: true,
    changed: true,
    reason: null,
    state: completed.state,
    ledger: reward.ledger,
    event: completed.event,
    transaction: reward.transaction
  };
}

export function advanceTradeContract(state, tick, options = {}) {
  requireTick(tick);
  let next = state;
  let ledger = options.ledger ?? null;
  let removalIntent = next.pendingRemovalIntent;
  let transaction = null;
  let reason = null;
  const events = [];

  if (options.removalResult) {
    const resolution = resolveTradeDispatch(next, { tick, removalResult: options.removalResult });
    next = resolution.state;
    reason = resolution.reason;
    if (resolution.event) events.push(resolution.event);
    removalIntent = next.pendingRemovalIntent;
  }

  if (next.status === TRADE_STATUSES.LOADING && !next.pendingRemovalIntent) {
    const stationCargo = typeof options.readStationCargo === "function" ?
      options.readStationCargo() : options.stationCargo;
    if (stationCargo) {
      const request = requestTradeDispatch(next, stationCargo);
      next = request.state;
      removalIntent = request.removalIntent;
      reason = request.reason;
    }
  }

  if (next.status === TRADE_STATUSES.IN_TRANSIT && tick >= next.arrivalTick) {
    const completion = completeTrade(next, tick, ledger);
    next = completion.state;
    ledger = completion.ledger;
    transaction = completion.transaction;
    reason = completion.reason;
    if (completion.event) events.push(completion.event);
  }

  return {
    changed: next !== state,
    state: next,
    ledger,
    removalIntent,
    transaction,
    events,
    reason
  };
}
