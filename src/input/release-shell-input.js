import { clientToInternal } from "../world/hit-testing.js";
import { RELEASE_MENU_LAYOUTS } from "../rendering/release-shell-rendering.js";
import {
  RELEASE_SCREENS,
  RELEASE_SHELL_ACTIONS
} from "../ui/release-shell-state.js";
import { OPTIONS_ACTIONS } from "../ui/options-state.js";

function consume(event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

function indexAtPoint(point, layout) {
  if (!point || !layout || point.x < layout.x || point.x >= layout.x + layout.width) return null;
  for (let index = 0; index < layout.count; index += 1) {
    const y = layout.y + index * layout.stride - 5;
    if (point.y >= y && point.y < y + 20) return index;
  }
  return null;
}

export function createReleaseShellInput({
  canvas,
  getState,
  dispatch,
  startNewGame,
  restartNewGame,
  pauseGame,
  resumeGame,
  dispatchOptions,
  toggleObjectives,
  canOpenPause = () => true
}) {
  function internalPoint(event) {
    return clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
  }

  function activate() {
    const state = getState();
    const index = state.selectedIndex;
    if (state.screen === RELEASE_SCREENS.OPENING) {
      if (index === 0) {
        startNewGame();
        dispatch({ type: RELEASE_SHELL_ACTIONS.START_GAME });
      } else if (index === 1) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_CONTROLS, returnScreen: RELEASE_SCREENS.OPENING });
      } else {
        dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_AUDIO, returnScreen: RELEASE_SCREENS.OPENING });
      }
    } else if (state.screen === RELEASE_SCREENS.PAUSED) {
      if (index === 0) {
        resumeGame();
        dispatch({ type: RELEASE_SHELL_ACTIONS.RESUME });
      } else if (index === 1) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_CONTROLS, returnScreen: RELEASE_SCREENS.PAUSED });
      } else if (index === 2) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_AUDIO, returnScreen: RELEASE_SCREENS.PAUSED });
      } else {
        dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_RESTART_CONFIRM });
      }
    } else if (state.screen === RELEASE_SCREENS.RESTART_CONFIRM) {
      if (index === 0) {
        restartNewGame();
        dispatch({ type: RELEASE_SHELL_ACTIONS.CONFIRM_RESTART });
      } else {
        dispatch({ type: RELEASE_SHELL_ACTIONS.CANCEL_RESTART });
      }
    }
  }

  function adjustAudio(direction) {
    const index = getState().selectedIndex;
    if (index === 0) {
      dispatchOptions({ type: OPTIONS_ACTIONS.CYCLE_MUSIC_VOLUME, direction });
    } else if (index === 1) {
      dispatchOptions({ type: OPTIONS_ACTIONS.CYCLE_SFX_VOLUME, direction });
    } else if (index === 2) {
      dispatchOptions({ type: OPTIONS_ACTIONS.TOGGLE_REDUCED_FLASH });
    } else {
      dispatchOptions({ type: OPTIONS_ACTIONS.TOGGLE_REDUCED_MOTION });
    }
  }

  function openPause(event) {
    if (!canOpenPause()) return false;
    consume(event);
    pauseGame();
    dispatch({ type: RELEASE_SHELL_ACTIONS.OPEN_PAUSE });
    return true;
  }

  function onKeyDown(event) {
    const state = getState();
    if (state.screen === RELEASE_SCREENS.PLAYING) {
      if (event.code === "KeyG") {
        consume(event);
        toggleObjectives();
      } else if (event.code === "Space") {
        openPause(event);
      } else if (event.code === "Escape") {
        openPause(event);
      }
      return;
    }

    consume(event);
    if (state.screen === RELEASE_SCREENS.CONTROLS) {
      if (["Escape", "Enter", "NumpadEnter", "KeyB"].includes(event.code)) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.BACK });
      }
      return;
    }
    if (state.screen === RELEASE_SCREENS.AUDIO) {
      if (["Escape", "KeyB"].includes(event.code)) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.BACK });
      } else if (["ArrowUp", "KeyW"].includes(event.code)) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.MOVE, delta: -1 });
      } else if (["ArrowDown", "KeyS"].includes(event.code)) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.MOVE, delta: 1 });
      } else if (["ArrowLeft", "KeyA"].includes(event.code)) {
        adjustAudio(-1);
      } else if (["ArrowRight", "KeyD", "Enter", "NumpadEnter"].includes(event.code)) {
        adjustAudio(1);
      }
      return;
    }
    if (event.code === "Escape") {
      if (state.screen === RELEASE_SCREENS.PAUSED) {
        resumeGame();
        dispatch({ type: RELEASE_SHELL_ACTIONS.RESUME });
      } else if (state.screen === RELEASE_SCREENS.RESTART_CONFIRM) {
        dispatch({ type: RELEASE_SHELL_ACTIONS.CANCEL_RESTART });
      }
      return;
    }
    if (["ArrowUp", "KeyW"].includes(event.code)) {
      dispatch({ type: RELEASE_SHELL_ACTIONS.MOVE, delta: -1 });
    } else if (["ArrowDown", "KeyS", "ArrowRight", "KeyD"].includes(event.code)) {
      dispatch({ type: RELEASE_SHELL_ACTIONS.MOVE, delta: 1 });
    } else if (["ArrowLeft", "KeyA"].includes(event.code)) {
      dispatch({ type: RELEASE_SHELL_ACTIONS.MOVE, delta: -1 });
    } else if (["Enter", "NumpadEnter"].includes(event.code)) {
      activate();
    }
  }

  function onClick(event) {
    if (event.button !== 0) return;
    const state = getState();
    if (state.screen === RELEASE_SCREENS.PLAYING) {
      const point = internalPoint(event);
      if (point && point.x >= 372 && point.x < 391 && point.y >= 211 && point.y < 225) {
        openPause(event);
      }
      return;
    }
    consume(event);
    if (state.screen === RELEASE_SCREENS.CONTROLS) {
      dispatch({ type: RELEASE_SHELL_ACTIONS.BACK });
      return;
    }
    const index = indexAtPoint(internalPoint(event), RELEASE_MENU_LAYOUTS[state.screen]);
    if (index === null) return;
    dispatch({ type: RELEASE_SHELL_ACTIONS.SELECT, index });
    if (state.screen === RELEASE_SCREENS.AUDIO) adjustAudio(1);
    else activate();
  }

  function onPointerDown(event) {
    if (getState().screen !== RELEASE_SCREENS.PLAYING) consume(event);
  }

  function onContextMenu(event) {
    if (getState().screen !== RELEASE_SCREENS.PLAYING) consume(event);
  }

  canvas.addEventListener("keydown", onKeyDown, true);
  canvas.addEventListener("pointerdown", onPointerDown, true);
  canvas.addEventListener("click", onClick, true);
  canvas.addEventListener("contextmenu", onContextMenu, true);
  return Object.freeze({
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown, true);
      canvas.removeEventListener("pointerdown", onPointerDown, true);
      canvas.removeEventListener("click", onClick, true);
      canvas.removeEventListener("contextmenu", onContextMenu, true);
    }
  });
}
