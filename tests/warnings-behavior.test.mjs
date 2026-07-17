import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  WARNING_EVENT_TYPES,
  WARNING_STAGE_IDS,
  WARNING_STATUSES,
  advanceWarningsTick,
  createWarningsState,
  normalizeWarningsData,
  resetWarningsState,
  warningStartTick
} from "../src/simulation/warnings.js";

const warningsData = JSON.parse(await readFile("data/warnings.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function detection(detectedTick, overrides = {}) {
  return {
    factionId: "MERIDIAN",
    status: "UNUSUAL_READING",
    eventType: "MERIDIAN_ANOMALY_DETECTED",
    eventId: "research-event-001",
    detectedTick,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "trade-event-004",
    sourceTradeCompletedTick: 3000,
    ...overrides
  };
}

test("warning data fixes the approved four-stage schedule", () => {
  assert.deepEqual(normalizeWarningsData(warningsData), warningsData);
  assert.deepEqual(warningsData.stages.map(({ id, offsetTicks, eventType }) =>
    [id, offsetTicks, eventType]), [
    [WARNING_STAGE_IDS.SENSOR_PULSE, 0, WARNING_EVENT_TYPES.SENSOR_PULSE],
    [WARNING_STAGE_IDS.SKY_SHIFT, 150, WARNING_EVENT_TYPES.SKY_SHIFT],
    [WARNING_STAGE_IDS.SHADOW_PASS, 300, WARNING_EVENT_TYPES.SHADOW_PASS],
    [WARNING_STAGE_IDS.SIGNAL_BREAKUP, 450, WARNING_EVENT_TYPES.SIGNAL_BREAKUP]
  ]);

  const wrongStart = clone(warningsData);
  wrongStart.schedule.minimumStartTick = 4199;
  assert.throws(() => normalizeWarningsData(wrongStart), /tick 4200/i);
  const extraStage = clone(warningsData);
  extraStage.stages.push({ id: "EXTRA", offsetTicks: 600, eventType: "EXTRA" });
  assert.throws(() => normalizeWarningsData(extraStage), /exactly four/i);
});

test("warning state begins in exact deterministic CALM state", () => {
  const state = createWarningsState(warningsData);
  assert.equal(state.ownerId, "MERIDIAN");
  assert.equal(state.status, WARNING_STATUSES.CALM);
  assert.equal(state.tick, 0);
  assert.equal(state.sourceResearchDetection, null);
  assert.equal(state.sourceDeadlineTick, null);
  assert.equal(state.scheduledStartTick, 4200);
  assert.equal(state.currentStageId, null);
  assert.deepEqual(state.completedStageIds, []);
  assert.deepEqual(state.eventLog, []);
  assert.equal(state.nextEventSequence, 1);
});

test("the strict release deadline emits all warnings without auto-completing Research", () => {
  const state = advanceWarningsTick(createWarningsState(warningsData), { tick: 9000 });
  assert.equal(state.status, WARNING_STATUSES.SIGNAL_BREAKUP);
  assert.equal(state.sourceResearchDetection, null);
  assert.equal(state.sourceDeadlineTick, 4200);
  assert.equal(state.scheduledStartTick, 4200);
  assert.deepEqual(state.eventLog.map((event) => event.tick), [4200, 4350, 4500, 4650]);
  assert.ok(state.eventLog.every((event) => event.sourceDeadlineTick === 4200));
  assert.ok(state.eventLog.every((event) => event.sourceResearchEventId === undefined));
});

test("the strict release schedule stays at tick 4200 for early or late detection", () => {
  const state = createWarningsState(warningsData);
  assert.equal(warningStartTick(state, 3600), 4200);
  assert.equal(warningStartTick(state, 4190), 4200);
  assert.equal(warningStartTick(state, 4200), 4200);
  assert.equal(warningStartTick(state, 4201), 4200);

  const early = advanceWarningsTick(state, {
    tick: 3600,
    researchDetection: detection(3600)
  });
  assert.equal(early.scheduledStartTick, 4200);
  assert.equal(early.status, WARNING_STATUSES.CALM);

  const late = advanceWarningsTick(createWarningsState(warningsData), {
    tick: 4201,
    researchDetection: detection(4201, { sourceTradeCompletedTick: 4000 })
  });
  assert.equal(late.scheduledStartTick, 4200);
  assert.equal(late.sourceResearchDetection, null);
  assert.equal(late.sourceDeadlineTick, 4200);
  assert.equal(late.eventLog[0].tick, 4200);
});

test("each stage emits exactly once at its authored tick with complete provenance", () => {
  let state = advanceWarningsTick(createWarningsState(warningsData), {
    tick: 3600,
    researchDetection: detection(3600)
  });
  const expected = [
    [4200, WARNING_STAGE_IDS.SENSOR_PULSE, WARNING_EVENT_TYPES.SENSOR_PULSE],
    [4350, WARNING_STAGE_IDS.SKY_SHIFT, WARNING_EVENT_TYPES.SKY_SHIFT],
    [4500, WARNING_STAGE_IDS.SHADOW_PASS, WARNING_EVENT_TYPES.SHADOW_PASS],
    [4650, WARNING_STAGE_IDS.SIGNAL_BREAKUP, WARNING_EVENT_TYPES.SIGNAL_BREAKUP]
  ];

  for (let index = 0; index < expected.length; index += 1) {
    const [tick, stageId, eventType] = expected[index];
    state = advanceWarningsTick(state, { tick: tick - 1 });
    assert.equal(state.eventLog.length, index);
    state = advanceWarningsTick(state, { tick });
    assert.equal(state.status, stageId);
    assert.equal(state.currentStageId, stageId);
    assert.equal(state.eventLog.length, index + 1);
    assert.deepEqual(state.eventLog[index], {
      id: `warning-event-${String(index + 1).padStart(3, "0")}`,
      tick,
      type: eventType,
      stageId,
      factionId: "MERIDIAN",
      sourceResearchEventId: "research-event-001",
      sourceResearchDetectedTick: 3600,
      sourceContractId: "foundry-plates-01",
      sourceTradeEventId: "trade-event-004",
      sourceTradeCompletedTick: 3000
    });
  }

  const repeated = advanceWarningsTick(state, {
    tick: 9000,
    researchDetection: detection(3600)
  });
  assert.equal(repeated.eventLog.length, 4);
  assert.equal(repeated.nextEventSequence, 5);
});

test("a large tick jump deterministically processes every missed stage in order", () => {
  const state = advanceWarningsTick(createWarningsState(warningsData), {
    tick: 9000,
    researchDetection: detection(3600)
  });
  assert.deepEqual(state.completedStageIds, [
    WARNING_STAGE_IDS.SENSOR_PULSE,
    WARNING_STAGE_IDS.SKY_SHIFT,
    WARNING_STAGE_IDS.SHADOW_PASS,
    WARNING_STAGE_IDS.SIGNAL_BREAKUP
  ]);
  assert.deepEqual(state.eventLog.map((event) => event.tick), [4200, 4350, 4500, 4650]);
  assert.equal(state.status, WARNING_STATUSES.SIGNAL_BREAKUP);
});

test("warning core rejects malformed, future, changing, and non-monotonic source input", () => {
  const initial = createWarningsState(warningsData);
  assert.throws(() => advanceWarningsTick(initial, {
    tick: 3600,
    researchDetection: detection(3600, { factionId: "FOUNDRY" })
  }), /non-canonical/i);
  assert.throws(() => advanceWarningsTick(initial, {
    tick: 3599,
    researchDetection: detection(3600)
  }), /future tick/i);
  const observed = advanceWarningsTick(initial, {
    tick: 3600,
    researchDetection: detection(3600)
  });
  assert.throws(() => advanceWarningsTick(observed, {
    tick: 3601,
    researchDetection: detection(3601)
  }), /cannot change/i);
  assert.throws(() => advanceWarningsTick(observed, { tick: 3599 }), /monotonic/i);
});

test("warning reset restores the exact initial state and event sequence", () => {
  const advanced = advanceWarningsTick(createWarningsState(warningsData), {
    tick: 9000,
    researchDetection: detection(3600)
  });
  assert.deepEqual(resetWarningsState(advanced), createWarningsState(warningsData));
});

test("warning core has no browser, rendering, audio, wall-clock, or later-system dependency", async () => {
  const source = await readFile("src/simulation/warnings.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|canvas|getContext|render|audio|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(source, /impactTick|countdown|asteroid|destruction|time.?loop|persuasion/i);
});
