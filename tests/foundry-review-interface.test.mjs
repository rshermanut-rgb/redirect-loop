import assert from "node:assert/strict";
import test from "node:test";

import { createFoundryReviewInput } from "../src/input/foundry-review-input.js";
import {
  getFoundryReviewScenario,
  parseFoundryReviewRequest,
  reduceFoundryReviewState
} from "../src/review/foundry-review-state.js";

const scenarioIds = Object.freeze([
  "phase-0-core",
  "construction-site-active",
  "phase-1-extraction",
  "phase-2-processing",
  "ore-moving",
  "phase-3-annex",
  "storage-receiving-plates",
  "phase-4-trade-ready",
  "paused-mid-construction",
  "reset-phase-0"
]);

const catalog = Object.freeze({
  defaultScenarioId: scenarioIds[0],
  scenarios: scenarioIds.map((id) => Object.freeze({ id }))
});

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

test("Foundry review routing requires debug and falls back to the approved first case", () => {
  assert.deepEqual(
    parseFoundryReviewRequest(new URLSearchParams("review=foundry&case=phase-2-processing"), catalog),
    { active: false, scenarioId: "phase-2-processing" }
  );
  const active = parseFoundryReviewRequest(
    new URLSearchParams("debug=1&review=foundry&case=phase-2-processing"),
    catalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "phase-2-processing" });
  assert.equal(getFoundryReviewScenario(catalog, active)?.id, "phase-2-processing");
  assert.equal(getFoundryReviewScenario(catalog, { ...active, active: false }), null);
  assert.deepEqual(
    parseFoundryReviewRequest(new URLSearchParams("debug=1&review=foundry&case=unknown"), catalog),
    { active: true, scenarioId: "phase-0-core" }
  );
});

test("Foundry review cycling preserves the exact approved ten-case order", () => {
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.id), scenarioIds);
  const start = { active: true, scenarioId: "phase-0-core" };
  assert.equal(reduceFoundryReviewState(start, {
    type: "NEXT_FOUNDRY_REVIEW_SCENARIO"
  }, catalog).scenarioId, "construction-site-active");
  assert.equal(reduceFoundryReviewState(start, {
    type: "PREVIOUS_FOUNDRY_REVIEW_SCENARIO"
  }, catalog).scenarioId, "reset-phase-0");
  const end = { active: true, scenarioId: "reset-phase-0" };
  assert.equal(reduceFoundryReviewState(end, {
    type: "NEXT_FOUNDRY_REVIEW_SCENARIO"
  }, catalog).scenarioId, "phase-0-core");
  assert.equal(reduceFoundryReviewState(start, {
    type: "SET_FOUNDRY_REVIEW_SCENARIO",
    scenarioId: "phase-4-trade-ready"
  }, catalog).scenarioId, "phase-4-trade-ready");
  assert.deepEqual(reduceFoundryReviewState({ ...start, active: false }, {
    type: "NEXT_FOUNDRY_REVIEW_SCENARIO"
  }, catalog), { ...start, active: false });
});

test("Foundry review input consumes cycle and reset keys only while active", () => {
  const canvas = fakeCanvas();
  const calls = [];
  let active = false;
  const input = createFoundryReviewInput({
    canvas,
    isActive: () => active,
    changeScenario: (direction) => calls.push(direction),
    resetScenario: () => calls.push("reset")
  });

  assert.equal(canvas.emit("keydown", { code: "BracketRight" }).defaultPrevented, false);
  active = true;
  assert.equal(canvas.emit("keydown", { code: "BracketRight" }).defaultPrevented, true);
  canvas.emit("keydown", { code: "BracketLeft" });
  canvas.emit("keydown", { code: "KeyR", shiftKey: true });
  assert.deepEqual(calls, [1, -1, "reset"]);

  input.destroy();
  canvas.emit("keydown", { code: "BracketRight" });
  assert.deepEqual(calls, [1, -1, "reset"]);
});
