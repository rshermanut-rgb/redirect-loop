export const FINALE_AUDIO_STAGES = Object.freeze({
  ASTEROID_VISIBLE: "ASTEROID_VISIBLE",
  INCOMING_CONFIRMED: "INCOMING_CONFIRMED",
  SYSTEM_FAILURE: "SYSTEM_FAILURE",
  NEAR_IMPACT: "NEAR_IMPACT",
  IMPACT: "IMPACT",
  DESTROYED: "DESTROYED",
  ENDING: "ENDING"
});

export const FINALE_AUDIO_EVENT_TYPES = Object.freeze({
  ASTEROID_VISIBLE: "FINALE_ASTEROID_VISIBLE",
  INCOMING_CONFIRMED: "FINALE_INCOMING_CONFIRMED",
  SYSTEM_FAILURE: "FINALE_SYSTEM_FAILURE",
  NEAR_IMPACT: "FINALE_NEAR_IMPACT",
  IMPACT: "FINALE_IMPACT",
  DESTROYED: "FINALE_DESTROYED",
  ENDING: "FINALE_ENDING"
});

export const FINALE_AUDIO_SOURCES = Object.freeze({
  asteroidApproach: "audio/music/asteroid_approach.wav",
  finaleEscalation: "audio/music/finale_escalation.wav",
  impact: "audio/sfx/impact.wav",
  terminalSignalLoss: "audio/sfx/terminal_signal_loss.wav"
});

const STAGE_MIX = Object.freeze({
  [FINALE_AUDIO_STAGES.ASTEROID_VISIBLE]: Object.freeze({ approach: 0.55, escalation: 0, rate: 1 }),
  [FINALE_AUDIO_STAGES.INCOMING_CONFIRMED]: Object.freeze({ approach: 0.65, escalation: 0.3, rate: 1 }),
  [FINALE_AUDIO_STAGES.SYSTEM_FAILURE]: Object.freeze({ approach: 0.7, escalation: 0.5, rate: 1.04 }),
  [FINALE_AUDIO_STAGES.NEAR_IMPACT]: Object.freeze({ approach: 0.75, escalation: 0.8, rate: 1.1 }),
  [FINALE_AUDIO_STAGES.IMPACT]: Object.freeze({ approach: 0, escalation: 0, rate: 1 }),
  [FINALE_AUDIO_STAGES.DESTROYED]: Object.freeze({ approach: 0, escalation: 0, rate: 1 }),
  [FINALE_AUDIO_STAGES.ENDING]: Object.freeze({ approach: 0, escalation: 0, rate: 1 })
});

const EVENT_CUES = Object.freeze({
  [FINALE_AUDIO_EVENT_TYPES.IMPACT]: Object.freeze({ trackId: "impact", gain: 1 }),
  [FINALE_AUDIO_EVENT_TYPES.DESTROYED]: Object.freeze({ trackId: "terminalSignalLoss", gain: 0.85 })
});

const KNOWN_EVENT_TYPES = new Set(Object.values(FINALE_AUDIO_EVENT_TYPES));

const TRACK_DEFINITIONS = Object.freeze([
  Object.freeze({ id: "asteroidApproach", category: "music", loop: true }),
  Object.freeze({ id: "finaleEscalation", category: "music", loop: true }),
  Object.freeze({ id: "impact", category: "sfx", loop: false }),
  Object.freeze({ id: "terminalSignalLoss", category: "sfx", loop: false })
]);

function browserAudioFactory(descriptor) {
  if (typeof globalThis.Audio !== "function") {
    throw new Error("Finale audio requires a browser Audio implementation or an injected audioFactory.");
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
  if (typeof src !== "string" || src.length === 0) throw new Error(`Missing finale audio: ${definition.id}.`);
  const descriptor = { ...definition, src };
  const audio = audioFactory(descriptor);
  if (!audio || typeof audio.play !== "function" || typeof audio.pause !== "function") {
    throw new Error(`Audio factory returned an invalid ${definition.id} track.`);
  }
  audio.loop = definition.loop;
  audio.preload = "auto";
  return { audio, descriptor, playing: false };
}

function setAudioProperty(audio, property, value) {
  try {
    audio[property] = value;
  } catch {
    // Optional audio must never stop the finale if a browser rejects a media property update.
  }
}

function invokePlay(track, rememberLoop) {
  try {
    const result = track.audio.play();
    if (rememberLoop) track.playing = true;
    if (result && typeof result.catch === "function") {
      result.catch(() => {
        if (rememberLoop) track.playing = false;
      });
    }
    return true;
  } catch {
    if (rememberLoop) track.playing = false;
    return false;
  }
}

function pauseTrack(track, rewind = false) {
  try {
    track.audio.pause();
  } catch {
    // Playback is optional; a broken media element is treated as already silent.
  }
  track.playing = false;
  if (rewind) setAudioProperty(track.audio, "currentTime", 0);
}

function synchronizeLoop(track, active, volume, playbackRate = 1) {
  setAudioProperty(track.audio, "volume", Math.max(0, Math.min(1, volume)));
  setAudioProperty(track.audio, "playbackRate", playbackRate);
  if (!active || volume === 0) {
    if (track.playing) pauseTrack(track);
  } else if (!track.playing) {
    invokePlay(track, true);
  }
}

export function createFinaleAudioController({
  audioFactory = browserAudioFactory,
  sources = FINALE_AUDIO_SOURCES,
  musicVolume = 50,
  sfxVolume = 75,
  enabled = true
} = {}) {
  if (typeof audioFactory !== "function") throw new Error("Finale audio requires an audioFactory function.");
  let musicPercent = requirePercentage(musicVolume, "Music volume");
  let sfxPercent = requirePercentage(sfxVolume, "SFX volume");
  let audioEnabled = enabled === true;
  let tracks = null;
  let available = false;
  let initializationFailed = false;
  let unlocked = false;
  let manuallyPaused = false;
  let stopped = false;
  let destroyed = false;
  let finaleState = { currentStageId: null, eventLog: [], clockPaused: false };
  const handledEventIds = new Set();

  function ensureTracks() {
    if (!audioEnabled || destroyed) return false;
    if (available && tracks) return true;
    const created = {};
    try {
      for (const definition of TRACK_DEFINITIONS) {
        created[definition.id] = createTrack(audioFactory, sources, definition);
      }
      tracks = created;
      available = true;
      initializationFailed = false;
      return true;
    } catch {
      Object.values(created).forEach((track) => pauseTrack(track, true));
      tracks = null;
      available = false;
      initializationFailed = true;
      audioEnabled = false;
      return false;
    }
  }

  function playbackAllowed() {
    return audioEnabled && available && unlocked && !manuallyPaused && !stopped &&
      !destroyed && !finaleState.clockPaused;
  }

  function currentMix() {
    return finaleState.currentStageId ? STAGE_MIX[finaleState.currentStageId] : null;
  }

  function applyMix() {
    if (!ensureTracks()) return;
    const mix = currentMix();
    const allowed = playbackAllowed();
    const music = musicPercent / 100;
    synchronizeLoop(
      tracks.asteroidApproach,
      allowed && Boolean(mix?.approach),
      music * (mix?.approach ?? 0)
    );
    synchronizeLoop(
      tracks.finaleEscalation,
      allowed && Boolean(mix?.escalation),
      music * (mix?.escalation ?? 0),
      mix?.rate ?? 1
    );
    setAudioProperty(tracks.impact.audio, "volume", sfxPercent / 100);
    setAudioProperty(tracks.terminalSignalLoss.audio, "volume", sfxPercent * 0.85 / 100);
  }

  function playEvent(event) {
    if (!KNOWN_EVENT_TYPES.has(event?.type) || typeof event.id !== "string" || event.id.length === 0) return;
    if (handledEventIds.has(event.id)) return;
    handledEventIds.add(event.id);
    const cue = EVENT_CUES[event.type];
    if (!cue || !playbackAllowed() || sfxPercent === 0) return;
    const track = tracks[cue.trackId];
    setAudioProperty(track.audio, "volume", sfxPercent * cue.gain / 100);
    setAudioProperty(track.audio, "playbackRate", 1);
    setAudioProperty(track.audio, "currentTime", 0);
    invokePlay(track, false);
  }

  function syncFinaleState(nextState = {}) {
    if (destroyed) return false;
    const currentStageId = nextState.currentStageId ?? nextState.stage ?? nextState.status ?? null;
    if (currentStageId !== null && !Object.hasOwn(STAGE_MIX, currentStageId)) {
      throw new Error(`Unknown finale audio stage: ${currentStageId}.`);
    }
    const eventLog = nextState.eventLog ?? [];
    if (!Array.isArray(eventLog)) throw new Error("Finale audio eventLog must be an array.");
    finaleState = {
      currentStageId,
      eventLog,
      clockPaused: nextState.clockPaused === true
    };
    applyMix();
    eventLog.forEach(playEvent);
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

  function setEnabled(nextEnabled) {
    if (destroyed || typeof nextEnabled !== "boolean") return false;
    audioEnabled = nextEnabled;
    if (!audioEnabled) {
      if (tracks) Object.values(tracks).forEach((track) => pauseTrack(track, true));
      return true;
    }
    initializationFailed = false;
    const ready = ensureTracks();
    applyMix();
    return ready;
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
    if (tracks) Object.values(tracks).forEach((track) => pauseTrack(track, true));
    return true;
  }

  function reset() {
    if (destroyed) return false;
    handledEventIds.clear();
    finaleState = { currentStageId: null, eventLog: [], clockPaused: false };
    stopped = false;
    if (tracks) Object.values(tracks).forEach((track) => pauseTrack(track, true));
    applyMix();
    return true;
  }

  function destroy() {
    if (destroyed) return false;
    if (tracks) Object.values(tracks).forEach((track) => pauseTrack(track, true));
    handledEventIds.clear();
    destroyed = true;
    return true;
  }

  function getSnapshot() {
    return {
      enabled: audioEnabled,
      available,
      initializationFailed,
      unlocked,
      manuallyPaused,
      stopped,
      destroyed,
      musicVolume: musicPercent,
      sfxVolume: sfxPercent,
      currentStageId: finaleState.currentStageId,
      clockPaused: finaleState.clockPaused,
      handledEventCount: handledEventIds.size
    };
  }

  if (audioEnabled) ensureTracks();
  return Object.freeze({
    unlock,
    syncFinaleState,
    setVolumes,
    setEnabled,
    pause,
    resume,
    stop,
    reset,
    destroy,
    getSnapshot
  });
}
