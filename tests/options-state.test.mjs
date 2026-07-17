import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  DEFAULT_OPTIONS_STATE,
  OPTIONS_ACTIONS,
  VOLUME_STEPS,
  createOptionsState,
  reduceOptionsState
} from "../src/ui/options-state.js";

test("options defaults are the approved discrete, accessibility-safe starting preferences", () => {
  assert.deepEqual(VOLUME_STEPS, [0, 25, 50, 75, 100]);
  assert.deepEqual(DEFAULT_OPTIONS_STATE, {
    panelOpen: false,
    musicVolume: 50,
    sfxVolume: 75,
    reducedFlash: false,
    reducedMotion: false
  });
  assert.deepEqual(createOptionsState(), DEFAULT_OPTIONS_STATE);
  assert.throws(() => createOptionsState({ musicVolume: 60 }), /one of 0, 25, 50, 75, 100/i);
  assert.throws(() => createOptionsState({ reducedFlash: "yes" }), /must be boolean/i);
});

test("panel and reduced-effect actions are pure, explicit, and idempotent", () => {
  const initial = createOptionsState();
  const opened = reduceOptionsState(initial, { type: OPTIONS_ACTIONS.OPEN_PANEL });
  assert.equal(opened.panelOpen, true);
  assert.equal(initial.panelOpen, false);
  assert.equal(reduceOptionsState(opened, { type: OPTIONS_ACTIONS.OPEN_PANEL }), opened);

  const accessible = [
    OPTIONS_ACTIONS.TOGGLE_REDUCED_FLASH,
    OPTIONS_ACTIONS.TOGGLE_REDUCED_MOTION
  ].reduce((state, type) => reduceOptionsState(state, { type }), opened);
  assert.equal(accessible.reducedFlash, true);
  assert.equal(accessible.reducedMotion, true);
  assert.equal(reduceOptionsState(accessible, {
    type: OPTIONS_ACTIONS.SET_REDUCED_FLASH,
    enabled: "invalid"
  }), accessible);
  assert.equal(reduceOptionsState(accessible, { type: OPTIONS_ACTIONS.CLOSE_PANEL }).panelOpen, false);
});

test("music and SFX volumes cycle independently in both directions with exact wrapping", () => {
  let state = createOptionsState({ musicVolume: 100, sfxVolume: 0 });
  state = reduceOptionsState(state, { type: OPTIONS_ACTIONS.CYCLE_MUSIC_VOLUME });
  assert.equal(state.musicVolume, 0);
  assert.equal(state.sfxVolume, 0);
  state = reduceOptionsState(state, { type: OPTIONS_ACTIONS.CYCLE_SFX_VOLUME, direction: -1 });
  assert.equal(state.musicVolume, 0);
  assert.equal(state.sfxVolume, 100);
  const unchanged = reduceOptionsState(state, {
    type: OPTIONS_ACTIONS.CYCLE_SFX_VOLUME,
    direction: 0
  });
  assert.equal(unchanged, state);

  const set = reduceOptionsState(state, { type: OPTIONS_ACTIONS.SET_MUSIC_VOLUME, volume: 75 });
  assert.equal(set.musicVolume, 75);
  assert.equal(set.sfxVolume, 100);
  assert.equal(reduceOptionsState(set, {
    type: OPTIONS_ACTIONS.SET_SFX_VOLUME,
    volume: 33
  }), set);
});

test("world and session resets preserve the exact preference object", () => {
  const preferences = createOptionsState({
    panelOpen: true,
    musicVolume: 25,
    sfxVolume: 100,
    reducedFlash: true,
    reducedMotion: true
  });
  for (const type of [
    OPTIONS_ACTIONS.WORLD_RESET,
    OPTIONS_ACTIONS.RESET_SESSION
  ]) {
    assert.equal(reduceOptionsState(preferences, { type }), preferences);
  }
});

test("options state is independent of the DOM, storage, audio, and simulation", async () => {
  const source = await readFile("src/ui/options-state.js", "utf8");
  assert.doesNotMatch(source, /\b(document|window|localStorage|sessionStorage|Audio|simulation)\b/);
  assert.doesNotMatch(source, /^\s*import\s/m);
});
