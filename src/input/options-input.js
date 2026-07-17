import { OPTIONS_ACTIONS } from "../ui/options-state.js";
import { clientToInternal } from "../world/hit-testing.js";

export const OPTIONS_HUD_REGION = Object.freeze({ x: 16, y: 208, width: 448, height: 46 });

export const OPTIONS_HUD_CONTROL_ORDER = Object.freeze([
  "music-volume",
  "sfx-volume",
  "reduced-flash",
  "reduced-motion",
  "toggle"
]);

export const OPTIONS_HUD_HITBOXES = Object.freeze({
  "music-volume": Object.freeze({ x: 16, y: 208, width: 104, height: 46 }),
  "sfx-volume": Object.freeze({ x: 120, y: 208, width: 104, height: 46 }),
  "reduced-flash": Object.freeze({ x: 224, y: 208, width: 112, height: 46 }),
  "reduced-motion": Object.freeze({ x: 336, y: 208, width: 96, height: 46 }),
  toggle: Object.freeze({ x: 432, y: 208, width: 32, height: 14 })
});

const CONTROL_ACTIONS = Object.freeze({
  "music-volume": OPTIONS_ACTIONS.CYCLE_MUSIC_VOLUME,
  "sfx-volume": OPTIONS_ACTIONS.CYCLE_SFX_VOLUME,
  "reduced-flash": OPTIONS_ACTIONS.TOGGLE_REDUCED_FLASH,
  "reduced-motion": OPTIONS_ACTIONS.TOGGLE_REDUCED_MOTION,
  toggle: OPTIONS_ACTIONS.TOGGLE_PANEL
});

const OPEN_KEY_ACTIONS = Object.freeze({
  Digit1: OPTIONS_ACTIONS.CYCLE_MUSIC_VOLUME,
  Digit2: OPTIONS_ACTIONS.CYCLE_SFX_VOLUME,
  Digit3: OPTIONS_ACTIONS.TOGGLE_REDUCED_FLASH,
  Digit4: OPTIONS_ACTIONS.TOGGLE_REDUCED_MOTION,
  Escape: OPTIONS_ACTIONS.CLOSE_PANEL
});

function inside(point, rectangle) {
  return point && point.x >= rectangle.x && point.y >= rectangle.y &&
    point.x < rectangle.x + rectangle.width && point.y < rectangle.y + rectangle.height;
}

export function optionsControlAtPoint(point, panelOpen = false) {
  if (inside(point, OPTIONS_HUD_HITBOXES.toggle)) return "toggle";
  if (!panelOpen) return null;
  return OPTIONS_HUD_CONTROL_ORDER.find((id) =>
    id !== "toggle" && inside(point, OPTIONS_HUD_HITBOXES[id])) ?? null;
}

export function createOptionsInput({
  canvas,
  getState,
  dispatch,
  isReviewActive = () => false
}) {
  if (typeof isReviewActive !== "function") {
    throw new Error("Options input isReviewActive must be a function.");
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function internalPoint(event) {
    return clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
  }

  function activate(actionType) {
    dispatch({ type: actionType });
  }

  function onKeyDown(event) {
    if (event.code === "KeyO") {
      consume(event);
      activate(OPTIONS_ACTIONS.TOGGLE_PANEL);
      return;
    }
    const panelOpen = getState()?.panelOpen === true;
    if (!panelOpen) {
      if (isReviewActive()) return;
      return;
    }
    const actionType = OPEN_KEY_ACTIONS[event.code];
    if (!actionType) return;
    consume(event);
    activate(actionType);
  }

  function onClick(event) {
    if (event.button !== 0) return;
    const panelOpen = getState()?.panelOpen === true;
    const controlId = optionsControlAtPoint(internalPoint(event), panelOpen);
    if (!controlId) {
      if (isReviewActive()) return;
      return;
    }
    consume(event);
    activate(CONTROL_ACTIONS[controlId]);
  }

  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("click", onClick);
  return Object.freeze({
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("click", onClick);
    }
  });
}
