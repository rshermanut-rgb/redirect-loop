import assert from "node:assert/strict";
import test from "node:test";

import { createFinaleInput } from "../src/input/finale-input.js";

function createCanvasHarness(rect = { left: 100, top: 50, width: 960, height: 540 }) {
  const listeners = new Map();
  return {
    width: 480,
    height: 270,
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    getBoundingClientRect() { return rect; },
    dispatch(type, init = {}) {
      const event = {
        code: "",
        button: 0,
        clientX: 0,
        clientY: 0,
        defaultPrevented: false,
        immediatePropagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.immediatePropagationStopped = true; },
        ...init
      };
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    },
    listenerCount(type) { return listeners.get(type)?.size ?? 0; }
  };
}

function internalToClient(x, y) {
  return { clientX: 100 + x * 2, clientY: 50 + y * 2 };
}

test("new-game input is unavailable before the ending and active only on the terminal prompt", () => {
  const canvas = createCanvasHarness();
  let world = { finale: { currentStageId: "DESTROYED" } };
  let restarts = 0;
  const input = createFinaleInput({
    canvas,
    getWorld: () => world,
    restart: () => { restarts += 1; }
  });

  let event = canvas.dispatch("keydown", { code: "Enter" });
  assert.equal(event.defaultPrevented, false);
  assert.equal(restarts, 0);

  world = { finale: { currentStageId: "ENDING" } };
  event = canvas.dispatch("keydown", { code: "Enter" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.immediatePropagationStopped, true);
  assert.equal(restarts, 1);

  event = canvas.dispatch("pointerdown", internalToClient(169, 206));
  assert.equal(event.defaultPrevented, false);
  assert.equal(restarts, 1);
  event = canvas.dispatch("pointerdown", internalToClient(240, 206));
  assert.equal(event.defaultPrevented, true);
  assert.equal(restarts, 2);

  input.destroy();
  assert.equal(canvas.listenerCount("keydown"), 0);
  assert.equal(canvas.listenerCount("pointerdown"), 0);
});

test("review routes own their reset keys and cannot start an ordinary new game", () => {
  const canvas = createCanvasHarness();
  let restarts = 0;
  createFinaleInput({
    canvas,
    getWorld: () => ({ finale: { status: "ENDING" } }),
    isReviewActive: () => true,
    restart: () => { restarts += 1; }
  });
  for (const code of ["Enter", "KeyN", "KeyR"]) {
    const event = canvas.dispatch("keydown", { code });
    assert.equal(event.defaultPrevented, false);
  }
  assert.equal(restarts, 0);
});
