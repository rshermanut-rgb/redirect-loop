import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  RESEARCH_EVENT_TYPES,
  RESEARCH_STATUSES,
  advanceResearchTick,
  createResearchState,
  normalizeResearchData,
  researchResponseTick,
  resetResearchState
} from "../src/simulation/research.js";

const researchData = JSON.parse(await readFile("data/research.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function completion(completedTick, overrides = {}) {
  return {
    contractId: "foundry-plates-01",
    eventType: "TRADE_CONTRACT_COMPLETED",
    eventId: "trade-event-004",
    completedTick,
    ...overrides
  };
}

test("research data fixes the one Meridian post-trade response and nothing broader", () => {
  assert.deepEqual(normalizeResearchData(researchData), researchData);
  assert.deepEqual(researchData, {
    faction: { ownerId: "MERIDIAN", displayName: "Meridian Research Directorate" },
    initialStatus: "MONITORING",
    anomalyResponse: {
      sourceContractId: "foundry-plates-01",
      sourceEventType: "TRADE_CONTRACT_COMPLETED",
      minimumTick: 3600,
      delayAfterTradeTicks: 20,
      nextStatus: "UNUSUAL_READING",
      eventType: "MERIDIAN_ANOMALY_DETECTED"
    }
  });
  const wrongOwner = clone(researchData);
  wrongOwner.faction.ownerId = "FOUNDRY";
  assert.throws(() => normalizeResearchData(wrongOwner), /owner MERIDIAN/i);
  const wrongTiming = clone(researchData);
  wrongTiming.anomalyResponse.minimumTick = 3599;
  assert.throws(() => normalizeResearchData(wrongTiming), /tick 3600/i);
});

test("initial research state is deterministic MONITORING with an empty event sequence", () => {
  const state = createResearchState(researchData);
  assert.equal(state.ownerId, "MERIDIAN");
  assert.equal(state.displayName, "Meridian Research Directorate");
  assert.equal(state.status, RESEARCH_STATUSES.MONITORING);
  assert.equal(state.tick, 0);
  assert.equal(state.sourceTradeCompletion, null);
  assert.equal(state.scheduledResponseTick, null);
  assert.equal(state.detectedTick, null);
  assert.deepEqual(state.eventLog, []);
  assert.equal(state.nextEventSequence, 1);
});

test("research remains MONITORING forever without the canonical completed trade", () => {
  const state = advanceResearchTick(createResearchState(researchData), { tick: 9000 });
  assert.equal(state.status, RESEARCH_STATUSES.MONITORING);
  assert.equal(state.scheduledResponseTick, null);
  assert.deepEqual(state.eventLog, []);
});

test("an early trade schedules one anomaly at absolute tick 3600", () => {
  let state = advanceResearchTick(createResearchState(researchData), {
    tick: 3000,
    tradeCompletion: completion(3000)
  });
  assert.equal(researchResponseTick(state, 3000), 3600);
  assert.equal(state.scheduledResponseTick, 3600);
  state = advanceResearchTick(state, { tick: 3599 });
  assert.equal(state.status, RESEARCH_STATUSES.MONITORING);
  state = advanceResearchTick(state, { tick: 3600 });
  assert.equal(state.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.equal(state.detectedTick, 3600);
  assert.deepEqual(state.eventLog, [{
    id: "research-event-001",
    tick: 3600,
    factionId: "MERIDIAN",
    type: RESEARCH_EVENT_TYPES.ANOMALY_DETECTED,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "trade-event-004",
    sourceTradeCompletedTick: 3000
  }]);
  assert.equal(state.nextEventSequence, 2);
  state = advanceResearchTick(state, { tick: 10000, tradeCompletion: completion(3000) });
  assert.equal(state.eventLog.length, 1);
  assert.equal(state.nextEventSequence, 2);
});

test("a late trade waits exactly twenty ticks after its completion", () => {
  let state = advanceResearchTick(createResearchState(researchData), {
    tick: 3590,
    tradeCompletion: completion(3590)
  });
  assert.equal(state.scheduledResponseTick, 3610);
  state = advanceResearchTick(state, { tick: 3609 });
  assert.equal(state.status, RESEARCH_STATUSES.MONITORING);
  state = advanceResearchTick(state, { tick: 3610 });
  assert.equal(state.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.equal(state.eventLog[0].tick, 3610);
});

test("research rejects changing or non-canonical completion input", () => {
  const state = advanceResearchTick(createResearchState(researchData), {
    tick: 100,
    tradeCompletion: completion(100)
  });
  assert.throws(() => advanceResearchTick(state, {
    tick: 101,
    tradeCompletion: completion(101)
  }), /cannot change/i);
  assert.throws(() => advanceResearchTick(createResearchState(researchData), {
    tick: 1,
    tradeCompletion: completion(1, { contractId: "other" })
  }), /non-canonical/i);
  assert.throws(() => advanceResearchTick(createResearchState(researchData), {
    tick: 1,
    tradeCompletion: completion(2)
  }), /future tick/i);
  assert.throws(() => advanceResearchTick(state, { tick: 99 }), /monotonic/i);
});

test("research reset restores the exact MONITORING state and deterministic IDs", () => {
  const detected = advanceResearchTick(createResearchState(researchData), {
    tick: 4000,
    tradeCompletion: completion(3000)
  });
  assert.equal(detected.status, RESEARCH_STATUSES.UNUSUAL_READING);
  assert.deepEqual(resetResearchState(detected), createResearchState(researchData));
});

test("research core has no browser, rendering, audio, wall-clock, or deferred-system dependency", async () => {
  const source = await readFile("src/simulation/research.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /asteroid|countdown|destruction|time.?loop|persuasion/i);
});
