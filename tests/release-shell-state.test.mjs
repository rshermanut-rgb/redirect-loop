import assert from "node:assert/strict";
import test from "node:test";

import {
  createReleaseShellState,
  reduceReleaseShellState,
  RELEASE_SCREENS,
  RELEASE_SHELL_ACTIONS
} from "../src/ui/release-shell-state.js";

test("release shell opens on the restrained title and New Game enters play", () => {
  const opening = createReleaseShellState();
  assert.deepEqual(opening, {
    screen: RELEASE_SCREENS.OPENING,
    selectedIndex: 0,
    returnScreen: RELEASE_SCREENS.OPENING
  });
  const playing = reduceReleaseShellState(opening, { type: RELEASE_SHELL_ACTIONS.START_GAME });
  assert.equal(playing.screen, RELEASE_SCREENS.PLAYING);
});

test("controls and audio return to the screen that opened them", () => {
  const opening = createReleaseShellState();
  const controls = reduceReleaseShellState(opening, {
    type: RELEASE_SHELL_ACTIONS.OPEN_CONTROLS,
    returnScreen: RELEASE_SCREENS.OPENING
  });
  assert.equal(controls.screen, RELEASE_SCREENS.CONTROLS);
  assert.equal(reduceReleaseShellState(controls, { type: RELEASE_SHELL_ACTIONS.BACK }).screen,
    RELEASE_SCREENS.OPENING);

  const paused = reduceReleaseShellState(
    createReleaseShellState({ skipOpening: true }),
    { type: RELEASE_SHELL_ACTIONS.OPEN_PAUSE }
  );
  const audio = reduceReleaseShellState(paused, {
    type: RELEASE_SHELL_ACTIONS.OPEN_AUDIO,
    returnScreen: RELEASE_SCREENS.PAUSED
  });
  assert.equal(reduceReleaseShellState(audio, { type: RELEASE_SHELL_ACTIONS.BACK }).screen,
    RELEASE_SCREENS.PAUSED);
});

test("restart confirmation defaults to the safe choice and wraps deterministically", () => {
  const paused = reduceReleaseShellState(
    createReleaseShellState({ skipOpening: true }),
    { type: RELEASE_SHELL_ACTIONS.OPEN_PAUSE }
  );
  let confirmation = reduceReleaseShellState(paused, {
    type: RELEASE_SHELL_ACTIONS.OPEN_RESTART_CONFIRM
  });
  assert.equal(confirmation.screen, RELEASE_SCREENS.RESTART_CONFIRM);
  assert.equal(confirmation.selectedIndex, 1);
  confirmation = reduceReleaseShellState(confirmation, {
    type: RELEASE_SHELL_ACTIONS.MOVE,
    delta: 1
  });
  assert.equal(confirmation.selectedIndex, 0);
  assert.equal(reduceReleaseShellState(confirmation, {
    type: RELEASE_SHELL_ACTIONS.CONFIRM_RESTART
  }).screen, RELEASE_SCREENS.PLAYING);
});

