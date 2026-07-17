import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  WARNING_AUDIO_EVENT_TYPES,
  WARNING_AUDIO_SOURCES,
  WARNING_AUDIO_STAGES,
  createWarningAudioController
} from "../src/audio/warning-audio.js";

function createAudioHarness() {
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
        this.paused = false;
        calls.push({
          action: "play",
          id: descriptor.id,
          playbackRate: this.playbackRate,
          volume: this.volume
        });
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

function warningEvent(id, type, tick) {
  return { id, type, tick };
}

function callsFor(harness, action, id) {
  return harness.calls.filter((entry) => entry.action === action && entry.id === id);
}

test("audio tracks use only the four recorded source assets and stay silent before gesture unlock", () => {
  const harness = createAudioHarness();
  const controller = createWarningAudioController({ audioFactory: harness.audioFactory });
  assert.deepEqual(Object.fromEntries([...harness.tracks].map(([id, track]) => [id, track.descriptor.src])),
    WARNING_AUDIO_SOURCES);
  assert.deepEqual([...harness.tracks].map(([id, track]) => [id, track.audio.loop]), [
    ["factoryAmbience", true],
    ["anomalyLayer", true],
    ["sensorPing", false],
    ["warningRumble", true]
  ]);
  assert.deepEqual(harness.calls, []);

  assert.equal(controller.unlock(), true);
  assert.equal(callsFor(harness, "play", "factoryAmbience").length, 1);
  assert.equal(callsFor(harness, "play", "anomalyLayer").length, 0);
  assert.equal(callsFor(harness, "play", "warningRumble").length, 0);
  assert.equal(harness.tracks.get("factoryAmbience").audio.volume, 0.5);
});

test("authoritative warning stages add anomaly music, escalating pings, and the late rumble once", () => {
  const harness = createAudioHarness();
  const controller = createWarningAudioController({ audioFactory: harness.audioFactory });
  controller.unlock();
  const events = [];

  events.push(warningEvent("warning-event-001", WARNING_AUDIO_EVENT_TYPES.SENSOR_PULSE, 4200));
  controller.syncWarningState({ status: WARNING_AUDIO_STAGES.SENSOR_PULSE, eventLog: events });
  assert.equal(callsFor(harness, "play", "anomalyLayer").length, 1);
  assert.equal(callsFor(harness, "play", "sensorPing").at(-1).playbackRate, 1);
  assert.equal(harness.tracks.get("anomalyLayer").audio.volume, 0.125);

  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SENSOR_PULSE, eventLog: events });
  assert.equal(callsFor(harness, "play", "sensorPing").length, 1, "same event replayed");

  events.push(warningEvent("warning-event-002", WARNING_AUDIO_EVENT_TYPES.SKY_SHIFT, 4380));
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SKY_SHIFT, eventLog: events });
  assert.equal(callsFor(harness, "play", "sensorPing").at(-1).playbackRate, 1.08);
  assert.equal(callsFor(harness, "play", "warningRumble").length, 0);

  events.push(warningEvent("warning-event-003", WARNING_AUDIO_EVENT_TYPES.SHADOW_PASS, 4560));
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SHADOW_PASS, eventLog: events });
  assert.equal(callsFor(harness, "play", "sensorPing").at(-1).playbackRate, 1.16);
  assert.equal(callsFor(harness, "play", "warningRumble").length, 1);
  assert.equal(harness.tracks.get("warningRumble").audio.volume, 0.75 * 0.55);

  events.push(warningEvent("warning-event-004", WARNING_AUDIO_EVENT_TYPES.SIGNAL_BREAKUP, 4740));
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SIGNAL_BREAKUP, eventLog: events });
  assert.equal(callsFor(harness, "play", "sensorPing").at(-1).playbackRate, 1.24);
  assert.equal(callsFor(harness, "play", "warningRumble").length, 1, "rumble loop restarted");
  assert.equal(harness.tracks.get("warningRumble").audio.volume, 0.75);
  assert.equal(harness.tracks.get("warningRumble").audio.playbackRate, 1.08);
  assert.equal(controller.getSnapshot().handledEventCount, 4);
});

test("music and SFX percentages remain independent and muted events never replay later", () => {
  const harness = createAudioHarness();
  const controller = createWarningAudioController({ audioFactory: harness.audioFactory });
  controller.unlock();
  controller.setVolumes({ musicVolume: 25, sfxVolume: 0 });
  controller.syncWarningState({
    stage: WARNING_AUDIO_STAGES.SHADOW_PASS,
    eventLog: [warningEvent("muted-event", WARNING_AUDIO_EVENT_TYPES.SHADOW_PASS, 4560)]
  });
  assert.equal(harness.tracks.get("factoryAmbience").audio.volume, 0.25);
  assert.equal(harness.tracks.get("anomalyLayer").audio.volume, 0.15);
  assert.equal(callsFor(harness, "play", "sensorPing").length, 0);
  assert.equal(callsFor(harness, "play", "warningRumble").length, 0);

  controller.setVolumes({ sfxVolume: 100 });
  assert.equal(callsFor(harness, "play", "warningRumble").length, 1);
  controller.syncWarningState({
    stage: WARNING_AUDIO_STAGES.SHADOW_PASS,
    eventLog: [warningEvent("muted-event", WARNING_AUDIO_EVENT_TYPES.SHADOW_PASS, 4560)]
  });
  assert.equal(callsFor(harness, "play", "sensorPing").length, 0);

  controller.setVolumes({ musicVolume: 0 });
  assert.equal(harness.tracks.get("factoryAmbience").audio.paused, true);
  assert.equal(harness.tracks.get("warningRumble").audio.paused, false);
  assert.throws(() => controller.setVolumes({ musicVolume: 101 }), /0 to 100/i);
});

test("clock pause, manual pause, stop, resume, and destroy control recorded tracks safely", () => {
  const harness = createAudioHarness();
  const controller = createWarningAudioController({ audioFactory: harness.audioFactory });
  const eventLog = [warningEvent("shadow", WARNING_AUDIO_EVENT_TYPES.SHADOW_PASS, 4560)];
  controller.unlock();
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SHADOW_PASS, eventLog });

  controller.syncWarningState({
    stage: WARNING_AUDIO_STAGES.SHADOW_PASS,
    eventLog,
    clockPaused: true
  });
  for (const id of ["factoryAmbience", "anomalyLayer", "warningRumble"]) {
    assert.equal(harness.tracks.get(id).audio.paused, true, id);
  }
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SHADOW_PASS, eventLog, clockPaused: false });
  assert.equal(harness.tracks.get("warningRumble").audio.paused, false);

  controller.pause();
  assert.equal(controller.getSnapshot().manuallyPaused, true);
  assert.equal(harness.tracks.get("factoryAmbience").audio.paused, true);
  controller.resume();
  assert.equal(harness.tracks.get("factoryAmbience").audio.paused, false);

  harness.tracks.get("factoryAmbience").audio.currentTime = 12;
  controller.stop();
  assert.equal(harness.tracks.get("factoryAmbience").audio.currentTime, 0);
  assert.equal(harness.tracks.get("factoryAmbience").audio.paused, true);
  controller.resume();
  assert.equal(harness.tracks.get("factoryAmbience").audio.paused, false);

  assert.equal(controller.destroy(), true);
  assert.equal(controller.destroy(), false);
  assert.equal(controller.unlock(), false);
  assert.equal(controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.CALM, eventLog: [] }), false);
  assert.equal(controller.getSnapshot().destroyed, true);
});

test("development reset clears warning event history but preserves unlock and volume preferences", () => {
  const harness = createAudioHarness();
  const controller = createWarningAudioController({
    audioFactory: harness.audioFactory,
    musicVolume: 25,
    sfxVolume: 50
  });
  const eventLog = [warningEvent("warning-event-001", WARNING_AUDIO_EVENT_TYPES.SENSOR_PULSE, 4200)];
  controller.unlock();
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SENSOR_PULSE, eventLog });
  assert.equal(callsFor(harness, "play", "sensorPing").length, 1);
  assert.equal(controller.reset(), true);
  assert.deepEqual(controller.getSnapshot(), {
    unlocked: true,
    manuallyPaused: false,
    stopped: false,
    destroyed: false,
    musicVolume: 25,
    sfxVolume: 50,
    stage: WARNING_AUDIO_STAGES.CALM,
    clockPaused: false,
    handledEventCount: 0
  });
  controller.syncWarningState({ stage: WARNING_AUDIO_STAGES.SENSOR_PULSE, eventLog });
  assert.equal(callsFor(harness, "play", "sensorPing").length, 2);
  controller.destroy();
  assert.equal(controller.reset(), false);
});

test("warning audio has no oscillator, synthesized-tone, simulation, Canvas, or wall-clock dependency", async () => {
  const source = await readFile("src/audio/warning-audio.js", "utf8");
  assert.doesNotMatch(source, /\b(?:AudioContext|Oscillator|createOscillator|webkitAudioContext)\b/);
  assert.doesNotMatch(source, /from\s+["'][^"']*simulation|\b(?:document|canvas|getContext|performance|Date|setTimeout|setInterval)\b/);
});
