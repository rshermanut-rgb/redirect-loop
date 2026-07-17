import { OWNER_IDS } from "./owners.js";
import {
  WARNING_EVENT_TYPES,
  WARNING_STAGE_IDS,
  WARNING_STATUSES
} from "./warnings.js";
import {
  advanceFinaleTick,
  createFinaleState,
  finaleGameplayStopped,
  finaleTerminal,
  resetFinaleState
} from "./finale.js";

const SOURCE_EVENT_TICK = 4650;
const SOURCE_START_TICK = 4200;
const SOURCE_RESEARCH_STATUS = "UNUSUAL_READING";
const SOURCE_RESEARCH_EVENT_TYPE = "MERIDIAN_ANOMALY_DETECTED";
const SOURCE_CONTRACT_ID = "foundry-plates-01";
const SOURCE_WARNING_SEQUENCE = Object.freeze([
  Object.freeze({
    id: WARNING_STAGE_IDS.SENSOR_PULSE,
    tick: 4200,
    type: WARNING_EVENT_TYPES.SENSOR_PULSE
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SKY_SHIFT,
    tick: 4350,
    type: WARNING_EVENT_TYPES.SKY_SHIFT
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SHADOW_PASS,
    tick: 4500,
    type: WARNING_EVENT_TYPES.SHADOW_PASS
  }),
  Object.freeze({
    id: WARNING_STAGE_IDS.SIGNAL_BREAKUP,
    tick: SOURCE_EVENT_TICK,
    type: WARNING_EVENT_TYPES.SIGNAL_BREAKUP
  })
]);

function exactOrderedValues(actual, expected) {
  return Array.isArray(actual) && actual.length === expected.length &&
    actual.every((value, index) => value === expected[index]);
}

function validWarningProvenance(event, source) {
  return event.factionId === OWNER_IDS.MERIDIAN &&
    event.sourceResearchEventId === source.eventId &&
    event.sourceResearchDetectedTick === source.detectedTick &&
    event.sourceContractId === SOURCE_CONTRACT_ID &&
    event.sourceTradeEventId === source.sourceTradeEventId &&
    event.sourceTradeCompletedTick === source.sourceTradeCompletedTick;
}

function validDeadlineProvenance(event, deadlineTick) {
  return event.factionId === OWNER_IDS.MERIDIAN &&
    event.sourceDeadlineTick === deadlineTick &&
    event.sourceResearchEventId === undefined &&
    event.sourceTradeEventId === undefined;
}

export function canonicalFinaleWarningSignal(world) {
  const warnings = world.warnings;
  if (!warnings || warnings.ownerId !== OWNER_IDS.MERIDIAN ||
      warnings.status !== WARNING_STATUSES.SIGNAL_BREAKUP ||
      warnings.currentStageId !== WARNING_STAGE_IDS.SIGNAL_BREAKUP ||
      !Number.isInteger(warnings.tick) || warnings.tick < SOURCE_EVENT_TICK ||
      warnings.scheduledStartTick !== SOURCE_START_TICK ||
      warnings.nextEventSequence !== 5 ||
      !exactOrderedValues(warnings.completedStageIds, SOURCE_WARNING_SEQUENCE.map((stage) => stage.id)) ||
      !Array.isArray(warnings.eventLog) || warnings.eventLog.length !== SOURCE_WARNING_SEQUENCE.length) {
    return null;
  }

  const source = warnings.sourceResearchDetection;
  const researchSourceValid = source && source.factionId === OWNER_IDS.MERIDIAN &&
    source.status === SOURCE_RESEARCH_STATUS &&
    source.eventType === SOURCE_RESEARCH_EVENT_TYPE &&
    source.sourceContractId === SOURCE_CONTRACT_ID &&
    typeof source.eventId === "string" && source.eventId.length > 0 &&
    typeof source.sourceTradeEventId === "string" && source.sourceTradeEventId.length > 0 &&
    Number.isInteger(source.detectedTick) && source.detectedTick >= 0 &&
    Number.isInteger(source.sourceTradeCompletedTick) && source.sourceTradeCompletedTick >= 0 &&
    source.sourceTradeCompletedTick <= source.detectedTick;
  const deadlineSourceValid = source === null && warnings.sourceDeadlineTick === SOURCE_START_TICK;
  if (!researchSourceValid && !deadlineSourceValid) {
    return null;
  }

  for (let index = 0; index < SOURCE_WARNING_SEQUENCE.length; index += 1) {
    const expected = SOURCE_WARNING_SEQUENCE[index];
    const event = warnings.eventLog[index];
    if (event?.id !== `warning-event-${String(index + 1).padStart(3, "0")}` ||
        event.tick !== expected.tick || event.type !== expected.type ||
        event.stageId !== expected.id ||
        !(researchSourceValid ? validWarningProvenance(event, source) :
          validDeadlineProvenance(event, warnings.sourceDeadlineTick))) {
      return null;
    }
  }

  const event = warnings.eventLog.at(-1);
  const signal = {
    factionId: OWNER_IDS.MERIDIAN,
    status: warnings.status,
    stageId: event.stageId,
    eventType: event.type,
    eventId: event.id,
    eventTick: event.tick
  };
  return researchSourceValid ? {
    ...signal,
    sourceResearchEventId: event.sourceResearchEventId,
    sourceResearchDetectedTick: event.sourceResearchDetectedTick,
    sourceContractId: event.sourceContractId,
    sourceTradeEventId: event.sourceTradeEventId,
    sourceTradeCompletedTick: event.sourceTradeCompletedTick
  } : {
    ...signal,
    sourceDeadlineTick: warnings.sourceDeadlineTick
  };
}

export function createFinaleWorld(world, finaleData) {
  if (!finaleData) return world;
  const withFinale = { ...world, finale: createFinaleState(finaleData) };
  return advanceFinaleWorldTick(withFinale, world.clock?.tick ?? 0);
}

export function advanceFinaleWorldTick(
  world,
  tick = world.clock?.tick ?? world.finale?.tick ?? 0
) {
  if (!world.finale) return world;
  const finale = advanceFinaleTick(world.finale, {
    tick,
    warningSignal: canonicalFinaleWarningSignal(world)
  });
  if (!finaleTerminal(finale) || !world.clock) return { ...world, finale };
  return {
    ...world,
    clock: {
      ...world.clock,
      tick: finale.endingTick,
      paused: true,
      accumulatorMicroseconds: 0
    },
    finale
  };
}

export function resetFinaleWorld(world) {
  if (!world.finale) return world;
  return { ...world, finale: resetFinaleState(world.finale) };
}

export function finaleWorldGameplayStopped(world) {
  return finaleGameplayStopped(world?.finale);
}

export function finaleWorldTerminal(world) {
  return finaleTerminal(world?.finale);
}
