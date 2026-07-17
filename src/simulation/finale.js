import { OWNER_IDS } from "./owners.js";

export const FINALE_STAGE_IDS = Object.freeze({
  ASTEROID_VISIBLE: "ASTEROID_VISIBLE",
  INCOMING_CONFIRMED: "INCOMING_CONFIRMED",
  SYSTEM_FAILURE: "SYSTEM_FAILURE",
  NEAR_IMPACT: "NEAR_IMPACT",
  IMPACT: "IMPACT",
  DESTROYED: "DESTROYED",
  ENDING: "ENDING"
});

export const FINALE_STATUSES = Object.freeze({
  DORMANT: "DORMANT",
  ...FINALE_STAGE_IDS
});

export const FINALE_EVENT_TYPES = Object.freeze({
  ASTEROID_VISIBLE: "FINALE_ASTEROID_VISIBLE",
  INCOMING_CONFIRMED: "FINALE_INCOMING_CONFIRMED",
  SYSTEM_FAILURE: "FINALE_SYSTEM_FAILURE",
  NEAR_IMPACT: "FINALE_NEAR_IMPACT",
  IMPACT: "FINALE_IMPACT",
  DESTROYED: "FINALE_DESTROYED",
  ENDING: "FINALE_ENDING"
});

const REQUIRED_SOURCE = Object.freeze({
  factionId: OWNER_IDS.MERIDIAN,
  requiredStatus: "SIGNAL_BREAKUP",
  stageId: "SIGNAL_BREAKUP",
  eventType: "WARNING_SIGNAL_BREAKUP",
  eventTick: 4650
});
const SOURCE_CONTRACT_ID = "foundry-plates-01";
const RELEASE_DEADLINE_TICK = 4200;

const REQUIRED_STAGES = Object.freeze([
  Object.freeze({
    id: FINALE_STAGE_IDS.ASTEROID_VISIBLE,
    tick: 4660,
    eventType: FINALE_EVENT_TYPES.ASTEROID_VISIBLE
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.INCOMING_CONFIRMED,
    tick: 4680,
    eventType: FINALE_EVENT_TYPES.INCOMING_CONFIRMED
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.SYSTEM_FAILURE,
    tick: 4700,
    eventType: FINALE_EVENT_TYPES.SYSTEM_FAILURE
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.NEAR_IMPACT,
    tick: 4715,
    eventType: FINALE_EVENT_TYPES.NEAR_IMPACT
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.IMPACT,
    tick: 4720,
    eventType: FINALE_EVENT_TYPES.IMPACT
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.DESTROYED,
    tick: 4724,
    eventType: FINALE_EVENT_TYPES.DESTROYED
  }),
  Object.freeze({
    id: FINALE_STAGE_IDS.ENDING,
    tick: 4730,
    eventType: FINALE_EVENT_TYPES.ENDING
  })
]);

const clone = (value) => JSON.parse(JSON.stringify(value));

function requireNonNegativeInteger(value, label) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
}

function requireNonEmptyString(value, label) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${label} must be a non-empty string.`);
  }
}

export function normalizeFinaleData(data) {
  if (data?.initialStatus !== FINALE_STATUSES.DORMANT) {
    throw new Error("Finale must begin in DORMANT.");
  }
  const source = data?.sourceWarning;
  if (!source || Object.entries(REQUIRED_SOURCE).some(([key, value]) => source[key] !== value)) {
    throw new Error("Finale must accept only the canonical tick-4650 SIGNAL_BREAKUP warning.");
  }
  if (!Array.isArray(data.stages) || data.stages.length !== REQUIRED_STAGES.length) {
    throw new Error("Finale requires exactly seven approved stages.");
  }
  for (let index = 0; index < REQUIRED_STAGES.length; index += 1) {
    const actual = data.stages[index];
    const expected = REQUIRED_STAGES[index];
    if (actual?.id !== expected.id || actual.tick !== expected.tick ||
        actual.eventType !== expected.eventType) {
      throw new Error(`Finale stage ${index + 1} does not match the approved sequence.`);
    }
  }
  return clone(data);
}

function normalizeWarningSignal(config, signal) {
  if (signal === null || signal === undefined) return null;
  const expected = config.sourceWarning;
  if (signal.factionId !== expected.factionId ||
      signal.status !== expected.requiredStatus ||
      signal.stageId !== expected.stageId ||
      signal.eventType !== expected.eventType ||
      signal.eventTick !== expected.eventTick) {
    throw new Error("Finale received a non-canonical warning signal.");
  }
  requireNonEmptyString(signal.eventId, "Warning event ID");
  if (signal.sourceDeadlineTick !== undefined) {
    if (signal.sourceDeadlineTick !== RELEASE_DEADLINE_TICK ||
        signal.sourceResearchEventId !== undefined ||
        signal.sourceTradeEventId !== undefined) {
      throw new Error("Finale warning deadline provenance is not canonical.");
    }
    return {
      factionId: signal.factionId,
      status: signal.status,
      stageId: signal.stageId,
      eventType: signal.eventType,
      eventId: signal.eventId,
      eventTick: signal.eventTick,
      sourceDeadlineTick: signal.sourceDeadlineTick
    };
  }
  requireNonEmptyString(signal.sourceResearchEventId, "Source Research event ID");
  requireNonEmptyString(signal.sourceContractId, "Source contract ID");
  requireNonEmptyString(signal.sourceTradeEventId, "Source trade event ID");
  requireNonNegativeInteger(signal.sourceResearchDetectedTick, "Source Research detected tick");
  requireNonNegativeInteger(signal.sourceTradeCompletedTick, "Source trade completed tick");
  if (signal.sourceContractId !== SOURCE_CONTRACT_ID) {
    throw new Error("Finale warning provenance must name the canonical Foundry contract.");
  }
  if (signal.sourceTradeCompletedTick > signal.sourceResearchDetectedTick ||
      signal.sourceResearchDetectedTick > signal.eventTick) {
    throw new Error("Finale warning provenance is not chronologically coherent.");
  }
  return {
    factionId: signal.factionId,
    status: signal.status,
    stageId: signal.stageId,
    eventType: signal.eventType,
    eventId: signal.eventId,
    eventTick: signal.eventTick,
    sourceResearchEventId: signal.sourceResearchEventId,
    sourceResearchDetectedTick: signal.sourceResearchDetectedTick,
    sourceContractId: signal.sourceContractId,
    sourceTradeEventId: signal.sourceTradeEventId,
    sourceTradeCompletedTick: signal.sourceTradeCompletedTick
  };
}

function warningSignalsMatch(first, second) {
  return Object.keys(first).every((key) => first[key] === second[key]);
}

function finaleEventId(sequence) {
  return `finale-event-${String(sequence).padStart(3, "0")}`;
}

export function createFinaleState(data) {
  const config = normalizeFinaleData(data);
  return {
    status: FINALE_STATUSES.DORMANT,
    tick: 0,
    sourceWarningEvent: null,
    currentStageId: null,
    completedStageIds: [],
    gameplayStoppedTick: null,
    destroyedTick: null,
    endingTick: null,
    terminal: false,
    eventLog: [],
    nextEventSequence: 1,
    config
  };
}

export function finaleGameplayStopped(state) {
  return state?.gameplayStoppedTick !== null && state?.gameplayStoppedTick !== undefined;
}

export function finaleTerminal(state) {
  return state?.terminal === true;
}

export function advanceFinaleTick(state, input = {}) {
  const requestedTick = input.tick;
  if (!Number.isInteger(requestedTick) || requestedTick < state.tick) {
    throw new Error("Finale tick must be a monotonic non-negative integer.");
  }
  if (state.terminal) return state;

  const observedSignal = normalizeWarningSignal(state.config, input.warningSignal);
  if (observedSignal && observedSignal.eventTick > requestedTick) {
    throw new Error("Finale cannot observe a warning signal from a future tick.");
  }
  if (state.sourceWarningEvent && observedSignal &&
      !warningSignalsMatch(state.sourceWarningEvent, observedSignal)) {
    throw new Error("The source warning signal cannot change after it is observed.");
  }
  if (!state.sourceWarningEvent && observedSignal && state.tick > REQUIRED_STAGES.at(-1).tick) {
    throw new Error("Finale cannot first observe its source after the ending boundary.");
  }

  const sourceWarningEvent = state.sourceWarningEvent ?? observedSignal;
  const effectiveTick = sourceWarningEvent ?
    Math.min(requestedTick, REQUIRED_STAGES.at(-1).tick) : requestedTick;
  let next = {
    ...state,
    tick: effectiveTick,
    sourceWarningEvent
  };

  if (!sourceWarningEvent) return next;

  for (const stage of next.config.stages) {
    if (next.completedStageIds.includes(stage.id)) continue;
    if (effectiveTick < stage.tick) break;
    const provenance = sourceWarningEvent.sourceDeadlineTick !== undefined ? {
      sourceDeadlineTick: sourceWarningEvent.sourceDeadlineTick
    } : {
      sourceResearchEventId: sourceWarningEvent.sourceResearchEventId,
      sourceResearchDetectedTick: sourceWarningEvent.sourceResearchDetectedTick,
      sourceContractId: sourceWarningEvent.sourceContractId,
      sourceTradeEventId: sourceWarningEvent.sourceTradeEventId,
      sourceTradeCompletedTick: sourceWarningEvent.sourceTradeCompletedTick
    };
    const event = {
      id: finaleEventId(next.nextEventSequence),
      tick: stage.tick,
      type: stage.eventType,
      stageId: stage.id,
      sourceWarningEventId: sourceWarningEvent.eventId,
      sourceWarningEventType: sourceWarningEvent.eventType,
      sourceWarningEventTick: sourceWarningEvent.eventTick,
      sourceWarningStageId: sourceWarningEvent.stageId,
      sourceWarningFactionId: sourceWarningEvent.factionId,
      ...provenance
    };
    next = {
      ...next,
      status: stage.id,
      currentStageId: stage.id,
      completedStageIds: [...next.completedStageIds, stage.id],
      gameplayStoppedTick: stage.id === FINALE_STAGE_IDS.IMPACT ?
        stage.tick : next.gameplayStoppedTick,
      destroyedTick: stage.id === FINALE_STAGE_IDS.DESTROYED ?
        stage.tick : next.destroyedTick,
      endingTick: stage.id === FINALE_STAGE_IDS.ENDING ?
        stage.tick : next.endingTick,
      terminal: stage.id === FINALE_STAGE_IDS.ENDING || next.terminal,
      eventLog: [...next.eventLog, event],
      nextEventSequence: next.nextEventSequence + 1
    };
  }

  return next;
}

export function resetFinaleState(state) {
  return createFinaleState(state.config);
}
