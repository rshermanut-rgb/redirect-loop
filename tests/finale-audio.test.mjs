import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  FINALE_AUDIO_EVENT_TYPES,
  FINALE_AUDIO_SOURCES,
  FINALE_AUDIO_STAGES,
  createFinaleAudioController
} from "../src/audio/finale-audio.js";

const FINALE_SEQUENCE = Object.freeze([
  [FINALE_AUDIO_STAGES.ASTEROID_VISIBLE, 4660, FINALE_AUDIO_EVENT_TYPES.ASTEROID_VISIBLE],
  [FINALE_AUDIO_STAGES.INCOMING_CONFIRMED, 4680, FINALE_AUDIO_EVENT_TYPES.INCOMING_CONFIRMED],
  [FINALE_AUDIO_STAGES.SYSTEM_FAILURE, 4700, FINALE_AUDIO_EVENT_TYPES.SYSTEM_FAILURE],
  [FINALE_AUDIO_STAGES.NEAR_IMPACT, 4715, FINALE_AUDIO_EVENT_TYPES.NEAR_IMPACT],
  [FINALE_AUDIO_STAGES.IMPACT, 4720, FINALE_AUDIO_EVENT_TYPES.IMPACT],
  [FINALE_AUDIO_STAGES.DESTROYED, 4724, FINALE_AUDIO_EVENT_TYPES.DESTROYED],
  [FINALE_AUDIO_STAGES.ENDING, 4730, FINALE_AUDIO_EVENT_TYPES.ENDING]
]);

function createAudioHarness({ playFailure = null } = {}) {
  const calls = [];
  const tracks = new Map();
  function audioFactory(descriptor) {
    const audio = {
      currentTime: 0,
      loop: false,
      paused: true,
      playbackRate: 1,
      preload: "",
      volume: 1,
      play() {
        calls.push({
          action: "play",
          id: descriptor.id,
          playbackRate: this.playbackRate,
          volume: this.volume
        });
        if (playFailure === "throw") throw new Error("media failure");
        if (playFailure === "reject") return Promise.reject(new Error("media rejection"));
        this.paused = false;
        return Promise.resolve();
      },
      pause() {
        this.paused = true;
        calls.push({ action: "pause", id: descriptor.id });
      }
    };
    tracks.set(descriptor.id, { audio, descriptor });
    return audio;
  }
  return { audioFactory, calls, tracks };
}

function finaleEvent(index) {
  const [stage, tick, type] = FINALE_SEQUENCE[index];
  return { id: `finale-event-${String(index + 1).padStart(3, "0")}`, stage, tick, type };
}

function callsFor(harness, action, id) {
  return harness.calls.filter((entry) => entry.action === action && entry.id === id);
}

test("finale adapter exposes the exact seven canonical stages and event types", () => {
  assert.deepEqual(Object.values(FINALE_AUDIO_STAGES), FINALE_SEQUENCE.map(([stage]) => stage));
  assert.deepEqual(Object.values(FINALE_AUDIO_EVENT_TYPES), FINALE_SEQUENCE.map(([, , type]) => type));
  assert.deepEqual(FINALE_SEQUENCE.map(([, tick]) => tick), [4660, 4680, 4700, 4715, 4720, 4724, 4730]);
});

test("authoritative finale stages mix four new masters without duplicating warning audio", () => {
  const harness = createAudioHarness();
  const controller = createFinaleAudioController({ audioFactory: harness.audioFactory });
  assert.deepEqual(Object.fromEntries([...harness.tracks].map(([id, track]) => [id, track.descriptor.src])),
    FINALE_AUDIO_SOURCES);
  assert.deepEqual([...harness.tracks.keys()], [
    "asteroidApproach",
    "finaleEscalation",
    "impact",
    "terminalSignalLoss"
  ]);
  assert.ok([...harness.tracks.values()].every((track) => !/factory|anomaly|warning_rumble/.test(
    track.descriptor.src
  )));

  controller.unlock();
  const eventLog = [];
  for (let index = 0; index < FINALE_SEQUENCE.length; index += 1) {
    const [currentStageId] = FINALE_SEQUENCE[index];
    eventLog.push(finaleEvent(index));
    controller.syncFinaleState({ currentStageId, eventLog });
    controller.syncFinaleState({ currentStageId, eventLog });

    if (currentStageId === FINALE_AUDIO_STAGES.ASTEROID_VISIBLE) {
      assert.equal(callsFor(harness, "play", "asteroidApproach").length, 1);
      assert.equal(harness.tracks.get("asteroidApproach").audio.volume, 0.5 * 0.55);
    } else if (currentStageId === FINALE_AUDIO_STAGES.INCOMING_CONFIRMED) {
      assert.equal(callsFor(harness, "play", "asteroidApproach").length, 1);
      assert.equal(callsFor(harness, "play", "finaleEscalation").length, 1);
      assert.equal(harness.tracks.get("finaleEscalation").audio.volume, 0.5 * 0.3);
    } else if (currentStageId === FINALE_AUDIO_STAGES.SYSTEM_FAILURE) {
      assert.equal(harness.tracks.get("asteroidApproach").audio.volume, 0.5 * 0.7);
      assert.equal(harness.tracks.get("finaleEscalation").audio.volume, 0.5 * 0.5);
      assert.equal(harness.tracks.get("finaleEscalation").audio.playbackRate, 1.04);
    } else if (currentStageId === FINALE_AUDIO_STAGES.NEAR_IMPACT) {
      assert.equal(harness.tracks.get("asteroidApproach").audio.volume, 0.5 * 0.75);
      assert.equal(harness.tracks.get("finaleEscalation").audio.volume, 0.5 * 0.8);
      assert.equal(harness.tracks.get("finaleEscalation").audio.playbackRate, 1.1);
    } else if (currentStageId === FINALE_AUDIO_STAGES.IMPACT) {
      assert.equal(harness.tracks.get("asteroidApproach").audio.paused, true);
      assert.equal(harness.tracks.get("finaleEscalation").audio.paused, true);
      assert.equal(callsFor(harness, "play", "impact").length, 1);
      assert.equal(harness.tracks.get("impact").audio.volume, 0.75);
    } else if (currentStageId === FINALE_AUDIO_STAGES.DESTROYED) {
      assert.equal(callsFor(harness, "play", "terminalSignalLoss").length, 1);
      assert.equal(harness.tracks.get("terminalSignalLoss").audio.volume, 0.75 * 0.85);
    }
  }
  assert.equal(controller.getSnapshot().handledEventCount, 7);
  assert.equal(callsFor(harness, "play", "impact").length, 1);
  assert.equal(callsFor(harness, "play", "terminalSignalLoss").length, 1);
});

test("music and SFX volume, pause, and reset remain independent and deterministic", () => {
  const harness = createAudioHarness();
  const controller = createFinaleAudioController({
    audioFactory: harness.audioFactory,
    musicVolume: 25,
    sfxVolume: 50
  });
  controller.unlock();
  const approachLog = FINALE_SEQUENCE.slice(0, 4).map((_, index) => finaleEvent(index));
  controller.syncFinaleState({ currentStageId: FINALE_AUDIO_STAGES.NEAR_IMPACT, eventLog: approachLog });
  assert.equal(harness.tracks.get("asteroidApproach").audio.volume, 0.25 * 0.75);
  assert.equal(harness.tracks.get("finaleEscalation").audio.volume, 0.25 * 0.8);

  controller.setVolumes({ musicVolume: 100 });
  assert.equal(harness.tracks.get("asteroidApproach").audio.volume, 0.75);
  assert.equal(harness.tracks.get("impact").audio.volume, 0.5);
  controller.syncFinaleState({
    currentStageId: FINALE_AUDIO_STAGES.NEAR_IMPACT,
    eventLog: approachLog,
    clockPaused: true
  });
  assert.equal(harness.tracks.get("asteroidApproach").audio.paused, true);
  assert.equal(harness.tracks.get("finaleEscalation").audio.paused, true);

  const impactLog = [...approachLog, finaleEvent(4)];
  controller.syncFinaleState({ currentStageId: FINALE_AUDIO_STAGES.IMPACT, eventLog: impactLog });
  assert.equal(callsFor(harness, "play", "impact").length, 1);
  assert.equal(harness.tracks.get("impact").audio.volume, 0.5);

  assert.equal(controller.reset(), true);
  assert.deepEqual(controller.getSnapshot(), {
    enabled: true,
    available: true,
    initializationFailed: false,
    unlocked: true,
    manuallyPaused: false,
    stopped: false,
    destroyed: false,
    musicVolume: 100,
    sfxVolume: 50,
    currentStageId: null,
    clockPaused: false,
    handledEventCount: 0
  });
  assert.equal(harness.tracks.get("impact").audio.currentTime, 0);
  controller.syncFinaleState({ currentStageId: FINALE_AUDIO_STAGES.IMPACT, eventLog: impactLog });
  assert.equal(callsFor(harness, "play", "impact").length, 2);
});

test("disabled, missing, throwing, or rejected optional audio never interrupts state sync", async () => {
  let factoryCalls = 0;
  const disabled = createFinaleAudioController({
    enabled: false,
    audioFactory() {
      factoryCalls += 1;
      throw new Error("audio unavailable");
    }
  });
  assert.equal(factoryCalls, 0);
  assert.equal(disabled.unlock(), true);
  assert.equal(disabled.syncFinaleState({
    currentStageId: FINALE_AUDIO_STAGES.IMPACT,
    eventLog: [finaleEvent(4)]
  }), true);
  assert.equal(factoryCalls, 0);
  assert.equal(disabled.getSnapshot().handledEventCount, 1);
  assert.equal(disabled.setEnabled(true), false);
  assert.equal(disabled.getSnapshot().enabled, false);
  assert.equal(disabled.getSnapshot().initializationFailed, true);

  for (const playFailure of ["throw", "reject"]) {
    const harness = createAudioHarness({ playFailure });
    const controller = createFinaleAudioController({ audioFactory: harness.audioFactory });
    assert.doesNotThrow(() => controller.unlock());
    assert.doesNotThrow(() => controller.syncFinaleState({
      currentStageId: FINALE_AUDIO_STAGES.IMPACT,
      eventLog: [finaleEvent(4)]
    }));
    await Promise.resolve();
    assert.equal(controller.getSnapshot().handledEventCount, 1);
  }
});

test("generated finale WAV masters are deterministic mono 16-bit 22050 Hz files", async () => {
  const expected = {
    "audio/music/asteroid_approach.wav": [88_200, "ece527c5eecf9d65b506c4daab2be7ca296bc123b86bf96ff477f64eae96be6b"],
    "audio/music/finale_escalation.wav": [44_100, "7c7a47a921611fe0d0a34e4fa431b97f6e9cc8532be2d1c8297089d132a1a21a"],
    "audio/sfx/impact.wav": [61_740, "e48feda1bb16f4106f0cbc4d66fc53a43582afba7aaba9370b06bb08d2e3eea4"],
    "audio/sfx/terminal_signal_loss.wav": [26_460, "0cfe74c2847e6628b331e4ae44ea912537c480593b3c2c58d6f1e9d3f8ec92a6"]
  };
  for (const [path, [expectedFrames, expectedHash]] of Object.entries(expected)) {
    const buffer = await readFile(path);
    assert.equal(buffer.toString("ascii", 0, 4), "RIFF", path);
    assert.equal(buffer.toString("ascii", 8, 12), "WAVE", path);
    assert.equal(buffer.readUInt16LE(22), 1, `${path} channels`);
    assert.equal(buffer.readUInt32LE(24), 22_050, `${path} rate`);
    assert.equal(buffer.readUInt16LE(34), 16, `${path} bits`);
    assert.equal(buffer.readUInt32LE(40) / 2, expectedFrames, `${path} frames`);
    assert.equal(createHash("sha256").update(buffer).digest("hex"), expectedHash, `${path} hash`);
  }
});

test("finale audio and its generator have no simulation, oscillator, Canvas, or wall-clock dependency", async () => {
  const [controller, generator] = await Promise.all([
    readFile("src/audio/finale-audio.js", "utf8"),
    readFile("scripts/generate_milestone_13_audio.py", "utf8")
  ]);
  assert.doesNotMatch(controller, /from\s+["'][^"']*simulation|\b(?:AudioContext|Oscillator|createOscillator|document|canvas|getContext|performance|Date|setTimeout|setInterval)\b/);
  assert.doesNotMatch(generator, /\b(?:time\.time|datetime|secrets|SystemRandom)\b/);
  assert.match(generator, /1301/);
  assert.match(generator, /1304/);
});
