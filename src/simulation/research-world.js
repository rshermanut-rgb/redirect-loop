import { OWNER_IDS } from "./owners.js";
import {
  TRADE_EVENT_TYPES,
  TRADE_STATUSES
} from "./trade.js";
import {
  advanceResearchTick,
  createResearchState,
  resetResearchState
} from "./research.js";

const CONTRACT_ID = "foundry-plates-01";

function canonicalTradeCompletion(world) {
  const trade = world.trade;
  if (!trade || trade.status !== TRADE_STATUSES.COMPLETED ||
      trade.contract?.id !== CONTRACT_ID || trade.completionCount !== 1 ||
      !Number.isInteger(trade.completedTick) || trade.completedTick < 0) {
    return null;
  }
  const matchingEvents = (trade.eventLog ?? []).filter((event) =>
    event.type === TRADE_EVENT_TYPES.CONTRACT_COMPLETED &&
    event.contractId === CONTRACT_ID && event.factionId === OWNER_IDS.FOUNDRY &&
    event.tick === trade.completedTick
  );
  if (matchingEvents.length !== 1) return null;
  const event = matchingEvents[0];
  return {
    contractId: event.contractId,
    eventType: event.type,
    eventId: event.id,
    completedTick: trade.completedTick
  };
}

export function createResearchWorld(world, researchData) {
  if (!researchData) return world;
  const withResearch = { ...world, research: createResearchState(researchData) };
  return advanceResearchWorldTick(withResearch, world.clock?.tick ?? 0);
}

export function advanceResearchWorldTick(world, tick = world.clock?.tick ?? world.research?.tick ?? 0) {
  if (!world.research) return world;
  const research = advanceResearchTick(world.research, {
    tick,
    tradeCompletion: canonicalTradeCompletion(world)
  });
  return research === world.research ? world : { ...world, research };
}

export function resetResearchWorld(world) {
  if (!world.research) return world;
  return { ...world, research: resetResearchState(world.research) };
}
