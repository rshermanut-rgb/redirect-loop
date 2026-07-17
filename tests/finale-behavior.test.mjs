import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  FINALE_EVENT_TYPES,
  FINALE_STAGE_IDS,
  FINALE_STATUSES,
  advanceFinaleTick,
  createFinaleState,
  finaleGameplayStopped,
  finaleTerminal,
  normalizeFinaleData,
  resetFinaleState
} from "../src/simulation/finale.js";

const finaleData = JSON.parse(await readFile("data/finale.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

const sequence = Object.freeze([
  [FINALE_STAGE_IDS.ASTEROID_VISIBLE, 4660, FINALE_EVENT_TYPES.ASTEROID_VISIBLE],
  [FINALE_STAGE_IDS.INCOMING_CONFIRMED, 4680, FINALE_EVENT_TYPES.INCOMING_CONFIRMED],
  [FINALE_STAGE_IDS.SYSTEM_FAILURE, 4700, FINALE_EVENT_TYPES.SYSTEM_FAILURE],
  [FINALE_STAGE_IDS.NEAR_IMPACT, 4715, FINALE_EVENT_TYPES.NEAR_IMPACT],
  [FINALE_STAGE_IDS.IMPACT, 4720, FINALE_EVENT_TYPES.IMPACT],
  [FINALE_STAGE_IDS.DESTROYED, 4724, FINALE_EVENT_TYPES.DESTROYED],
  [FINALE_STAGE_IDS.ENDING, 4730, FINALE_EVENT_TYPES.ENDING]
]);

function warningSignal(overrides = {}) {
  return {
    factionId: "MERIDIAN",
    status: "SIGNAL_BREAKUP",
    stageId: "SIGNAL_BREAKUP",
    eventType: "WARNING_SIGNAL_BREAKUP",
    eventId: "warning-event-004",
    eventTick: 4650,
    sourceResearchEventId: "research-event-001",
    sourceResearchDetectedTick: 3600,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "trade-event-004",
    sourceTradeCompletedTick: 3000,
    ...overrides
  };
}

test("finale data fixes the exact approved seven-stage release schedule", () => {
  assert.deepEqual(normalizeFinaleData(finaleData), finaleData);
  assert.deepEqual(finaleData.stages.map(({ id, tick, eventType }) => [id, tick, eventType]), sequence);

  const wrongSource = clone(finaleData);
  wrongSource.sourceWarning.eventTick = 4651;
  assert.throws(() => normalizeFinaleData(wrongSource), /tick-4650/i);
  const extraStage = clone(finaleData);
  extraStage.stages.push({ id: "REWIND", tick: 4740, eventType: "FINALE_REWIND" });
  assert.throws(() => normalizeFinaleData(extraStage), /exactly seven/i);
  const wrongBoundary = clone(finaleData);
  wrongBoundary.stages[4].tick = 4721;
  assert.throws(() => normalizeFinaleData(wrongBoundary), /approved sequence/i);
});

test("finale begins in an exact deterministic dormant state", () => {
  const state = createFinaleState(finaleData);
  assert.equal(state.status, FINALE_STATUSES.DORMANT);
  assert.equal(state.tick, 0);
  assert.equal(state.sourceWarningEvent, null);
  assert.equal(state.currentStageId, null);
  assert.deepEqual(state.completedStageIds, []);
  assert.equal(state.gameplayStoppedTick, null);
  assert.equal(state.destroyedTick, null);
  assert.equal(state.endingTick, null);
  assert.equal(state.terminal, false);
  assert.deepEqual(state.eventLog, []);
  assert.equal(state.nextEventSequence, 1);
});

test("finale remains dormant indefinitely without the exact warning source", () => {
  const state = advanceFinaleTick(createFinaleState(finaleData), { tick: 9000 });
  assert.equal(state.tick, 9000);
  assert.equal(state.status, FINALE_STATUSES.DORMANT);
  assert.deepEqual(state.eventLog, []);
  assert.equal(finaleGameplayStopped(state), false);
});

test("each finale stage emits once at its exact boundary with full warning provenance", () => {
  let state = advanceFinaleTick(createFinaleState(finaleData), {
    tick: 4650,
    warningSignal: warningSignal()
  });
  assert.equal(state.status, FINALE_STATUSES.DORMANT);
  assert.deepEqual(state.sourceWarningEvent, warningSignal());

  for (let index = 0; index < sequence.length; index += 1) {
    const [stageId, tick, eventType] = sequence[index];
    state = advanceFinaleTick(state, { tick: tick - 1 });
    assert.equal(state.eventLog.length, index);
    state = advanceFinaleTick(state, { tick, warningSignal: warningSignal() });
    assert.equal(state.status, stageId);
    assert.equal(state.currentStageId, stageId);
    assert.equal(state.eventLog.length, index + 1);
    assert.deepEqual(state.eventLog[index], {
      id: `finale-event-${String(index + 1).padStart(3, "0")}`,
      tick,
      type: eventType,
      stageId,
      sourceWarningEventId: "warning-event-004",
      sourceWarningEventType: "WARNING_SIGNAL_BREAKUP",
      sourceWarningEventTick: 4650,
      sourceWarningStageId: "SIGNAL_BREAKUP",
      sourceWarningFactionId: "MERIDIAN",
      sourceResearchEventId: "research-event-001",
      sourceResearchDetectedTick: 3600,
      sourceContractId: "foundry-plates-01",
      sourceTradeEventId: "trade-event-004",
      sourceTradeCompletedTick: 3000
    });
    const repeated = advanceFinaleTick(state, { tick, warningSignal: warningSignal() });
    assert.deepEqual(repeated.eventLog, state.eventLog);
    assert.equal(repeated.nextEventSequence, index + 2);
    state = repeated;
  }

  assert.equal(state.gameplayStoppedTick, 4720);
  assert.equal(state.destroyedTick, 4724);
  assert.equal(state.endingTick, 4730);
  assert.equal(finaleGameplayStopped(state), true);
  assert.equal(finaleTerminal(state), true);
});

test("a missed-stage jump catches up in order and clamps permanently at ENDING", () => {
  const state = advanceFinaleTick(createFinaleState(finaleData), {
    tick: 9000,
    warningSignal: warningSignal()
  });
  assert.equal(state.tick, 4730);
  assert.deepEqual(state.completedStageIds, sequence.map(([stageId]) => stageId));
  assert.deepEqual(state.eventLog.map(({ tick }) => tick), sequence.map(([, tick]) => tick));
  assert.equal(state.status, FINALE_STATUSES.ENDING);
  assert.equal(state.terminal, true);

  const afterTerminal = advanceFinaleTick(state, { tick: 20000 });
  assert.equal(afterTerminal, state, "terminal finale is an exact no-op");
});

test("finale rejects malformed, future, changing, late, and non-monotonic prerequisites", () => {
  const initial = createFinaleState(finaleData);
  for (const overrides of [
    { factionId: "FOUNDRY" },
    { status: "SHADOW_PASS" },
    { eventType: "WARNING_SHADOW_PASS" },
    { eventTick: 4649 },
    { sourceContractId: "other" },
    { sourceTradeCompletedTick: 3700 }
  ]) {
    assert.throws(() => advanceFinaleTick(initial, {
      tick: 4650,
      warningSignal: warningSignal(overrides)
    }), /canonical|provenance|chronologically/i);
  }
  assert.throws(() => advanceFinaleTick(initial, {
    tick: 4649,
    warningSignal: warningSignal()
  }), /future tick/i);

  const observed = advanceFinaleTick(initial, { tick: 4650, warningSignal: warningSignal() });
  assert.throws(() => advanceFinaleTick(observed, {
    tick: 4651,
    warningSignal: warningSignal({ eventId: "warning-event-other" })
  }), /cannot change/i);
  assert.throws(() => advanceFinaleTick(observed, { tick: 4649 }), /monotonic/i);

  const missed = advanceFinaleTick(createFinaleState(finaleData), { tick: 9000 });
  assert.throws(() => advanceFinaleTick(missed, {
    tick: 9000,
    warningSignal: warningSignal()
  }), /ending boundary/i);
});

test("finale reset restores the exact tick-zero state and deterministic IDs", () => {
  const advanced = advanceFinaleTick(createFinaleState(finaleData), {
    tick: 4730,
    warningSignal: warningSignal()
  });
  assert.deepEqual(resetFinaleState(advanced), createFinaleState(finaleData));
});

test("finale core has no browser, rendering, audio, wall-time, or later-loop dependency", async () => {
  const source = await readFile("src/simulation/finale.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /retained.?knowledge|foreknowledge|trust|persuasion|planetary.?defense|second.?loop/i);
});
