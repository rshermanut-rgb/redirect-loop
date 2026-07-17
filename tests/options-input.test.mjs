import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  OPTIONS_HUD_CONTROL_ORDER,
  OPTIONS_HUD_HITBOXES,
  OPTIONS_HUD_REGION,
  createOptionsInput,
  optionsControlAtPoint
} from "../src/input/options-input.js";
import { createOptionsState, reduceOptionsState } from "../src/ui/options-state.js";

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
    getBoundingClientRect() {
      return rect;
    },
    dispatch(type, init = {}) {
      const event = {
        button: 0,
        clientX: 0,
        clientY: 0,
        code: "",
        defaultPrevented: false,
        immediatePropagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.immediatePropagationStopped = true; },
        ...init
      };
      for (const listener of listeners.get(type) ?? []) listener(event);
      return event;
    },
    listenerCount(type) {
      return listeners.get(type)?.size ?? 0;
    }
  };
}

function internalToClient(point, rect = { left: 100, top: 50, width: 960, height: 540 }) {
  return {
    clientX: rect.left + point.x * rect.width / 480,
    clientY: rect.top + point.y * rect.height / 270
  };
}

function center(rectangle) {
  return {
    x: rectangle.x + Math.floor(rectangle.width / 2),
    y: rectangle.y + Math.floor(rectangle.height / 2)
  };
}

function rectanglesOverlap(first, second) {
  return first.x < second.x + second.width && first.x + first.width > second.x &&
    first.y < second.y + second.height && first.y + first.height > second.y;
}

function createInputHarness({ reviewActive = false } = {}) {
  const canvas = createCanvasHarness();
  const actions = [];
  let state = createOptionsState();
  const input = createOptionsInput({
    canvas,
    getState: () => state,
    dispatch(action) {
      actions.push(action);
      state = reduceOptionsState(state, action);
    },
    isReviewActive: () => reviewActive
  });
  return { canvas, actions, input, getState: () => state };
}

test("authored options hitboxes fill one disjoint half-open HUD region", () => {
  assert.deepEqual(OPTIONS_HUD_REGION, { x: 16, y: 208, width: 448, height: 46 });
  for (const id of OPTIONS_HUD_CONTROL_ORDER) {
    const rectangle = OPTIONS_HUD_HITBOXES[id];
    assert.ok(rectangle.x >= OPTIONS_HUD_REGION.x, id);
    assert.ok(rectangle.y >= OPTIONS_HUD_REGION.y, id);
    assert.ok(rectangle.x + rectangle.width <= OPTIONS_HUD_REGION.x + OPTIONS_HUD_REGION.width, id);
    assert.ok(rectangle.y + rectangle.height <= OPTIONS_HUD_REGION.y + OPTIONS_HUD_REGION.height, id);
    assert.equal(optionsControlAtPoint(center(rectangle), true), id);
    if (id !== "toggle") assert.equal(optionsControlAtPoint(center(rectangle), false), null);
  }
  for (let first = 0; first < OPTIONS_HUD_CONTROL_ORDER.length; first += 1) {
    for (let second = first + 1; second < OPTIONS_HUD_CONTROL_ORDER.length; second += 1) {
      assert.equal(rectanglesOverlap(
        OPTIONS_HUD_HITBOXES[OPTIONS_HUD_CONTROL_ORDER[first]],
        OPTIONS_HUD_HITBOXES[OPTIONS_HUD_CONTROL_ORDER[second]]
      ), false);
    }
  }
  assert.equal(optionsControlAtPoint({ x: 119, y: 253 }, true), "music-volume");
  assert.equal(optionsControlAtPoint({ x: 120, y: 208 }, true), "sfx-volume");
  assert.equal(optionsControlAtPoint({ x: 464, y: 208 }, true), null);
  assert.equal(optionsControlAtPoint({ x: 448, y: 254 }, true), null);
});

test("O toggles globally while numbered and Escape commands work only while open", () => {
  const harness = createInputHarness();
  let event = harness.canvas.dispatch("keydown", { code: "Digit1" });
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(harness.actions, []);

  event = harness.canvas.dispatch("keydown", { code: "KeyO" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.immediatePropagationStopped, true);
  assert.equal(harness.getState().panelOpen, true);

  for (const code of ["Digit1", "Digit2", "Digit3", "Digit4"]) {
    event = harness.canvas.dispatch("keydown", { code });
    assert.equal(event.defaultPrevented, true, code);
    assert.equal(event.immediatePropagationStopped, true, code);
  }
  assert.deepEqual(harness.getState(), {
    panelOpen: true,
    musicVolume: 75,
    sfxVolume: 100,
    reducedFlash: true,
    reducedMotion: true
  });

  event = harness.canvas.dispatch("keydown", { code: "Escape" });
  assert.equal(event.defaultPrevented, true);
  assert.equal(harness.getState().panelOpen, false);
  event = harness.canvas.dispatch("keydown", { code: "Escape" });
  assert.equal(event.defaultPrevented, false);
});

test("review blocking leaves bracket navigation untouched while options controls remain usable", () => {
  const harness = createInputHarness({ reviewActive: true });
  for (const code of ["BracketLeft", "BracketRight", "Digit1"]) {
    const event = harness.canvas.dispatch("keydown", { code });
    assert.equal(event.defaultPrevented, false, code);
    assert.equal(event.immediatePropagationStopped, false, code);
  }
  assert.deepEqual(harness.actions, []);

  const opened = harness.canvas.dispatch("keydown", { code: "KeyO" });
  assert.equal(opened.defaultPrevented, true);
  assert.equal(harness.getState().panelOpen, true);
  const bracket = harness.canvas.dispatch("keydown", { code: "BracketRight" });
  assert.equal(bracket.defaultPrevented, false);
  assert.equal(bracket.immediatePropagationStopped, false);
  const music = harness.canvas.dispatch("keydown", { code: "Digit1" });
  assert.equal(music.defaultPrevented, true);
  assert.equal(harness.getState().musicVolume, 75);
  harness.canvas.dispatch("keydown", { code: "Escape" });
  assert.equal(harness.getState().panelOpen, false);
});

test("scaled Canvas clicks activate only the visible options controls", () => {
  const harness = createInputHarness({ reviewActive: true });
  let event = harness.canvas.dispatch("click", internalToClient(center(OPTIONS_HUD_HITBOXES["music-volume"])));
  assert.equal(event.defaultPrevented, false);
  assert.deepEqual(harness.actions, []);

  event = harness.canvas.dispatch("click", internalToClient(center(OPTIONS_HUD_HITBOXES.toggle)));
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.immediatePropagationStopped, true);
  assert.equal(harness.getState().panelOpen, true);

  for (const id of ["music-volume", "sfx-volume", "reduced-flash", "reduced-motion"]) {
    event = harness.canvas.dispatch("click", internalToClient(center(OPTIONS_HUD_HITBOXES[id])));
    assert.equal(event.defaultPrevented, true, id);
  }
  assert.deepEqual(harness.getState(), {
    panelOpen: true,
    musicVolume: 75,
    sfxVolume: 100,
    reducedFlash: true,
    reducedMotion: true
  });
  const rightClick = harness.canvas.dispatch("click", {
    ...internalToClient(center(OPTIONS_HUD_HITBOXES["music-volume"])),
    button: 2
  });
  assert.equal(rightClick.defaultPrevented, false);
});

test("options input removes its listeners and owns no rendering or simulation behavior", async () => {
  const harness = createInputHarness();
  assert.equal(harness.canvas.listenerCount("keydown"), 1);
  assert.equal(harness.canvas.listenerCount("click"), 1);
  harness.input.destroy();
  assert.equal(harness.canvas.listenerCount("keydown"), 0);
  assert.equal(harness.canvas.listenerCount("click"), 0);

  const source = await readFile("src/input/options-input.js", "utf8");
  assert.match(source, /clientToInternal/);
  assert.doesNotMatch(source, /\b(?:drawImage|fillRect|strokeRect|getContext|render|simulation)\b/);
});
