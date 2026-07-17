import { OWNER_IDS } from "./owners.js";
import { RESEARCH_EVENT_TYPES, RESEARCH_STATUSES } from "./research.js";
import {
  advanceWarningsTick,
  createWarningsState,
  resetWarningsState
} from "./warnings.js";

const SOURCE_CONTRACT_ID = "foundry-plates-01";
const SOURCE_TRADE_EVENT_TYPE = "TRADE_CONTRACT_COMPLETED";

function canonicalResearchDetection(world) {
  const research = world.research;
  if (!research || research.ownerId !== OWNER_IDS.MERIDIAN ||
      research.status !== RESEARCH_STATUSES.UNUSUAL_READING ||
      !Number.isInteger(research.detectedTick) || research.detectedTick < 0 ||
      research.scheduledResponseTick !== research.detectedTick ||
      research.nextEventSequence !== 2) {
    return null;
  }

  const source = research.sourceTradeCompletion;
  if (!source || source.contractId !== SOURCE_CONTRACT_ID ||
      source.eventType !== SOURCE_TRADE_EVENT_TYPE ||
      typeof source.eventId !== "string" || source.eventId.length === 0 ||
      !Number.isInteger(source.completedTick) || source.completedTick < 0 ||
      source.completedTick > research.detectedTick) {
    return null;
  }

  if (!Array.isArray(research.eventLog) || research.eventLog.length !== 1) return null;
  const event = research.eventLog[0];
  if (event?.type !== RESEARCH_EVENT_TYPES.ANOMALY_DETECTED ||
      event.factionId !== OWNER_IDS.MERIDIAN ||
      event.tick !== research.detectedTick ||
      event.sourceContractId !== SOURCE_CONTRACT_ID ||
      event.sourceTradeEventId !== source.eventId ||
      event.sourceTradeCompletedTick !== source.completedTick ||
      typeof event.id !== "string" || event.id.length === 0) {
    return null;
  }

  return {
    factionId: OWNER_IDS.MERIDIAN,
    status: research.status,
    eventType: event.type,
    eventId: event.id,
    detectedTick: research.detectedTick,
    sourceContractId: event.sourceContractId,
    sourceTradeEventId: event.sourceTradeEventId,
    sourceTradeCompletedTick: event.sourceTradeCompletedTick
  };
}

export function createWarningsWorld(world, warningsData) {
  if (!warningsData) return world;
  const withWarnings = { ...world, warnings: createWarningsState(warningsData) };
  return advanceWarningsWorldTick(withWarnings, world.clock?.tick ?? 0);
}

export function advanceWarningsWorldTick(
  world,
  tick = world.clock?.tick ?? world.warnings?.tick ?? 0
) {
  if (!world.warnings) return world;
  const warnings = advanceWarningsTick(world.warnings, {
    tick,
    researchDetection: canonicalResearchDetection(world)
  });
  return { ...world, warnings };
}

export function resetWarningsWorld(world) {
  if (!world.warnings) return world;
  return { ...world, warnings: resetWarningsState(world.warnings) };
}
