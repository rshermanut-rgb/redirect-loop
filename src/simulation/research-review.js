import { setSimulationPaused, resetSessionPlacements } from "./building-placement.js";
import { advanceResearchTick, resetResearchState } from "./research.js";

const REVIEW_TRADE_EVENT_ID = "research-review-trade-complete-001";

function scenarioById(catalog, scenarioId) {
  const requestedId = scenarioId ?? catalog?.defaultScenarioId;
  const scenario = catalog?.scenarios?.find((entry) => entry.id === requestedId) ?? null;
  if (!scenario) throw new Error(`Unknown Research review scenario: ${requestedId}.`);
  return scenario;
}

function reviewTradeCompletion(scenario) {
  if (scenario.tradeCompletedTick === null) return null;
  return {
    contractId: "foundry-plates-01",
    eventType: "TRADE_CONTRACT_COMPLETED",
    eventId: REVIEW_TRADE_EVENT_ID,
    completedTick: scenario.tradeCompletedTick
  };
}

function researchForScenario(initialResearch, scenario) {
  let research = resetResearchState(initialResearch);
  const completion = reviewTradeCompletion(scenario);
  if (completion) {
    research = advanceResearchTick(research, {
      tick: completion.completedTick,
      tradeCompletion: completion
    });
  }
  if (research.tick < scenario.targetTick) {
    research = advanceResearchTick(research, {
      tick: scenario.targetTick,
      tradeCompletion: completion
    });
  }
  if (research.status !== scenario.expectedStatus ||
      research.scheduledResponseTick !== scenario.expectedResponseTick) {
    throw new Error(`Research review scenario did not reach its authored state: ${scenario.id}.`);
  }
  const eventTypes = research.eventLog.map((event) => event.type);
  if (JSON.stringify(eventTypes) !== JSON.stringify(scenario.expectedEventTypes)) {
    throw new Error(`Research review scenario emitted an unexpected event: ${scenario.id}.`);
  }
  return research;
}

export function createResearchReviewWorld(baseWorld, catalog, scenarioId = null) {
  const scenario = scenarioById(catalog, scenarioId);
  let world = resetSessionPlacements(baseWorld);
  let research = researchForScenario(world.research, scenario);
  if (scenario.reset) research = resetResearchState(research);
  research = {
    ...research,
    review: { active: true, scenarioId: scenario.id }
  };
  world = {
    ...world,
    clock: {
      ...world.clock,
      tick: scenario.targetTick,
      accumulatorMicroseconds: 0
    },
    research
  };
  return setSimulationPaused(world, scenario.paused === true);
}

export function resetResearchReviewWorld(world, catalog) {
  const scenarioId = world.research?.review?.scenarioId ?? catalog.defaultScenarioId;
  return createResearchReviewWorld(resetSessionPlacements(world), catalog, scenarioId);
}
