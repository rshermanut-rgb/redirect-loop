import { OWNER_IDS } from "./owners.js";

export const WARNING_STAGE_IDS = Object.freeze({
  SENSOR_PULSE: "SENSOR_PULSE",
  SKY_SHIFT: "SKY_SHIFT",
  SHADOW_PASS: "SHADOW_PASS",
  SIGNAL_BREAKUP: "SIGNAL_BREAKUP"
});

export const WARNING_STATUSES = Object.freeze({
  CALM: "CALM",
  ...WARNING_STAGE_IDS
});

export const WARNING_EVENT_TYPES = Object.freeze({
  SENSOR_PULSE: "WARNING_SENSOR_PULSE",
  SKY_SHIFT: "WARNING_SKY_SHIFT",
  SHADOW_PASS: "WARNING_SHADOW_PASS",
  SIGNAL_BREAKUP: "WARNING_SIGNAL_BREAKUP"
});

const REQUIRED_RESEARCH_STATUS = "UNUSUAL_READING";
const REQUIRED_RESEARCH_EVENT = "MERIDIAN_ANOMALY_DETECTED";
const SOURCE_CONTRACT_ID = "foundry-plates-01";
const MINIMUM_START_TICK = 4200;
const STRICT_RELEASE_DEADLINE = true;
const clone = (value) => JSON.parse(JSON.stringify(value));

const REQUIRED_STAGES = Object.freeze([
  Object.freeze({
    id: WARNING_STAGE_IDS.SENSOR_PULSE,
    offsetTicks: 0,
    eventType: WARNING_EVENT_TYPES.SENSOR_PULSE
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SKY_SHIFT,
    offsetTicks: 150,
    eventType: WARNING_EVENT_TYPES.SKY_SHIFT
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SHADOW_PASS,
    offsetTicks: 300,
    eventType: WARNING_EVENT_TYPES.SHADOW_PASS
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SIGNAL_BREAKUP,
    offsetTicks: 450,
    eventType: WARNING_EVENT_TYPES.SIGNAL_BREAKUP
  })
]);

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

export function normalizeWarningsData(data) {
  const source = data?.sourceResearch;
  const schedule = data?.schedule;
  if (data?.initialStatus !== WARNING_STATUSES.CALM) {
    throw new Error("Warnings must begin in CALM.");
  }
  if (source?.factionId !== OWNER_IDS.MERIDIAN ||
      source.requiredStatus !== REQUIRED_RESEARCH_STATUS ||
      source.eventType !== REQUIRED_RESEARCH_EVENT ||
      source.sourceContractId !== SOURCE_CONTRACT_ID) {
    throw new Error("Warnings must accept only the canonical Meridian anomaly detection.");
  }
  if (schedule?.minimumStartTick !== MINIMUM_START_TICK ||
      schedule.strictReleaseDeadline !== STRICT_RELEASE_DEADLINE) {
    throw new Error("Warnings must preserve the strict tick 4200 release deadline.");
  }
  if (!Array.isArray(data.stages) || data.stages.length !== REQUIRED_STAGES.length) {
    throw new Error("Warnings require exactly four approved stages.");
  }
  for (let index = 0; index < REQUIRED_STAGES.length; index += 1) {
    const actual = data.stages[index];
    const expected = REQUIRED_STAGES[index];
    if (actual?.id !== expected.id || actual.offsetTicks !== expected.offsetTicks ||
        actual.eventType !== expected.eventType) {
      throw new Error(`Warning stage ${index + 1} does not match the approved sequence.`);
    }
  }
  return clone(data);
}

function normalizeResearchDetection(config, detection) {
  if (detection === null || detection === undefined) return null;
  const source = config.sourceResearch;
  if (detection.factionId !== source.factionId ||
      detection.status !== source.requiredStatus ||
      detection.eventType !== source.eventType ||
      detection.sourceContractId !== source.sourceContractId) {
    throw new Error("Warnings received a non-canonical Research detection.");
  }
  requireNonEmptyString(detection.eventId, "Research event ID");
  requireNonEmptyString(detection.sourceTradeEventId, "Source trade event ID");
  requireNonNegativeInteger(detection.detectedTick, "Research detected tick");
  requireNonNegativeInteger(detection.sourceTradeCompletedTick, "Source trade completed tick");
  if (detection.sourceTradeCompletedTick > detection.detectedTick) {
    throw new Error("Research detection cannot precede its source trade completion.");
  }
  return {
    factionId: detection.factionId,
    status: detection.status,
    eventType: detection.eventType,
    eventId: detection.eventId,
    detectedTick: detection.detectedTick,
    sourceContractId: detection.sourceContractId,
    sourceTradeEventId: detection.sourceTradeEventId,
    sourceTradeCompletedTick: detection.sourceTradeCompletedTick
  };
}

function detectionsMatch(first, second) {
  return first.factionId === second.factionId && first.status === second.status &&
    first.eventType === second.eventType && first.eventId === second.eventId &&
    first.detectedTick === second.detectedTick &&
    first.sourceContractId === second.sourceContractId &&
    first.sourceTradeEventId === second.sourceTradeEventId &&
    first.sourceTradeCompletedTick === second.sourceTradeCompletedTick;
}

function warningEventId(sequence) {
  return `warning-event-${String(sequence).padStart(3, "0")}`;
}

export function warningStartTick(configOrState, detectedTick) {
  const config = configOrState.config ?? configOrState;
  requireNonNegativeInteger(detectedTick, "Research detected tick");
  return config.schedule.minimumStartTick;
}

export function createWarningsState(data) {
  const config = normalizeWarningsData(data);
  return {
    ownerId: OWNER_IDS.MERIDIAN,
    status: WARNING_STATUSES.CALM,
    tick: 0,
    sourceResearchDetection: null,
    sourceDeadlineTick: null,
    scheduledStartTick: config.schedule.minimumStartTick,
    currentStageId: null,
    completedStageIds: [],
    eventLog: [],
    nextEventSequence: 1,
    config
  };
}

export function advanceWarningsTick(state, input = {}) {
  const tick = input.tick;
  if (!Number.isInteger(tick) || tick < state.tick) {
    throw new Error("Warning tick must be a monotonic non-negative integer.");
  }

  const detection = normalizeResearchDetection(state.config, input.researchDetection);
  if (detection && detection.detectedTick > tick) {
    throw new Error("Warnings cannot observe a Research detection from a future tick.");
  }
  if (state.sourceResearchDetection && detection &&
      !detectionsMatch(state.sourceResearchDetection, detection)) {
    throw new Error("The source Research detection cannot change after it is observed.");
  }

  let sourceResearchDetection = state.sourceResearchDetection;
  let sourceDeadlineTick = state.sourceDeadlineTick;
  if (!sourceResearchDetection && sourceDeadlineTick === null) {
    if (detection && detection.detectedTick <= state.config.schedule.minimumStartTick) {
      sourceResearchDetection = detection;
    } else if (tick >= state.config.schedule.minimumStartTick) {
      sourceDeadlineTick = state.config.schedule.minimumStartTick;
    }
  }
  const scheduledStartTick = state.config.schedule.minimumStartTick;
  let next = {
    ...state,
    tick,
    sourceResearchDetection,
    sourceDeadlineTick,
    scheduledStartTick
  };

  if (!sourceResearchDetection && sourceDeadlineTick === null) return next;

  for (const stage of next.config.stages) {
    if (next.completedStageIds.includes(stage.id)) continue;
    const stageTick = scheduledStartTick + stage.offsetTicks;
    if (tick < stageTick) break;
    const provenance = sourceResearchDetection ? {
      sourceResearchEventId: sourceResearchDetection.eventId,
      sourceResearchDetectedTick: sourceResearchDetection.detectedTick,
      sourceContractId: sourceResearchDetection.sourceContractId,
      sourceTradeEventId: sourceResearchDetection.sourceTradeEventId,
      sourceTradeCompletedTick: sourceResearchDetection.sourceTradeCompletedTick
    } : {
      sourceDeadlineTick
    };
    const event = {
      id: warningEventId(next.nextEventSequence),
      tick: stageTick,
      type: stage.eventType,
      stageId: stage.id,
      factionId: next.config.sourceResearch.factionId,
      ...provenance
    };
    next = {
      ...next,
      status: stage.id,
      currentStageId: stage.id,
      completedStageIds: [...next.completedStageIds, stage.id],
      eventLog: [...next.eventLog, event],
      nextEventSequence: next.nextEventSequence + 1
    };
  }

  return next;
}

export function resetWarningsState(state) {
  return createWarningsState(state.config);
}
