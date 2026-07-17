import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createTradeReviewInput } from "../src/input/trade-review-input.js";
import {
  getTradeReviewScenario,
  parseTradeReviewRequest,
  reduceTradeReviewState
} from "../src/review/trade-review-state.js";

const scenarioIds = Object.freeze([
  "offer-locked",
  "offer-available",
  "contract-accepted",
  "station-loading",
  "station-ready",
  "packet-in-transit",
  "trade-completed",
  "insufficient-cargo",
  "paused-in-transit",
  "reset-offer-locked"
]);

const catalog = JSON.parse(await readFile("data/trade-review.json", "utf8"));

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

test("trade review catalog preserves the exact approved ten-case order and target bounds", () => {
  assert.equal(catalog.defaultScenarioId, "offer-locked");
  assert.deepEqual(catalog.scenarios.map((scenario) => scenario.id), scenarioIds);
  for (const scenario of catalog.scenarios) {
    assert.equal(typeof scenario.foundryReady, "boolean", `${scenario.id} foundryReady`);
    assert.equal(typeof scenario.accepted, "boolean", `${scenario.id} accepted`);
    assert.ok(Number.isInteger(scenario.stationCargo) && scenario.stationCargo >= 0 &&
      scenario.stationCargo <= 4, `${scenario.id} station cargo must stay within capacity`);
    assert.ok(Number.isInteger(scenario.storagePlates) && scenario.storagePlates >= 0,
      `${scenario.id} storage Plates`);
    assert.ok(Number.isInteger(scenario.packetProgressTicks) &&
      scenario.packetProgressTicks >= 0 && scenario.packetProgressTicks <= 30,
    `${scenario.id} packet progress must stay within the fixed transit duration`);
    assert.equal(typeof scenario.paused, "boolean", `${scenario.id} paused`);
    assert.equal(typeof scenario.reset, "boolean", `${scenario.id} reset`);
  }
  assert.deepEqual(catalog.scenarios.find((scenario) => scenario.id === "station-loading").conveyorItem, {
    resourceId: "metal-plates",
    progressTicks: 5
  });
});

test("trade review routing requires debug and falls back to the approved first case", () => {
  assert.deepEqual(
    parseTradeReviewRequest(new URLSearchParams("review=trade&case=packet-in-transit"), catalog),
    { active: false, scenarioId: "packet-in-transit" }
  );
  const active = parseTradeReviewRequest(
    new URLSearchParams("debug=1&review=trade&case=packet-in-transit"),
    catalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "packet-in-transit" });
  assert.equal(getTradeReviewScenario(catalog, active)?.id, "packet-in-transit");
  assert.equal(getTradeReviewScenario(catalog, { ...active, active: false }), null);
  assert.deepEqual(
    parseTradeReviewRequest(new URLSearchParams("debug=1&review=trade&case=unknown"), catalog),
    { active: true, scenarioId: "offer-locked" }
  );
});

test("trade review reducer cycles and sets scenarios without escaping review mode", () => {
  const start = { active: true, scenarioId: "offer-locked" };
  assert.equal(reduceTradeReviewState(start, {
    type: "NEXT_TRADE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "offer-available");
  assert.equal(reduceTradeReviewState(start, {
    type: "PREVIOUS_TRADE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "reset-offer-locked");
  const end = { active: true, scenarioId: "reset-offer-locked" };
  assert.equal(reduceTradeReviewState(end, {
    type: "NEXT_TRADE_REVIEW_SCENARIO"
  }, catalog).scenarioId, "offer-locked");
  assert.equal(reduceTradeReviewState(start, {
    type: "SET_TRADE_REVIEW_SCENARIO",
    scenarioId: "trade-completed"
  }, catalog).scenarioId, "trade-completed");
  assert.equal(reduceTradeReviewState(start, {
    type: "SET_TRADE_REVIEW_SCENARIO",
    scenarioId: "unknown"
  }, catalog).scenarioId, "offer-locked");
  assert.deepEqual(reduceTradeReviewState({ ...start, active: false }, {
    type: "NEXT_TRADE_REVIEW_SCENARIO"
  }, catalog), { ...start, active: false });
});

test("trade review input consumes cycle and reset keys only while active", () => {
  const canvas = fakeCanvas();
  const calls = [];
  let active = false;
  const input = createTradeReviewInput({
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
  assert.equal(canvas.emit("keydown", { code: "KeyR", shiftKey: false }).defaultPrevented, false);
  assert.deepEqual(calls, [1, -1, "reset"]);

  input.destroy();
  canvas.emit("keydown", { code: "BracketRight" });
  assert.deepEqual(calls, [1, -1, "reset"]);
});

test("trade review state remains DOM-free and input owns only the keyboard adapter", async () => {
  const [stateSource, inputSource] = await Promise.all([
    readFile("src/review/trade-review-state.js", "utf8"),
    readFile("src/input/trade-review-input.js", "utf8")
  ]);
  assert.doesNotMatch(stateSource, /\b(document|window|canvas|render|audio|performance|Date)\b/);
  assert.doesNotMatch(inputSource, /\b(document|window|render|audio|performance|Date)\b/);
  assert.match(inputSource, /canvas\.addEventListener\("keydown", onKeyDown\)/);
  assert.match(inputSource, /canvas\.removeEventListener\("keydown", onKeyDown\)/);
});
