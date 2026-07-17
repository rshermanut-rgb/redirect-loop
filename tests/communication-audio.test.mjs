import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  COMMUNICATION_AUDIO_SOURCES,
  createCommunicationAudioController
} from "../src/audio/communication-audio.js";

function harness({ fail = false } = {}) {
  const calls = [];
  const tracks = new Map();
  function audioFactory(descriptor) {
    if (fail) throw new Error("media unavailable");
    const audio = {
      currentTime: 0,
      loop: false,
      paused: true,
      playbackRate: 1,
      preload: "",
      volume: 1,
      play() {
        this.paused = false;
        calls.push({ action: "play", id: descriptor.id, volume: this.volume, rate: this.playbackRate });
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

const event = (id, type, tick) => ({ id, type, tick });

function world({ paused = false, foundry = [], trade = [], research = [] } = {}) {
  return {
    clock: { paused },
    foundry: { eventLog: foundry },
    trade: { eventLog: trade },
    research: { eventLog: research }
  };
}

function plays(harnessValue, id) {
  return harnessValue.calls.filter((entry) => entry.action === "play" && entry.id === id);
}

test("authoritative Foundry, trade, and Meridian events play restrained cues once", () => {
  const audio = harness();
  const controller = createCommunicationAudioController({ audioFactory: audio.audioFactory });
  assert.equal(audio.tracks.size, 0, "audio elements remain lazy before a player gesture");
  assert.equal(controller.unlock(), true);
  assert.deepEqual(Object.fromEntries([...audio.tracks].map(([id, track]) => [id, track.descriptor.src])),
    COMMUNICATION_AUDIO_SOURCES);

  const state = world({
    foundry: [event("foundry-event-001", "FOUNDRY_CORE_ONLINE", 1)],
    trade: [event("trade-event-002", "TRADE_CONTRACT_ACCEPTED", 2400)],
    research: [event("research-event-001", "MERIDIAN_ANOMALY_DETECTED", 3600)]
  });
  controller.syncWorldState(state);
  controller.syncWorldState(state);

  assert.equal(plays(audio, "factionCommunication").length, 2);
  assert.equal(plays(audio, "meridianScan").length, 1);
  assert.ok(plays(audio, "factionCommunication").every((entry) => entry.volume < 0.4));
  assert.ok(Math.abs(plays(audio, "meridianScan")[0].volume - 0.75 * 0.58) < 1e-12);
  assert.equal(controller.getSnapshot().handledEventCount, 3);
});

test("mute, pause, reset, and optional media failure never replay or alter events", () => {
  const audio = harness();
  const controller = createCommunicationAudioController({
    audioFactory: audio.audioFactory,
    sfxVolume: 0
  });
  controller.unlock();
  const detected = world({
    research: [event("research-event-001", "MERIDIAN_ANOMALY_DETECTED", 3600)]
  });
  controller.syncWorldState(detected);
  controller.setVolumes({ sfxVolume: 75 });
  controller.syncWorldState(detected);
  assert.equal(plays(audio, "meridianScan").length, 0, "muted cues never replay later");

  controller.reset();
  controller.syncWorldState({ ...detected, clock: { paused: true } });
  controller.syncWorldState(detected);
  assert.equal(plays(audio, "meridianScan").length, 0, "paused cues never replay later");

  controller.reset();
  controller.syncWorldState(detected);
  assert.equal(plays(audio, "meridianScan").length, 1);
  assert.deepEqual(controller.getSnapshot(), {
    enabled: true,
    available: true,
    initializationFailed: false,
    unlocked: true,
    destroyed: false,
    clockPaused: false,
    sfxVolume: 75,
    handledEventCount: 1
  });

  const unavailable = createCommunicationAudioController({
    audioFactory: harness({ fail: true }).audioFactory
  });
  assert.doesNotThrow(() => unavailable.unlock());
  assert.doesNotThrow(() => unavailable.syncWorldState(detected));
  assert.equal(unavailable.getSnapshot().initializationFailed, true);
});

test("communication WAV masters and their reproducible direction are deterministic", async () => {
  const expected = {
    "audio/sfx/faction_communication.wav": [9261,
      "a97a388102eebf3aa6b1dc249ba5f8b386316c586b70f7924734ef21f35441bf"],
    "audio/sfx/meridian_scan.wav": [24255,
      "5b6555ffdc1c2ef87a9f4703b853acd9e272520ef2b6b8bf80a1c80c560b842a"]
  };
  for (const [path, [frames, hash]] of Object.entries(expected)) {
    const buffer = await readFile(path);
    assert.equal(buffer.toString("ascii", 0, 4), "RIFF", path);
    assert.equal(buffer.toString("ascii", 8, 12), "WAVE", path);
    assert.equal(buffer.readUInt16LE(22), 1, `${path} channels`);
    assert.equal(buffer.readUInt32LE(24), 22050, `${path} sample rate`);
    assert.equal(buffer.readUInt16LE(34), 16, `${path} bits`);
    assert.equal(buffer.readUInt32LE(40) / 2, frames, `${path} frames`);
    assert.equal(createHash("sha256").update(buffer).digest("hex"), hash, path);
    let peak = 0;
    for (let offset = 44; offset < buffer.length; offset += 2) {
      peak = Math.max(peak, Math.abs(buffer.readInt16LE(offset)));
    }
    assert.ok(peak > 1000 && peak < 32767, `${path} must be audible without clipping`);
  }

  const [script, direction] = await Promise.all([
    readFile("scripts/generate_milestone_14_audio.py", "utf8"),
    readFile("audio/prompts/milestone-14-communication-audio.txt", "utf8")
  ]);
  assert.match(script, /faction_communication\.wav/);
  assert.match(script, /meridian_scan\.wav/);
  assert.match(direction, /restrained/i);
});

test("communication audio remains presentation-only", async () => {
  const source = await readFile("src/audio/communication-audio.js", "utf8");
  assert.doesNotMatch(source, /advanceSimulation|confirmPlacement|grantResource|acceptTrade|setTimeout|Date\./);
});
