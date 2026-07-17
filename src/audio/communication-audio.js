export const COMMUNICATION_AUDIO_SOURCES = Object.freeze({
  factionCommunication: "audio/sfx/faction_communication.wav",
  meridianScan: "audio/sfx/meridian_scan.wav"
});

const EVENT_CUES = Object.freeze({
  FOUNDRY_CORE_ONLINE: Object.freeze({ trackId: "factionCommunication", gain: 0.28, rate: 0.92 }),
  FOUNDRY_EXTRACTION_STARTED: Object.freeze({ trackId: "factionCommunication", gain: 0.3, rate: 0.97 }),
  FOUNDRY_PROCESSING_STARTED: Object.freeze({ trackId: "factionCommunication", gain: 0.32, rate: 1.02 }),
  FOUNDRY_ANNEX_COMPLETED: Object.freeze({ trackId: "factionCommunication", gain: 0.34, rate: 1.07 }),
  FOUNDRY_TRADE_READY: Object.freeze({ trackId: "factionCommunication", gain: 0.38, rate: 1.12 }),
  TRADE_CONTRACT_ACCEPTED: Object.freeze({ trackId: "factionCommunication", gain: 0.34, rate: 1 }),
  TRADE_CONTRACT_COMPLETED: Object.freeze({ trackId: "factionCommunication", gain: 0.4, rate: 1.16 }),
  MERIDIAN_ANOMALY_DETECTED: Object.freeze({ trackId: "meridianScan", gain: 0.58, rate: 1 })
});

const TRACK_DEFINITIONS = Object.freeze([
  Object.freeze({ id: "factionCommunication", category: "sfx" }),
  Object.freeze({ id: "meridianScan", category: "sfx" })
]);

function browserAudioFactory(descriptor) {
  if (typeof globalThis.Audio !== "function") {
    throw new Error("Communication audio requires a browser Audio implementation or injected audioFactory.");
  }
  return new globalThis.Audio(descriptor.src);
}

function requirePercentage(value) {
  if (!Number.isInteger(value) || value < 0 || value > 100) {
    throw new Error("SFX volume must be an integer from 0 to 100.");
  }
  return value;
}

function eventLog(value) {
  return Array.isArray(value?.eventLog) ? value.eventLog : [];
}

function eventType(event) {
  return String(event?.type ?? event?.eventType ?? "").trim().toUpperCase();
}

function eventTick(event) {
  const tick = event?.tick ?? event?.simulationTick;
  return Number.isInteger(tick) && tick >= 0 ? tick : Number.MAX_SAFE_INTEGER;
}

function eventEntries(world) {
  return [
    ...eventLog(world?.foundry).map((event) => ({ channel: "foundry", event })),
    ...eventLog(world?.trade).map((event) => ({ channel: "trade", event })),
    ...eventLog(world?.research).map((event) => ({ channel: "research", event }))
  ].filter(({ event }) => EVENT_CUES[eventType(event)] &&
    typeof event.id === "string" && event.id.length > 0)
    .sort((left, right) => eventTick(left.event) - eventTick(right.event) ||
      `${left.channel}:${left.event.id}`.localeCompare(`${right.channel}:${right.event.id}`));
}

function setAudio(audio, property, value) {
  try {
    audio[property] = value;
  } catch {
    // Optional prototype audio must never interrupt the simulation.
  }
}

function stopTrack(track, rewind = false) {
  try {
    track.audio.pause();
  } catch {
    // A failed optional media element is already effectively silent.
  }
  track.playing = false;
  if (rewind) setAudio(track.audio, "currentTime", 0);
}

export function createCommunicationAudioController({
  audioFactory = browserAudioFactory,
  sources = COMMUNICATION_AUDIO_SOURCES,
  sfxVolume = 75,
  enabled = true
} = {}) {
  if (typeof audioFactory !== "function") throw new Error("Communication audio requires an audioFactory.");
  let sfxPercent = requirePercentage(sfxVolume);
  let audioEnabled = enabled === true;
  let available = false;
  let initializationFailed = false;
  let unlocked = false;
  let destroyed = false;
  let clockPaused = false;
  let tracks = null;
  const handledEventIds = new Set();

  function ensureTracks() {
    if (!audioEnabled || destroyed) return false;
    if (available && tracks) return true;
    const created = {};
    try {
      for (const definition of TRACK_DEFINITIONS) {
        const src = sources[definition.id];
        if (typeof src !== "string" || src.length === 0) throw new Error(`Missing ${definition.id}.`);
        const descriptor = { ...definition, src };
        const audio = audioFactory(descriptor);
        if (!audio || typeof audio.play !== "function" || typeof audio.pause !== "function") {
          throw new Error(`Invalid ${definition.id} audio.`);
        }
        audio.loop = false;
        audio.preload = "auto";
        created[definition.id] = { audio, descriptor, playing: false };
      }
      tracks = created;
      available = true;
      initializationFailed = false;
      return true;
    } catch {
      Object.values(created).forEach((track) => stopTrack(track, true));
      tracks = null;
      available = false;
      initializationFailed = true;
      audioEnabled = false;
      return false;
    }
  }

  function playbackAllowed() {
    return audioEnabled && unlocked && !destroyed && !clockPaused && sfxPercent > 0;
  }

  function playCue(event) {
    const cue = EVENT_CUES[eventType(event)];
    if (!cue || !playbackAllowed() || !ensureTracks()) return;
    const track = tracks[cue.trackId];
    setAudio(track.audio, "volume", sfxPercent * cue.gain / 100);
    setAudio(track.audio, "playbackRate", cue.rate);
    setAudio(track.audio, "currentTime", 0);
    try {
      const result = track.audio.play();
      track.playing = true;
      if (result && typeof result.catch === "function") {
        result.catch(() => { track.playing = false; });
      }
    } catch {
      track.playing = false;
    }
  }

  function syncWorldState(world = {}) {
    const nextPaused = world.clock?.paused === true;
    if (nextPaused && !clockPaused && tracks) {
      Object.values(tracks).forEach((track) => stopTrack(track, true));
    }
    clockPaused = nextPaused;
    for (const entry of eventEntries(world)) {
      const key = `${entry.channel}:${entry.event.id}`;
      if (handledEventIds.has(key)) continue;
      handledEventIds.add(key);
      playCue(entry.event);
    }
    return true;
  }

  function setVolumes({ sfxVolume: nextSfxVolume } = {}) {
    if (nextSfxVolume !== undefined) sfxPercent = requirePercentage(nextSfxVolume);
    if (sfxPercent === 0 && tracks) Object.values(tracks).forEach((track) => stopTrack(track));
    return !destroyed;
  }

  function unlock() {
    if (destroyed) return false;
    unlocked = true;
    ensureTracks();
    return true;
  }

  function reset() {
    if (destroyed) return false;
    handledEventIds.clear();
    clockPaused = false;
    if (tracks) Object.values(tracks).forEach((track) => stopTrack(track, true));
    return true;
  }

  function destroy() {
    if (destroyed) return false;
    if (tracks) Object.values(tracks).forEach((track) => stopTrack(track, true));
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
      destroyed,
      clockPaused,
      sfxVolume: sfxPercent,
      handledEventCount: handledEventIds.size
    };
  }

  return Object.freeze({ destroy, getSnapshot, reset, setVolumes, syncWorldState, unlock });
}
