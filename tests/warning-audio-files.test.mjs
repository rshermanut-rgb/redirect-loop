import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const FILES = Object.freeze({
  "audio/music/factory_day_loop.wav": 16,
  "audio/music/anomaly_layer.wav": 16,
  "audio/sfx/sensor_ping.wav": 0.65,
  "audio/sfx/warning_rumble.wav": 4
});

function parseWave(buffer) {
  assert.equal(buffer.toString("ascii", 0, 4), "RIFF");
  assert.equal(buffer.toString("ascii", 8, 12), "WAVE");
  let offset = 12;
  let format = null;
  let data = null;
  while (offset + 8 <= buffer.length) {
    const id = buffer.toString("ascii", offset, offset + 4);
    const size = buffer.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      format = {
        encoding: buffer.readUInt16LE(start),
        channels: buffer.readUInt16LE(start + 2),
        sampleRate: buffer.readUInt32LE(start + 4),
        byteRate: buffer.readUInt32LE(start + 8),
        bitsPerSample: buffer.readUInt16LE(start + 14)
      };
    } else if (id === "data") {
      data = buffer.subarray(start, start + size);
    }
    offset = start + size + (size % 2);
  }
  assert.ok(format, "missing fmt chunk");
  assert.ok(data?.length, "missing audio data");
  return { format, data };
}

test("warning audio masters are real mono PCM WAV files with their authored durations", async () => {
  for (const [path, expectedSeconds] of Object.entries(FILES)) {
    const { format, data } = parseWave(await readFile(path));
    assert.deepEqual(format, {
      encoding: 1,
      channels: 1,
      sampleRate: 22050,
      byteRate: 44100,
      bitsPerSample: 16
    }, path);
    const duration = data.length / format.byteRate;
    assert.ok(Math.abs(duration - expectedSeconds) <= 1 / format.sampleRate, path);
    let peak = 0;
    for (let offset = 0; offset < data.length; offset += 2) {
      peak = Math.max(peak, Math.abs(data.readInt16LE(offset)));
    }
    assert.ok(peak > 1000, `${path} is effectively silent`);
    assert.ok(peak < 32767, `${path} clips`);
  }
});

test("warning audio generation recipe and direction remain saved with the prototype", async () => {
  const [recipe, direction] = await Promise.all([
    readFile("scripts/generate_milestone_12_audio.py", "utf8"),
    readFile("audio/prompts/milestone-12-warning-audio.txt", "utf8")
  ]);
  assert.match(recipe, /factory_day_loop\.wav/);
  assert.match(recipe, /anomaly_layer\.wav/);
  assert.match(recipe, /sensor_ping\.wav/);
  assert.match(recipe, /warning_rumble\.wav/);
  assert.match(direction, /restrained/i);
  assert.doesNotMatch(direction, /asteroid impact implemented/i);
});
