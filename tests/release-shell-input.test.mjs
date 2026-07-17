import assert from "node:assert/strict";
import test from "node:test";

import { createReleaseShellInput } from "../src/input/release-shell-input.js";
import { reduceOptionsState, createOptionsState } from "../src/ui/options-state.js";
import {
  createReleaseShellState,
  reduceReleaseShellState,
  RELEASE_SCREENS
} from "../src/ui/release-shell-state.js";

function fakeCanvas() {
  const listeners = new Map();
  return {
    width: 480,
    height: 270,
    addEventListener(type, handler) { listeners.set(type, handler); },
    removeEventListener(type, handler) {
      if (listeners.get(type) === handler) listeners.delete(type);
    },
    getBoundingClientRect() { return { left: 0, top: 0, width: 480, height: 270 }; },
    emit(type, event) { listeners.get(type)?.(event); },
    listeners
  };
}

function key(code) {
  return {
    code,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopImmediatePropagation() { this.stopped = true; }
  };
}

test("opening, pause, controls, audio, and confirmed restart use one modal input boundary", () => {
  const canvas = fakeCanvas();
  let shell = createReleaseShellState();
  let options = createOptionsState();
  let starts = 0;
  let restarts = 0;
  let pauses = 0;
  let resumes = 0;
  let objectiveToggles = 0;
  const input = createReleaseShellInput({
    canvas,
    getState: () => shell,
    dispatch(action) { shell = reduceReleaseShellState(shell, action); },
    startNewGame() { starts += 1; },
    restartNewGame() { restarts += 1; },
    pauseGame() { pauses += 1; },
    resumeGame() { resumes += 1; },
    dispatchOptions(action) { options = reduceOptionsState(options, action); },
    toggleObjectives() { objectiveToggles += 1; }
  });

  canvas.emit("keydown", key("Enter"));
  assert.equal(starts, 1);
  assert.equal(shell.screen, RELEASE_SCREENS.PLAYING);
  canvas.emit("keydown", key("KeyG"));
  assert.equal(objectiveToggles, 1);
  canvas.emit("keydown", key("Space"));
  assert.equal(pauses, 1);
  assert.equal(shell.screen, RELEASE_SCREENS.PAUSED);

  canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("Enter"));
  assert.equal(shell.screen, RELEASE_SCREENS.CONTROLS);
  canvas.emit("keydown", key("Escape"));
  assert.equal(shell.screen, RELEASE_SCREENS.PAUSED);

  canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("Enter"));
  assert.equal(shell.screen, RELEASE_SCREENS.AUDIO);
  canvas.emit("keydown", key("ArrowLeft"));
  assert.equal(options.musicVolume, 25);
  canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("ArrowRight"));
  assert.equal(options.reducedFlash, true);
  canvas.emit("keydown", key("Escape"));

  shell = { ...shell, screen: RELEASE_SCREENS.PAUSED, selectedIndex: 3 };
  canvas.emit("keydown", key("Enter"));
  assert.equal(shell.screen, RELEASE_SCREENS.RESTART_CONFIRM);
  assert.equal(shell.selectedIndex, 1, "destructive restart defaults to Keep Playing");
  canvas.emit("keydown", key("ArrowUp"));
  canvas.emit("keydown", key("Enter"));
  assert.equal(restarts, 1);
  assert.equal(shell.screen, RELEASE_SCREENS.PLAYING);
  assert.equal(resumes, 0, "restart creates a new game instead of resuming old state");

  input.destroy();
  assert.equal(canvas.listeners.size, 0);
});

