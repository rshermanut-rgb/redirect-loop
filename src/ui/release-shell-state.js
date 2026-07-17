export const RELEASE_SCREENS = Object.freeze({
  OPENING: "OPENING",
  PLAYING: "PLAYING",
  PAUSED: "PAUSED",
  CONTROLS: "CONTROLS",
  AUDIO: "AUDIO_ACCESSIBILITY",
  RESTART_CONFIRM: "RESTART_CONFIRM"
});

export const RELEASE_SHELL_ACTIONS = Object.freeze({
  START_GAME: "START_GAME",
  OPEN_PAUSE: "OPEN_PAUSE",
  RESUME: "RESUME",
  OPEN_CONTROLS: "OPEN_CONTROLS",
  OPEN_AUDIO: "OPEN_AUDIO_ACCESSIBILITY",
  OPEN_RESTART_CONFIRM: "OPEN_RESTART_CONFIRM",
  CANCEL_RESTART: "CANCEL_RESTART",
  CONFIRM_RESTART: "CONFIRM_RESTART",
  BACK: "BACK",
  SELECT: "SELECT_RELEASE_MENU_ITEM",
  MOVE: "MOVE_RELEASE_MENU_SELECTION"
});

export const RELEASE_MENU_LENGTHS = Object.freeze({
  [RELEASE_SCREENS.OPENING]: 3,
  [RELEASE_SCREENS.PAUSED]: 4,
  [RELEASE_SCREENS.AUDIO]: 4,
  [RELEASE_SCREENS.RESTART_CONFIRM]: 2
});

export function createReleaseShellState({ skipOpening = false } = {}) {
  return {
    screen: skipOpening ? RELEASE_SCREENS.PLAYING : RELEASE_SCREENS.OPENING,
    selectedIndex: 0,
    returnScreen: skipOpening ? RELEASE_SCREENS.PLAYING : RELEASE_SCREENS.OPENING
  };
}

function screenState(state, screen, selectedIndex = 0, returnScreen = state.returnScreen) {
  return { ...state, screen, selectedIndex, returnScreen };
}

function wrappedIndex(screen, index) {
  const length = RELEASE_MENU_LENGTHS[screen] ?? 0;
  if (length === 0) return 0;
  return ((index % length) + length) % length;
}

export function reduceReleaseShellState(state, action = {}) {
  switch (action.type) {
    case RELEASE_SHELL_ACTIONS.START_GAME:
    case RELEASE_SHELL_ACTIONS.CONFIRM_RESTART:
    case RELEASE_SHELL_ACTIONS.RESUME:
      return screenState(state, RELEASE_SCREENS.PLAYING, 0, RELEASE_SCREENS.PLAYING);
    case RELEASE_SHELL_ACTIONS.OPEN_PAUSE:
      return screenState(state, RELEASE_SCREENS.PAUSED, 0, RELEASE_SCREENS.PAUSED);
    case RELEASE_SHELL_ACTIONS.OPEN_CONTROLS:
      return screenState(
        state,
        RELEASE_SCREENS.CONTROLS,
        0,
        action.returnScreen ?? state.screen
      );
    case RELEASE_SHELL_ACTIONS.OPEN_AUDIO:
      return screenState(
        state,
        RELEASE_SCREENS.AUDIO,
        0,
        action.returnScreen ?? state.screen
      );
    case RELEASE_SHELL_ACTIONS.OPEN_RESTART_CONFIRM:
      return screenState(state, RELEASE_SCREENS.RESTART_CONFIRM, 1, RELEASE_SCREENS.PAUSED);
    case RELEASE_SHELL_ACTIONS.CANCEL_RESTART:
      return screenState(state, RELEASE_SCREENS.PAUSED, 3, RELEASE_SCREENS.PAUSED);
    case RELEASE_SHELL_ACTIONS.BACK:
      return screenState(state, state.returnScreen, 0, state.returnScreen);
    case RELEASE_SHELL_ACTIONS.SELECT:
      return screenState(state, state.screen, wrappedIndex(state.screen, action.index), state.returnScreen);
    case RELEASE_SHELL_ACTIONS.MOVE:
      return screenState(
        state,
        state.screen,
        wrappedIndex(state.screen, state.selectedIndex + (action.delta ?? 0)),
        state.returnScreen
      );
    default:
      return state;
  }
}

