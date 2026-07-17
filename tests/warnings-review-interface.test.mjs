import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createWarningsReviewInput } from "../src/input/warnings-review-input.js";
import {
  getWarningsReviewScenario,
  parseWarningsReviewRequest,
  reduceWarningsReviewState
} from "../src/review/warnings-review-state.js";

const scenarioIds = Object.freeze([
  "calm",
  "awaiting-warning",
  "sensor-pulse",
  "sky-shift",
  "shadow-pass",
  "signal-breakup",
  "paused-before-shadow",
  "reset"
]);

const catalog = JSON.parse(await readFile("data/warnings-review.json", "utf8"));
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

test("warnings review catalog preserves the exact eight-case stage contract", () => {
  assert.equal(catalog.defaultScenarioId, "calm");
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.id), scenarioIds);
  assert.deepEqual(catalog.stages, [
    { id: "SENSOR_PULSE", tick: 4200, eventType: "WARNING_SENSOR_PULSE" },
    { id: "SKY_SHIFT", tick: 4350, eventType: "WARNING_SKY_SHIFT" },
    { id: "SHADOW_PASS", tick: 4500, eventType: "WARNING_SHADOW_PASS" },
    { id: "SIGNAL_BREAKUP", tick: 4650, eventType: "WARNING_SIGNAL_BREAKUP" }
  ]);
  assert.deepEqual(catalog.source, {
    factionId: "MERIDIAN",
    status: "UNUSUAL_READING",
    eventType: "MERIDIAN_ANOMALY_DETECTED",
    eventId: "research-event-001",
    detectedTick: 3600,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "warnings-review-trade-event-004",
    sourceTradeCompletedTick: 3500
  });

  for (const scenario of catalog.scenarios) {
    assert.ok(Number.isInteger(scenario.targetTick) && scenario.targetTick >= 0,
      `${scenario.id} target tick`);
    assert.equal(typeof scenario.includeResearchDetection, "boolean",
      `${scenario.id} source flag`);
    assert.ok(["CALM", ...catalog.stages.map((stage) => stage.id)]
      .includes(scenario.expectedStatus), `${scenario.id} expected status`);
    assert.ok(scenario.expectedStageId === null ||
      catalog.stages.some((stage) => stage.id === scenario.expectedStageId),
    `${scenario.id} expected stage`);
    assert.ok(Array.isArray(scenario.expectedEventTypes), `${scenario.id} event types`);
    assert.equal(typeof scenario.paused, "boolean", `${scenario.id} paused`);
    assert.equal(typeof scenario.reset, "boolean", `${scenario.id} reset`);
  }
});

test("warnings review fixtures encode exact boundaries and stable visual pauses", () => {
  const byId = Object.fromEntries(catalog.scenarios.map((scenario) => [scenario.id, scenario]));
  assert.deepEqual(
    scenarioIds.map((id) => byId[id].targetTick),
    [0, 4199, 4200, 4350, 4500, 4650, 4499, 0]
  );
  assert.equal(byId.calm.includeResearchDetection, false);
  assert.equal(byId["awaiting-warning"].includeResearchDetection, true);
  assert.equal(byId["awaiting-warning"].targetTick,
    catalog.stages[0].tick - 1);
  assert.equal(byId["paused-before-shadow"].targetTick,
    catalog.stages.find((stage) => stage.id === "SHADOW_PASS").tick - 1);
  assert.equal(byId["paused-before-shadow"].expectedStatus, "SKY_SHIFT");
  for (const id of [
    "awaiting-warning",
    "sensor-pulse",
    "sky-shift",
    "shadow-pass",
    "signal-breakup",
    "paused-before-shadow"
  ]) {
    assert.equal(byId[id].paused, true, `${id} stays frozen for visual review`);
  }
  assert.equal(byId.reset.reset, true);
  assert.equal(byId.reset.expectedStatus, "CALM");
  assert.deepEqual(byId.reset.expectedEventTypes, []);
});

test("warnings review routing requires debug and falls back to calm", () => {
  assert.deepEqual(
    parseWarningsReviewRequest(
      new URLSearchParams("review=warnings&case=shadow-pass"),
      catalog
    ),
    { active: false, scenarioId: "shadow-pass" }
  );
  const active = parseWarningsReviewRequest(
    new URLSearchParams("debug=1&review=warnings&case=shadow-pass"),
    catalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "shadow-pass" });
  assert.equal(getWarningsReviewScenario(catalog, active)?.id, "shadow-pass");
  assert.equal(getWarningsReviewScenario(catalog, { ...active, active: false }), null);
  assert.deepEqual(
    parseWarningsReviewRequest(new URLSearchParams("debug=1&review=warnings&case=unknown"), catalog),
    { active: true, scenarioId: "calm" }
  );
  assert.deepEqual(
    parseWarningsReviewRequest(new URLSearchParams("debug=1&review=research&case=shadow-pass"), catalog),
    { active: false, scenarioId: "shadow-pass" }
  );
});

test("warnings review reducer cycles purely and stays inside review mode", () => {
  const before = clone(catalog);
  const start = { active: true, scenarioId: "calm" };
  assert.equal(reduceWarningsReviewState(start, {
    type: "NEXT_WARNINGS_REVIEW_SCENARIO"
  }, catalog).scenarioId, "awaiting-warning");
  assert.equal(reduceWarningsReviewState(start, {
    type: "PREVIOUS_WARNINGS_REVIEW_SCENARIO"
  }, catalog).scenarioId, "reset");
  const end = { active: true, scenarioId: "reset" };
  assert.equal(reduceWarningsReviewState(end, {
    type: "NEXT_WARNINGS_REVIEW_SCENARIO"
  }, catalog).scenarioId, "calm");
  assert.equal(reduceWarningsReviewState(start, {
    type: "SET_WARNINGS_REVIEW_SCENARIO",
    scenarioId: "signal-breakup"
  }, catalog).scenarioId, "signal-breakup");
  assert.equal(reduceWarningsReviewState(start, {
    type: "SET_WARNINGS_REVIEW_SCENARIO",
    scenarioId: "unknown"
  }, catalog).scenarioId, "calm");
  assert.deepEqual(reduceWarningsReviewState({ ...start, active: false }, {
    type: "NEXT_WARNINGS_REVIEW_SCENARIO"
  }, catalog), { ...start, active: false });
  assert.deepEqual(catalog, before, "warnings review reducer mutated authored data");
});

test("warnings review input consumes bracket cycling and Shift+R only while active", () => {
  const canvas = fakeCanvas();
  const calls = [];
  let active = false;
  const input = createWarningsReviewInput({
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

test("warnings review state is DOM-free and input remains a keyboard adapter", async () => {
  const [stateSource, inputSource] = await Promise.all([
    readFile("src/review/warnings-review-state.js", "utf8"),
    readFile("src/input/warnings-review-input.js", "utf8")
  ]);
  assert.doesNotMatch(stateSource, /\b(document|window|canvas|render|audio|performance|Date)\b/);
  assert.doesNotMatch(inputSource, /\b(document|window|render|audio|performance|Date)\b/);
  assert.match(inputSource, /canvas\.addEventListener\("keydown", onKeyDown\)/);
  assert.match(inputSource, /canvas\.removeEventListener\("keydown", onKeyDown\)/);
});
