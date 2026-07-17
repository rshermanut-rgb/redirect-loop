import { OWNER_IDS } from "./owners.js";

export const RESEARCH_STATUSES = Object.freeze({
  MONITORING: "MONITORING",
  UNUSUAL_READING: "UNUSUAL_READING"
});

export const RESEARCH_EVENT_TYPES = Object.freeze({
  ANOMALY_DETECTED: "MERIDIAN_ANOMALY_DETECTED"
});

const SOURCE_CONTRACT_ID = "foundry-plates-01";
const SOURCE_EVENT_TYPE = "TRADE_CONTRACT_COMPLETED";
const DISPLAY_NAME = "Meridian Research Directorate";
const MINIMUM_RESPONSE_TICK = 3600;
const RESPONSE_DELAY_TICKS = 20;
const clone = (value) => JSON.parse(JSON.stringify(value));

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
}

export function normalizeResearchData(data) {
  const response = data?.anomalyResponse;
  if (data?.faction?.ownerId !== OWNER_IDS.MERIDIAN ||
      data.faction.displayName !== DISPLAY_NAME) {
    throw new Error(`Research faction must be ${DISPLAY_NAME} with owner ${OWNER_IDS.MERIDIAN}.`);
  }
  if (data.initialStatus !== RESEARCH_STATUSES.MONITORING) {
    throw new Error("Research must begin in MONITORING.");
  }
  if (response?.sourceContractId !== SOURCE_CONTRACT_ID ||
      response.sourceEventType !== SOURCE_EVENT_TYPE) {
    throw new Error("Research must respond only to the canonical completed Foundry contract.");
  }
  if (response.minimumTick !== MINIMUM_RESPONSE_TICK ||
      response.delayAfterTradeTicks !== RESPONSE_DELAY_TICKS) {
    throw new Error("Research response timing must be tick 3600 or 20 ticks after trade, whichever is later.");
  }
  if (response.nextStatus !== RESEARCH_STATUSES.UNUSUAL_READING ||
      response.eventType !== RESEARCH_EVENT_TYPES.ANOMALY_DETECTED) {
    throw new Error("Research anomaly response must transition once to UNUSUAL_READING.");
  }
  return clone(data);
}

function eventId(sequence) {
  return `research-event-${String(sequence).padStart(3, "0")}`;
}

function normalizeTradeCompletion(config, completion) {
  if (completion === null || completion === undefined) return null;
  const response = config.anomalyResponse;
  if (completion.contractId !== response.sourceContractId ||
      completion.eventType !== response.sourceEventType ||
      typeof completion.eventId !== "string" || completion.eventId.length === 0) {
    throw new Error("Research received a non-canonical trade completion.");
  }
  requireNonNegativeInteger(completion.completedTick, "Trade completion tick");
  return {
    contractId: completion.contractId,
    eventType: completion.eventType,
    eventId: completion.eventId,
    completedTick: completion.completedTick
  };
}

function completionMatches(first, second) {
  return first.contractId === second.contractId && first.eventType === second.eventType &&
    first.eventId === second.eventId && first.completedTick === second.completedTick;
}

export function researchResponseTick(configOrState, tradeCompletedTick) {
  const config = configOrState.config ?? configOrState;
  requireNonNegativeInteger(tradeCompletedTick, "Trade completion tick");
  return Math.max(
    config.anomalyResponse.minimumTick,
    tradeCompletedTick + config.anomalyResponse.delayAfterTradeTicks
  );
}

export function createResearchState(data) {
  const config = normalizeResearchData(data);
  return {
    ownerId: OWNER_IDS.MERIDIAN,
    displayName: config.faction.displayName,
    status: RESEARCH_STATUSES.MONITORING,
    tick: 0,
    sourceTradeCompletion: null,
    scheduledResponseTick: null,
    detectedTick: null,
    eventLog: [],
    nextEventSequence: 1,
    config
  };
}

export function advanceResearchTick(state, input = {}) {
  const tick = input.tick;
  if (!Number.isInteger(tick) || tick < state.tick) {
    throw new Error("Research tick must be a monotonic non-negative integer.");
  }

  const completion = normalizeTradeCompletion(state.config, input.tradeCompletion);
  if (completion && completion.completedTick > tick) {
    throw new Error("Research cannot observe a trade completion from a future tick.");
  }
  if (state.sourceTradeCompletion && completion &&
      !completionMatches(state.sourceTradeCompletion, completion)) {
    throw new Error("Research trade completion cannot change after it is observed.");
  }

  const sourceTradeCompletion = state.sourceTradeCompletion ?? completion;
  const scheduledResponseTick = sourceTradeCompletion ?
    researchResponseTick(state, sourceTradeCompletion.completedTick) : null;
  let next = {
    ...state,
    tick,
    sourceTradeCompletion,
    scheduledResponseTick
  };

  if (next.status === RESEARCH_STATUSES.MONITORING && scheduledResponseTick !== null &&
      tick >= scheduledResponseTick) {
    const event = {
      id: eventId(next.nextEventSequence),
      tick: scheduledResponseTick,
      factionId: OWNER_IDS.MERIDIAN,
      type: RESEARCH_EVENT_TYPES.ANOMALY_DETECTED,
      sourceContractId: sourceTradeCompletion.contractId,
      sourceTradeEventId: sourceTradeCompletion.eventId,
      sourceTradeCompletedTick: sourceTradeCompletion.completedTick
    };
    next = {
      ...next,
      status: RESEARCH_STATUSES.UNUSUAL_READING,
      detectedTick: scheduledResponseTick,
      eventLog: [...next.eventLog, event],
      nextEventSequence: next.nextEventSequence + 1
    };
  }

  return next;
}

export function resetResearchState(state) {
  return createResearchState(state.config);
}
