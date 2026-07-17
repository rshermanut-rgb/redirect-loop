export const VOLUME_STEPS = Object.freeze([0, 25, 50, 75, 100]);

export const OPTIONS_ACTIONS = Object.freeze({
  OPEN_PANEL: "OPEN_OPTIONS_PANEL",
  CLOSE_PANEL: "CLOSE_OPTIONS_PANEL",
  TOGGLE_PANEL: "TOGGLE_OPTIONS_PANEL",
  SET_MUSIC_VOLUME: "SET_MUSIC_VOLUME",
  SET_SFX_VOLUME: "SET_SFX_VOLUME",
  CYCLE_MUSIC_VOLUME: "CYCLE_MUSIC_VOLUME",
  CYCLE_SFX_VOLUME: "CYCLE_SFX_VOLUME",
  SET_REDUCED_FLASH: "SET_REDUCED_FLASH",
  SET_REDUCED_MOTION: "SET_REDUCED_MOTION",
  TOGGLE_REDUCED_FLASH: "TOGGLE_REDUCED_FLASH",
  TOGGLE_REDUCED_MOTION: "TOGGLE_REDUCED_MOTION",
  WORLD_RESET: "WORLD_RESET",
  RESET_SESSION: "RESET_SESSION"
});

export const DEFAULT_OPTIONS_STATE = Object.freeze({
  panelOpen: false,
  musicVolume: 50,
  sfxVolume: 75,
  reducedFlash: false,
  reducedMotion: false
});

function validVolume(value) {
  return VOLUME_STEPS.includes(value);
}

function requireBoolean(value, label) {
  if (typeof value !== "boolean") throw new Error(`${label} must be boolean.`);
  return value;
}

function requireVolume(value, label) {
  if (!validVolume(value)) {
    throw new Error(`${label} must be one of ${VOLUME_STEPS.join(", ")}.`);
  }
  return value;
}

export function createOptionsState(overrides = {}) {
  return {
    panelOpen: requireBoolean(overrides.panelOpen ?? DEFAULT_OPTIONS_STATE.panelOpen, "Panel open"),
    musicVolume: requireVolume(
      overrides.musicVolume ?? DEFAULT_OPTIONS_STATE.musicVolume,
      "Music volume"
    ),
    sfxVolume: requireVolume(overrides.sfxVolume ?? DEFAULT_OPTIONS_STATE.sfxVolume, "SFX volume"),
    reducedFlash: requireBoolean(
      overrides.reducedFlash ?? DEFAULT_OPTIONS_STATE.reducedFlash,
      "Reduced flash"
    ),
    reducedMotion: requireBoolean(
      overrides.reducedMotion ?? DEFAULT_OPTIONS_STATE.reducedMotion,
      "Reduced motion"
    )
  };
}

function update(state, key, value) {
  return state[key] === value ? state : { ...state, [key]: value };
}

function cycleVolume(value, direction = 1) {
  const currentIndex = VOLUME_STEPS.indexOf(value);
  if (currentIndex < 0) throw new Error("Options state contains an unsupported volume.");
  const step = Math.sign(Number.isInteger(direction) ? direction : 1);
  if (step === 0) return value;
  const nextIndex = (currentIndex + step + VOLUME_STEPS.length) % VOLUME_STEPS.length;
  return VOLUME_STEPS[nextIndex];
}

export function reduceOptionsState(state = DEFAULT_OPTIONS_STATE, action = {}) {
  switch (action.type) {
    case OPTIONS_ACTIONS.OPEN_PANEL:
      return update(state, "panelOpen", true);
    case OPTIONS_ACTIONS.CLOSE_PANEL:
      return update(state, "panelOpen", false);
    case OPTIONS_ACTIONS.TOGGLE_PANEL:
      return update(state, "panelOpen", !state.panelOpen);
    case OPTIONS_ACTIONS.SET_MUSIC_VOLUME:
      return validVolume(action.volume) ? update(state, "musicVolume", action.volume) : state;
    case OPTIONS_ACTIONS.SET_SFX_VOLUME:
      return validVolume(action.volume) ? update(state, "sfxVolume", action.volume) : state;
    case OPTIONS_ACTIONS.CYCLE_MUSIC_VOLUME:
      return update(state, "musicVolume", cycleVolume(state.musicVolume, action.direction));
    case OPTIONS_ACTIONS.CYCLE_SFX_VOLUME:
      return update(state, "sfxVolume", cycleVolume(state.sfxVolume, action.direction));
    case OPTIONS_ACTIONS.SET_REDUCED_FLASH:
      return typeof action.enabled === "boolean" ? update(state, "reducedFlash", action.enabled) : state;
    case OPTIONS_ACTIONS.SET_REDUCED_MOTION:
      return typeof action.enabled === "boolean" ? update(state, "reducedMotion", action.enabled) : state;
    case OPTIONS_ACTIONS.TOGGLE_REDUCED_FLASH:
      return update(state, "reducedFlash", !state.reducedFlash);
    case OPTIONS_ACTIONS.TOGGLE_REDUCED_MOTION:
      return update(state, "reducedMotion", !state.reducedMotion);
    case OPTIONS_ACTIONS.WORLD_RESET:
    case OPTIONS_ACTIONS.RESET_SESSION:
      return state;
    default:
      return state;
  }
}
