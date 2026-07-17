import { setSimulationPaused } from "./building-placement.js";
import { advanceResearchTick, resetResearchState } from "./research.js";
import { advanceWarningsTick, resetWarningsState } from "./warnings.js";

const SOURCE_TRADE_EVENT_TYPE = "TRADE_CONTRACT_COMPLETED";

function scenarioById(catalog, scenarioId) {
  const requestedId = scenarioId ?? catalog?.defaultScenarioId;
  const scenario = catalog?.scenarios?.find((entry) => entry.id === requestedId) ?? null;
  if (!scenario) throw new Error(`Unknown Warnings review scenario: ${requestedId}.`);
  return scenario;
}

function reviewTradeCompletion(catalog) {
  return {
    contractId: catalog.source.sourceContractId,
    eventType: SOURCE_TRADE_EVENT_TYPE,
    eventId: catalog.source.sourceTradeEventId,
    completedTick: catalog.source.sourceTradeCompletedTick
  };
}

function researchForScenario(initialResearch, catalog, scenario) {
  let research = resetResearchState(initialResearch);
  if (!scenario.includeResearchDetection) return research;

  const completion = reviewTradeCompletion(catalog);
  research = advanceResearchTick(research, {
    tick: completion.completedTick,
    tradeCompletion: completion
  });
  research = advanceResearchTick(research, {
    tick: catalog.source.detectedTick,
    tradeCompletion: completion
  });
  if (research.tick < scenario.targetTick) {
    research = advanceResearchTick(research, {
      tick: scenario.targetTick,
      tradeCompletion: completion
    });
  }

  const event = research.eventLog[0];
  if (research.ownerId !== catalog.source.factionId ||
      research.status !== catalog.source.status ||
      research.detectedTick !== catalog.source.detectedTick ||
      research.eventLog.length !== 1 || event?.type !== catalog.source.eventType ||
      event.id !== catalog.source.eventId ||
      event.sourceContractId !== catalog.source.sourceContractId ||
      event.sourceTradeEventId !== catalog.source.sourceTradeEventId ||
      event.sourceTradeCompletedTick !== catalog.source.sourceTradeCompletedTick) {
    throw new Error(`Warnings review could not create the canonical Research source: ${scenario.id}.`);
  }
  return research;
}

function detectionFromResearch(research) {
  const event = research.eventLog[0];
  if (!event) return null;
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
  const detection = scenario.includeResearchDetection ? detectionFromResearch(research) : null;
  if (detection) {
    warnings = advanceWarningsTick(warnings, {
      tick: detection.detectedTick,
      researchDetection: detection
    });
  }
  if (warnings.tick < scenario.targetTick) {
    warnings = advanceWarningsTick(warnings, {
      tick: scenario.targetTick,
      researchDetection: detection
    });
  }
  if (scenario.reset) warnings = resetWarningsState(warnings);

  const eventTypes = warnings.eventLog.map((event) => event.type);
  const expectedStartTick = catalog.stages[0].tick;
  if (warnings.status !== scenario.expectedStatus ||
      warnings.currentStageId !== scenario.expectedStageId ||
      warnings.scheduledStartTick !== expectedStartTick ||
      JSON.stringify(eventTypes) !== JSON.stringify(scenario.expectedEventTypes)) {
    throw new Error(`Warnings review scenario did not reach its authored state: ${scenario.id}.`);
  }
  return warnings;
}

export function createWarningsReviewWorld(baseWorld, catalog, scenarioId = null) {
  const scenario = scenarioById(catalog, scenarioId);
  let research = researchForScenario(baseWorld.research, catalog, scenario);
  let warnings = warningsForScenario(baseWorld.warnings, catalog, scenario, research);
  if (scenario.reset) research = resetResearchState(research);
  warnings = {
    ...warnings,
    review: { active: true, scenarioId: scenario.id }
  };
  const world = {
    ...baseWorld,
    clock: {
      ...baseWorld.clock,
      tick: scenario.targetTick,
      accumulatorMicroseconds: 0
    },
    research,
    warnings
  };
  return setSimulationPaused(world, scenario.paused === true);
}

export function resetWarningsReviewWorld(world, catalog) {
  const scenarioId = world.warnings?.review?.scenarioId ?? catalog.defaultScenarioId;
  return createWarningsReviewWorld(world, catalog, scenarioId);
}
