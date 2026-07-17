import { resetFinaleState } from "./finale.js";
import {
  advanceFinaleWorldTick,
  canonicalFinaleWarningSignal
} from "./finale-world.js";
import { advanceResearchTick, resetResearchState } from "./research.js";
import { setClockPaused } from "./simulation-clock.js";
import { advanceWarningsTick, resetWarningsState } from "./warnings.js";

const SOURCE_TRADE_EVENT_TYPE = "TRADE_CONTRACT_COMPLETED";

function scenarioById(catalog, scenarioId) {
  const requestedId = scenarioId ?? catalog?.defaultScenarioId;
  const scenario = catalog?.scenarios?.find((entry) => entry.id === requestedId) ?? null;
  if (!scenario) throw new Error(`Unknown finale review scenario: ${requestedId}.`);
  return scenario;
}

function reviewTradeCompletion(catalog) {
  const source = catalog.source.researchDetection;
  return {
    contractId: source.sourceContractId,
    eventType: SOURCE_TRADE_EVENT_TYPE,
    eventId: source.sourceTradeEventId,
    completedTick: source.sourceTradeCompletedTick
  };
}

function researchForScenario(initialResearch, catalog, scenario) {
  const source = catalog.source.researchDetection;
  const completion = reviewTradeCompletion(catalog);
  let research = resetResearchState(initialResearch);
  research = advanceResearchTick(research, {
    tick: completion.completedTick,
    tradeCompletion: completion
  });
  research = advanceResearchTick(research, {
    tick: scenario.targetTick,
    tradeCompletion: completion
  });

  const event = research.eventLog[0];
  if (research.ownerId !== source.factionId || research.status !== source.status ||
      research.detectedTick !== source.detectedTick || research.eventLog.length !== 1 ||
      event?.id !== source.eventId || event.type !== source.eventType ||
      event.sourceContractId !== source.sourceContractId ||
      event.sourceTradeEventId !== source.sourceTradeEventId ||
      event.sourceTradeCompletedTick !== source.sourceTradeCompletedTick) {
    throw new Error(`Finale review could not create the canonical Research source: ${scenario.id}.`);
  }
  return research;
}

function detectionFromResearch(research) {
  const event = research.eventLog[0];
  return {
    factionId: research.ownerId,
    status: research.status,
    eventType: event.type,
    eventId: event.id,
    detectedTick: research.detectedTick,
    sourceContractId: event.sourceContractId,
    sourceTradeEventId: event.sourceTradeEventId,
    sourceTradeCompletedTick: event.sourceTradeCompletedTick
  };
}

function warningsForScenario(initialWarnings, catalog, scenario, research) {
  let warnings = resetWarningsState(initialWarnings);
  const detection = detectionFromResearch(research);
  warnings = advanceWarningsTick(warnings, {
    tick: scenario.targetTick,
    researchDetection: detection
  });

  const source = catalog.source.warningSignal;
  const stageIds = warnings.eventLog.map((event) => event.stageId);
  const eventTypes = warnings.eventLog.map((event) => event.type);
  const expectedStageIds = catalog.warningStages.map((stage) => stage.id);
  const expectedEventTypes = catalog.warningStages.map((stage) => stage.eventType);
  const event = warnings.eventLog.at(-1);
  if (warnings.status !== source.status || warnings.currentStageId !== source.stageId ||
      JSON.stringify(stageIds) !== JSON.stringify(expectedStageIds) ||
      JSON.stringify(eventTypes) !== JSON.stringify(expectedEventTypes) ||
      event?.id !== source.eventId || event.tick !== source.eventTick ||
      event.type !== source.eventType || event.stageId !== source.stageId) {
    throw new Error(`Finale review could not create the canonical warning source: ${scenario.id}.`);
  }
  return warnings;
}

function finaleForScenario(baseWorld, catalog, scenario, research, warnings) {
  const workingWorld = {
    ...baseWorld,
    clock: {
      ...baseWorld.clock,
      tick: scenario.targetTick,
      accumulatorMicroseconds: 0
    },
    research,
    warnings,
    finale: resetFinaleState(baseWorld.finale)
  };
  const warningSignal = canonicalFinaleWarningSignal(workingWorld);
  if (!warningSignal) {
    throw new Error(`Finale review warning provenance was rejected: ${scenario.id}.`);
  }
  const advanced = advanceFinaleWorldTick(workingWorld, scenario.targetTick);
  const eventTypes = advanced.finale.eventLog.map((event) => event.type);
  if (advanced.finale.status !== scenario.expectedStatus ||
      advanced.finale.currentStageId !== scenario.expectedStageId ||
      JSON.stringify(eventTypes) !== JSON.stringify(scenario.expectedEventTypes)) {
    throw new Error(`Finale review scenario did not reach its authored state: ${scenario.id}.`);
  }
  return advanced;
}

export function createFinaleReviewWorld(baseWorld, catalog, scenarioId = null) {
  const scenario = scenarioById(catalog, scenarioId);
  const research = researchForScenario(baseWorld.research, catalog, scenario);
  const warnings = warningsForScenario(baseWorld.warnings, catalog, scenario, research);
  const advanced = finaleForScenario(baseWorld, catalog, scenario, research, warnings);
  const world = {
    ...advanced,
    clock: {
      ...advanced.clock,
      tick: scenario.targetTick,
      accumulatorMicroseconds: 0
    },
    finale: {
      ...advanced.finale,
      review: { active: true, scenarioId: scenario.id }
    }
  };
  return {
    ...world,
    clock: setClockPaused(world.clock, scenario.paused === true)
  };
}

export function resetFinaleReviewWorld(world, catalog) {
  const scenarioId = world.finale?.review?.scenarioId ?? catalog.defaultScenarioId;
  return createFinaleReviewWorld(world, catalog, scenarioId);
}
