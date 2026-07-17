export const WARNING_AUDIO_STAGES = Object.freeze({
  CALM: "CALM",
  SENSOR_PULSE: "SENSOR_PULSE",
  SKY_SHIFT: "SKY_SHIFT",
  SHADOW_PASS: "SHADOW_PASS",
  SIGNAL_BREAKUP: "SIGNAL_BREAKUP"
});

export const WARNING_AUDIO_EVENT_TYPES = Object.freeze({
  SENSOR_PULSE: "WARNING_SENSOR_PULSE",
  SKY_SHIFT: "WARNING_SKY_SHIFT",
  SHADOW_PASS: "WARNING_SHADOW_PASS",
  SIGNAL_BREAKUP: "WARNING_SIGNAL_BREAKUP"
});

export const WARNING_AUDIO_SOURCES = Object.freeze({
  factoryAmbience: "audio/music/factory_day_loop.wav",
  anomalyLayer: "audio/music/anomaly_layer.wav",
  sensorPing: "audio/sfx/sensor_ping.wav",
  warningRumble: "audio/sfx/warning_rumble.wav"
});

const STAGE_MIX = Object.freeze({
  [WARNING_AUDIO_STAGES.CALM]: Object.freeze({ anomaly: 0, rumble: 0, rumbleRate: 1 }),
  [WARNING_AUDIO_STAGES.SENSOR_PULSE]: Object.freeze({ anomaly: 0.25, rumble: 0, rumbleRate: 1 }),
  [WARNING_AUDIO_STAGES.SKY_SHIFT]: Object.freeze({ anomaly: 0.4, rumble: 0, rumbleRate: 1 }),
  [WARNING_AUDIO_STAGES.SHADOW_PASS]: Object.freeze({ anomaly: 0.6, rumble: 0.55, rumbleRate: 1 }),
  [WARNING_AUDIO_STAGES.SIGNAL_BREAKUP]: Object.freeze({ anomaly: 0.85, rumble: 1, rumbleRate: 1.08 })
});

const PING_PLAYBACK_RATES = Object.freeze({
  [WARNING_AUDIO_EVENT_TYPES.SENSOR_PULSE]: 1,
  [WARNING_AUDIO_EVENT_TYPES.SKY_SHIFT]: 1.08,
  [WARNING_AUDIO_EVENT_TYPES.SHADOW_PASS]: 1.16,
  [WARNING_AUDIO_EVENT_TYPES.SIGNAL_BREAKUP]: 1.24
});

const TRACK_DEFINITIONS = Object.freeze([
  Object.freeze({ id: "factoryAmbience", category: "music", loop: true }),
  Object.freeze({ id: "anomalyLayer", category: "music", loop: true }),
  Object.freeze({ id: "sensorPing", category: "sfx", loop: false }),
  Object.freeze({ id: "warningRumble", category: "sfx", loop: true })
]);

function browserAudioFactory(descriptor) {
  if (typeof globalThis.Audio !== "function") {
    throw new Error("Warning audio requires a browser Audio implementation or an injected audioFactory.");
  }
  return new globalThis.Audio(descriptor.src);
}

function requirePercentage(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error(`${label} must be an integer from 0 to 100.`);
  }
  return value;
}

function createTrack(audioFactory, sources, definition) {
  const src = sources[definition.id];
  if (typeof src !== "string" || src.length === 0) {
    throw new Error(`Missing warning audio source: ${definition.id}.`);
  }
  const descriptor = { ...definition, src };
  const audio = audioFactory(descriptor);
  if (!audio || typeof audio.play !== "function" || typeof audio.pause !== "function") {
    throw new Error(`Audio factory returned an invalid ${definition.id} track.`);
  }
  audio.loop = definition.loop;
  audio.preload = "auto";
  return { descriptor, audio, playing: false };
}

function setCurrentTime(audio, value) {
  try {
    audio.currentTime = value;
  } catch {
    // A not-yet-loaded browser track may reject seeking; playback can still continue safely.
  }
}

function invokePlay(track, trackLoopState) {
  try {
    const result = track.audio.play();
    if (trackLoopState) track.playing = true;
    if (result && typeof result.catch === "function") {
      result.catch(() => {
        if (trackLoopState) track.playing = false;
      });
    }
    return true;
  } catch {
    if (trackLoopState) track.playing = false;
    return false;
  }
}

function pauseTrack(track, rewind = false) {
  track.audio.pause();
  track.playing = false;
  if (rewind) setCurrentTime(track.audio, 0);
}

function synchronizeLoop(track, shouldPlay, volume, playbackRate = 1) {
  track.audio.volume = Math.max(0, Math.min(1, volume));
  track.audio.playbackRate = playbackRate;
  if (!shouldPlay || track.audio.volume === 0) {
    if (track.playing) pauseTrack(track);
    return;
  }
  if (!track.playing) invokePlay(track, true);
}

export function createWarningAudioController({
  audioFactory = browserAudioFactory,
  sources = WARNING_AUDIO_SOURCES,
  musicVolume = 50,
  sfxVolume = 75
} = {}) {
  if (typeof audioFactory !== "function") throw new Error("Warning audio requires an audioFactory function.");
  let musicPercent = requirePercentage(musicVolume, "Music volume");
  let sfxPercent = requirePercentage(sfxVolume, "SFX volume");
  const tracks = Object.fromEntries(TRACK_DEFINITIONS.map((definition) => [
    definition.id,
    createTrack(audioFactory, sources, definition)
  ]));
  const handledEventIds = new Set();
  let warningState = {
    stage: WARNING_AUDIO_STAGES.CALM,
    eventLog: [],
    clockPaused: false
  };
  let unlocked = false;
  let manuallyPaused = false;
  let stopped = false;
  let destroyed = false;

  function playbackAllowed() {
    return unlocked && !manuallyPaused && !stopped && !destroyed && !warningState.clockPaused;
  }

  function applyMix() {
    const mix = STAGE_MIX[warningState.stage];
    const allowed = playbackAllowed();
    const music = musicPercent / 100;
    const sfx = sfxPercent / 100;
    synchronizeLoop(tracks.factoryAmbience, allowed, music);
    synchronizeLoop(tracks.anomalyLayer, allowed && mix.anomaly > 0, music * mix.anomaly);
    synchronizeLoop(
      tracks.warningRumble,
      allowed && mix.rumble > 0,
      sfx * mix.rumble,
      mix.rumbleRate
    );
    tracks.sensorPing.audio.volume = sfx;
  }

  function playWarningEvent(event) {
    const playbackRate = PING_PLAYBACK_RATES[event.type];
    if (playbackRate === undefined || typeof event.id !== "string" || event.id.length === 0) return;
    if (handledEventIds.has(event.id)) return;
    handledEventIds.add(event.id);
    if (!playbackAllowed() || sfxPercent === 0) return;
    const ping = tracks.sensorPing;
    ping.audio.volume = sfxPercent / 100;
    ping.audio.playbackRate = playbackRate;
    setCurrentTime(ping.audio, 0);
    invokePlay(ping, false);
  }

  function syncWarningState(nextState) {
    if (destroyed) return false;
    const stage = nextState?.stage ?? nextState?.status ?? WARNING_AUDIO_STAGES.CALM;
    if (!Object.hasOwn(STAGE_MIX, stage)) throw new Error(`Unknown warning audio stage: ${stage}.`);
    const eventLog = nextState?.eventLog ?? [];
    if (!Array.isArray(eventLog)) throw new Error("Warning audio eventLog must be an array.");
    warningState = {
      stage,
      eventLog,
      clockPaused: nextState?.clockPaused === true
    };
    applyMix();
    eventLog.forEach(playWarningEvent);
    return true;
  }

  function setVolumes(nextVolumes = {}) {
    if (destroyed) return false;
    if (nextVolumes.musicVolume !== undefined) {
      musicPercent = requirePercentage(nextVolumes.musicVolume, "Music volume");
    }
    if (nextVolumes.sfxVolume !== undefined) {
      sfxPercent = requirePercentage(nextVolumes.sfxVolume, "SFX volume");
    }
    applyMix();
    return true;
  }

  function unlock() {
    if (destroyed) return false;
    unlocked = true;
    stopped = false;
    applyMix();
    return true;
  }

  function pause() {
    if (destroyed) return false;
    manuallyPaused = true;
    applyMix();
    return true;
  }

  function resume() {
    if (destroyed) return false;
    manuallyPaused = false;
    stopped = false;
    applyMix();
    return true;
  }

  function stop() {
    if (destroyed) return false;
    stopped = true;
    Object.values(tracks).forEach((track) => pauseTrack(track, true));
    return true;
  }

  function reset() {
    if (destroyed) return false;
    handledEventIds.clear();
    warningState = {
      stage: WARNING_AUDIO_STAGES.CALM,
      eventLog: [],
      clockPaused: false
    };
    stopped = false;
    pauseTrack(tracks.anomalyLayer, true);
    pauseTrack(tracks.sensorPing, true);
    pauseTrack(tracks.warningRumble, true);
    applyMix();
    return true;
  }

  function destroy() {
    if (destroyed) return false;
    Object.values(tracks).forEach((track) => pauseTrack(track, true));
    handledEventIds.clear();
    destroyed = true;
    return true;
  }

  function getSnapshot() {
    return {
      unlocked,
      manuallyPaused,
      stopped,
      destroyed,
      musicVolume: musicPercent,
      sfxVolume: sfxPercent,
      stage: warningState.stage,
      clockPaused: warningState.clockPaused,
      handledEventCount: handledEventIds.size
    };
  }

  applyMix();
  return Object.freeze({
    unlock,
    syncWarningState,
    setVolumes,
    pause,
    resume,
    stop,
    reset,
    destroy,
    getSnapshot
  });
}
