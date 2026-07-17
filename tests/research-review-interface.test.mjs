import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createResearchReviewInput } from "../src/input/research-review-input.js";
import {
  getResearchReviewScenario,
  parseResearchReviewRequest,
  reduceResearchReviewState
} from "../src/review/research-review-state.js";

const scenarioIds = Object.freeze([
  "monitoring",
  "waiting-for-trade",
  "scheduled-response",
  "unusual-reading",
  "paused-before-detection",
  "late-trade-response",
  "reset"
]);

const catalog = JSON.parse(await readFile("data/research-review.json", "utf8"));
const clone = (value) => JSON.parse(JSON.stringify(value));

function fakeCanvas() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const entries = listeners.get(type) ?? [];
      entries.push(listener);
      listeners.set(type, entries);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== listener));
    },
    emit(type, fields = {}) {
      const event = {
        code: "",
        shiftKey: false,
        defaultPrevented: false,
        propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.propagationStopped = true; },
        ...fields
      };
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
      return event;
    }
  };
}

test("research review catalog preserves the exact seven-case schedule contract", () => {
  assert.equal(catalog.defaultScenarioId, "monitoring");
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.id), scenarioIds);
  assert.deepEqual(catalog.schedule, {
    earliestTick: 3600,
    delayAfterPrerequisiteTicks: 20,
    prerequisiteEventType: "TRADE_CONTRACT_COMPLETED",
    detectionEventType: "MERIDIAN_ANOMALY_DETECTED",
    initialStatus: "MONITORING",
    detectedStatus: "UNUSUAL_READING"
  });

  for (const scenario of catalog.scenarios) {
    assert.ok(Number.isInteger(scenario.targetTick) && scenario.targetTick >= 0,
      `${scenario.id} target tick`);
    assert.ok(scenario.tradeCompletedTick === null ||
      (Number.isInteger(scenario.tradeCompletedTick) && scenario.tradeCompletedTick >= 0 &&
        scenario.tradeCompletedTick <= scenario.targetTick), `${scenario.id} trade completion tick`);
    assert.ok(["MONITORING", "UNUSUAL_READING"].includes(scenario.expectedStatus),
      `${scenario.id} expected status`);
    assert.ok(scenario.expectedResponseTick === null ||
      (Number.isInteger(scenario.expectedResponseTick) && scenario.expectedResponseTick >= 0),
    `${scenario.id} expected response tick`);
    assert.equal(typeof scenario.expectedWaitingForTrade, "boolean", `${scenario.id} waiting flag`);
    assert.ok(Array.isArray(scenario.expectedEventTypes), `${scenario.id} event types`);
    assert.equal(typeof scenario.paused, "boolean", `${scenario.id} paused`);
    assert.equal(typeof scenario.reset, "boolean", `${scenario.id} reset`);
  }
});

test("research review fixtures encode early, missing, paused, late, detected, and reset timing", () => {
  const byId = Object.fromEntries(catalog.scenarios.map((scenario) => [scenario.id, scenario]));
  const responseTick = (tradeCompletedTick) => Math.max(
    catalog.schedule.earliestTick,
    tradeCompletedTick + catalog.schedule.delayAfterPrerequisiteTicks
  );

  assert.equal(byId["waiting-for-trade"].expectedWaitingForTrade, true);
  assert.equal(byId["waiting-for-trade"].tradeCompletedTick, null);
  assert.equal(byId["waiting-for-trade"].targetTick, catalog.schedule.earliestTick);

  for (const id of ["scheduled-response", "unusual-reading", "paused-before-detection", "late-trade-response"]) {
    assert.equal(byId[id].expectedResponseTick, responseTick(byId[id].tradeCompletedTick), id);
  }
  assert.ok(byId["scheduled-response"].targetTick < byId["scheduled-response"].expectedResponseTick);
  assert.equal(byId["paused-before-detection"].targetTick,
    byId["paused-before-detection"].expectedResponseTick - 1);
  assert.equal(byId["paused-before-detection"].paused, true);
  assert.ok(byId["late-trade-response"].tradeCompletedTick > catalog.schedule.earliestTick);

  for (const id of ["unusual-reading", "late-trade-response"]) {
    assert.equal(byId[id].targetTick, byId[id].expectedResponseTick, id);
    assert.equal(byId[id].expectedStatus, catalog.schedule.detectedStatus, id);
    assert.deepEqual(byId[id].expectedEventTypes, [catalog.schedule.detectionEventType], id);
    assert.equal(byId[id].paused, true, `${id} stays frozen for visual review`);
  }
  assert.equal(byId.reset.reset, true);
  assert.equal(byId.reset.targetTick, 0);
  assert.equal(byId.reset.expectedStatus, catalog.schedule.initialStatus);
  assert.deepEqual(byId.reset.expectedEventTypes, []);
});

test("research review routing requires debug and falls back to monitoring", () => {
  assert.deepEqual(
    parseResearchReviewRequest(
      new URLSearchParams("review=research&case=unusual-reading"),
      catalog
    ),
    { active: false, scenarioId: "unusual-reading" }
  );
  const active = parseResearchReviewRequest(
    new URLSearchParams("debug=1&review=research&case=unusual-reading"),
    catalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "unusual-reading" });
  assert.equal(getResearchReviewScenario(catalog, active)?.id, "unusual-reading");
  assert.equal(getResearchReviewScenario(catalog, { ...active, active: false }), null);
  assert.deepEqual(
    parseResearchReviewRequest(new URLSearchParams("debug=1&review=research&case=unknown"), catalog),
    { active: true, scenarioId: "monitoring" }
  );
  assert.deepEqual(
    parseResearchReviewRequest(new URLSearchParams("debug=1&review=trade&case=unusual-reading"), catalog),
    { active: false, scenarioId: "unusual-reading" }
  );
});

test("research review reducer cycles purely and stays inside review mode", () => {
  const before = clone(catalog);
  const start = { active: true, scenarioId: "monitoring" };
  assert.equal(reduceResearchReviewState(start, {
    type: "NEXT_RESEARCH_REVIEW_SCENARIO"
  }, catalog).scenarioId, "waiting-for-trade");
  assert.equal(reduceResearchReviewState(start, {
    type: "PREVIOUS_RESEARCH_REVIEW_SCENARIO"
  }, catalog).scenarioId, "reset");
  const end = { active: true, scenarioId: "reset" };
  assert.equal(reduceResearchReviewState(end, {
    type: "NEXT_RESEARCH_REVIEW_SCENARIO"
  }, catalog).scenarioId, "monitoring");
  assert.equal(reduceResearchReviewState(start, {
    type: "SET_RESEARCH_REVIEW_SCENARIO",
    scenarioId: "late-trade-response"
  }, catalog).scenarioId, "late-trade-response");
  assert.equal(reduceResearchReviewState(start, {
    type: "SET_RESEARCH_REVIEW_SCENARIO",
    scenarioId: "unknown"
  }, catalog).scenarioId, "monitoring");
  assert.deepEqual(reduceResearchReviewState({ ...start, active: false }, {
    type: "NEXT_RESEARCH_REVIEW_SCENARIO"
  }, catalog), { ...start, active: false });
  assert.deepEqual(catalog, before, "research review reducer mutated authored data");
});

test("research review input consumes bracket cycling and Shift+R only while active", () => {
  const canvas = fakeCanvas();
  const calls = [];
  let active = false;
  const input = createResearchReviewInput({
    canvas,
    isActive: () => active,
    changeScenario: (direction) => calls.push(direction),
    resetScenario: () => calls.push("reset")
  });

  assert.equal(canvas.emit("keydown", { code: "BracketRight" }).defaultPrevented, false);
  active = true;
  const next = canvas.emit("keydown", { code: "BracketRight" });
  assert.equal(next.defaultPrevented, true);
  assert.equal(next.propagationStopped, true);
  canvas.emit("keydown", { code: "BracketLeft" });
  canvas.emit("keydown", { code: "KeyR", shiftKey: true });
  assert.equal(canvas.emit("keydown", { code: "KeyR", shiftKey: false }).defaultPrevented, false);
  assert.deepEqual(calls, [1, -1, "reset"]);

  input.destroy();
  canvas.emit("keydown", { code: "BracketRight" });
  assert.deepEqual(calls, [1, -1, "reset"]);
});

test("research review state is DOM-free and input remains a keyboard adapter", async () => {
  const [stateSource, inputSource] = await Promise.all([
    readFile("src/review/research-review-state.js", "utf8"),
    readFile("src/input/research-review-input.js", "utf8")
  ]);
  assert.doesNotMatch(stateSource, /\b(document|window|canvas|render|audio|performance|Date)\b/);
  assert.doesNotMatch(inputSource, /\b(document|window|render|audio|performance|Date)\b/);
  assert.match(inputSource, /canvas\.addEventListener\("keydown", onKeyDown\)/);
  assert.match(inputSource, /canvas\.removeEventListener\("keydown", onKeyDown\)/);
});
