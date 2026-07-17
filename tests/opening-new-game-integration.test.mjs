import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createReleaseShellInput } from "../src/input/release-shell-input.js";
import {
  confirmPlacement,
  createPlacementWorldState,
  toggleSimulationPause
} from "../src/simulation/building-placement.js";
import {
  createReleaseShellState,
  reduceReleaseShellState,
  RELEASE_SCREENS
} from "../src/ui/release-shell-state.js";

const readJson = async (path) => JSON.parse(await readFile(path, "utf8"));
const [scene, catalog, economy, production, logistics, foundry, trade, research, warnings, finale] =
  await Promise.all([
    "data/demo-scene.json",
    "data/placement.json",
    "data/economy.json",
    "data/production.json",
    "data/logistics.json",
    "data/foundry.json",
    "data/trade.json",
    "data/research.json",
    "data/warnings.json",
    "data/finale.json"
  ].map(readJson));

function ordinaryWorld() {
  return createPlacementWorldState(scene, catalog.items, economy, production, logistics, foundry, {
    tradeData: trade,
    researchData: research,
    warningsData: warnings,
    finaleData: finale
  });
}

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
    emit(type, event) { listeners.get(type)?.(event); }
  };
}

function key(code) {
  return {
    code,
    preventDefault() {},
    stopImmediatePropagation() {}
  };
}

test("opening New Game and confirmed pause restart reconstruct the exact production tick-zero world", () => {
  const baseline = ordinaryWorld();
  const placed = confirmPlacement(baseline, "generator", { x: 18, y: 11 });
  assert.equal(placed.ok, true);
  let world = placed.state;
  let shell = createReleaseShellState();
  const canvas = fakeCanvas();

  const restart = () => { world = ordinaryWorld(); };
  const input = createReleaseShellInput({
    canvas,
    getState: () => shell,
    dispatch(action) { shell = reduceReleaseShellState(shell, action); },
    startNewGame: restart,
    restartNewGame: restart,
    pauseGame() { world = toggleSimulationPause(world); },
    resumeGame() { world = toggleSimulationPause(world); },
    dispatchOptions() {},
    toggleObjectives() {}
  });

  canvas.emit("keydown", key("Enter"));
  assert.equal(shell.screen, RELEASE_SCREENS.PLAYING);
  assert.deepEqual(world, baseline);

  world = confirmPlacement(world, "generator", { x: 18, y: 11 }).state;
  canvas.emit("keydown", key("Space"));
  assert.equal(shell.screen, RELEASE_SCREENS.PAUSED);
  for (let index = 0; index < 3; index += 1) canvas.emit("keydown", key("ArrowDown"));
  canvas.emit("keydown", key("Enter"));
  canvas.emit("keydown", key("ArrowUp"));
  canvas.emit("keydown", key("Enter"));
  assert.equal(shell.screen, RELEASE_SCREENS.PLAYING);
  assert.deepEqual(world, baseline);
  input.destroy();
});
