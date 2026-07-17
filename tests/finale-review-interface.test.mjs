import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createFinaleReviewInput } from "../src/input/finale-review-input.js";
import {
  getFinaleReviewScenario,
  parseFinaleReviewRequest,
  reduceFinaleReviewState
} from "../src/review/finale-review-state.js";

const scenarioIds = Object.freeze([
  "asteroid-visible",
  "incoming-confirmed",
  "near-impact",
  "impact",
  "destroyed",
  "ending",
  "ending-reduced-motion",
  "ending-reduced-flash"
]);

const catalog = JSON.parse(await readFile("data/finale-review.json", "utf8"));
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

test("finale review catalog preserves the eight exact stable cases", () => {
  assert.equal(catalog.defaultScenarioId, "asteroid-visible");
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.id), scenarioIds);
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.targetTick), [
    4660, 4680, 4715, 4720, 4724, 4730, 4730, 4730
  ]);
  assert.deepEqual(catalog.warningStages, [
    { id: "SENSOR_PULSE", tick: 4200, eventType: "WARNING_SENSOR_PULSE" },
    { id: "SKY_SHIFT", tick: 4350, eventType: "WARNING_SKY_SHIFT" },
    { id: "SHADOW_PASS", tick: 4500, eventType: "WARNING_SHADOW_PASS" },
    { id: "SIGNAL_BREAKUP", tick: 4650, eventType: "WARNING_SIGNAL_BREAKUP" }
  ]);
  assert.deepEqual(catalog.finaleStages, [
    { id: "ASTEROID_VISIBLE", tick: 4660, eventType: "FINALE_ASTEROID_VISIBLE" },
    { id: "INCOMING_CONFIRMED", tick: 4680, eventType: "FINALE_INCOMING_CONFIRMED" },
    { id: "SYSTEM_FAILURE", tick: 4700, eventType: "FINALE_SYSTEM_FAILURE" },
    { id: "NEAR_IMPACT", tick: 4715, eventType: "FINALE_NEAR_IMPACT" },
    { id: "IMPACT", tick: 4720, eventType: "FINALE_IMPACT" },
    { id: "DESTROYED", tick: 4724, eventType: "FINALE_DESTROYED" },
    { id: "ENDING", tick: 4730, eventType: "FINALE_ENDING" }
  ]);
  assert.deepEqual(catalog.source, {
    researchDetection: {
      factionId: "MERIDIAN",
      status: "UNUSUAL_READING",
      eventType: "MERIDIAN_ANOMALY_DETECTED",
      eventId: "research-event-001",
      detectedTick: 3600,
      sourceContractId: "foundry-plates-01",
      sourceTradeEventId: "finale-review-trade-event-004",
      sourceTradeCompletedTick: 3500
    },
    warningSignal: {
      status: "SIGNAL_BREAKUP",
      stageId: "SIGNAL_BREAKUP",
      eventType: "WARNING_SIGNAL_BREAKUP",
      eventId: "warning-event-004",
      eventTick: 4650
    }
  });
  for (const scenario of catalog.scenarios) {
    assert.equal(scenario.paused, true, `${scenario.id} is frozen for review`);
    assert.equal(scenario.expectedStatus, scenario.expectedStageId, scenario.id);
    assert.deepEqual(
      scenario.expectedEventTypes,
      catalog.finaleStages
        .filter((stage) => stage.tick <= scenario.targetTick)
        .map((stage) => stage.eventType),
      scenario.id
    );
  }
});

test("reduced-motion and reduced-flash are fixture presentation metadata only", () => {
  const byId = Object.fromEntries(catalog.scenarios.map((scenario) => [scenario.id, scenario]));
  assert.equal(byId.ending.presentationOverrides, undefined);
  assert.deepEqual(byId["ending-reduced-motion"].presentationOverrides, {
    reducedMotion: true
  });
  assert.deepEqual(byId["ending-reduced-flash"].presentationOverrides, {
    reducedFlash: true
  });
  for (const scenario of catalog.scenarios.slice(0, 6)) {
    assert.equal(scenario.presentationOverrides, undefined, scenario.id);
  }
});

test("finale review routing requires debug and falls back to asteroid-visible", () => {
  assert.deepEqual(
    parseFinaleReviewRequest(
      new URLSearchParams("review=finale&case=impact"),
      catalog
    ),
    { active: false, scenarioId: "impact" }
  );
  const active = parseFinaleReviewRequest(
    new URLSearchParams("debug=1&review=finale&case=impact"),
    catalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "impact" });
  assert.equal(getFinaleReviewScenario(catalog, active)?.id, "impact");
  assert.equal(getFinaleReviewScenario(catalog, { ...active, active: false }), null);
  assert.deepEqual(
    parseFinaleReviewRequest(new URLSearchParams("debug=1&review=finale&case=unknown"), catalog),
    { active: true, scenarioId: "asteroid-visible" }
  );
  assert.deepEqual(
    parseFinaleReviewRequest(new URLSearchParams("debug=1&review=warnings&case=impact"), catalog),
    { active: false, scenarioId: "impact" }
  );
});

test("finale review reducer cycles purely and stays inside review mode", () => {
  const before = clone(catalog);
  const start = { active: true, scenarioId: "asteroid-visible" };
  assert.equal(reduceFinaleReviewState(start, {
    type: "NEXT_FINALE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "incoming-confirmed");
  assert.equal(reduceFinaleReviewState(start, {
    type: "PREVIOUS_FINALE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "ending-reduced-flash");
  const end = { active: true, scenarioId: "ending-reduced-flash" };
  assert.equal(reduceFinaleReviewState(end, {
    type: "NEXT_FINALE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "asteroid-visible");
  assert.equal(reduceFinaleReviewState(start, {
    type: "SET_FINALE_REVIEW_SCENARIO",
    scenarioId: "destroyed"
  }, catalog).scenarioId, "destroyed");
  assert.equal(reduceFinaleReviewState(start, {
    type: "SET_FINALE_REVIEW_SCENARIO",
    scenarioId: "unknown"
  }, catalog).scenarioId, "asteroid-visible");
  assert.deepEqual(reduceFinaleReviewState({ ...start, active: false }, {
    type: "NEXT_FINALE_REVIEW_SCENARIO"
  }, catalog), { ...start, active: false });
  assert.deepEqual(catalog, before, "finale review reducer mutated authored data");
});

test("finale review input consumes bracket cycling and Shift+R only while active", () => {
  const canvas = fakeCanvas();
  const calls = [];
  let active = false;
  const input = createFinaleReviewInput({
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

test("finale review state is DOM-free and input remains a keyboard adapter", async () => {
  const [stateSource, inputSource] = await Promise.all([
    readFile("src/review/finale-review-state.js", "utf8"),
    readFile("src/input/finale-review-input.js", "utf8")
  ]);
  assert.doesNotMatch(stateSource, /\b(document|window|canvas|render|audio|performance|Date)\b/);
  assert.doesNotMatch(inputSource, /\b(document|window|render|audio|performance|Date)\b/);
  assert.match(inputSource, /canvas\.addEventListener\("keydown", onKeyDown\)/);
  assert.match(inputSource, /canvas\.removeEventListener\("keydown", onKeyDown\)/);
});
