import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  advanceClockFrame,
  createSimulationClock,
  resetSimulationClock,
  setClockPaused,
  setClockSpeed,
  toggleClockPause
} from "../src/simulation/simulation-clock.js";

const production = JSON.parse(await readFile("data/production.json", "utf8"));

test("fixed clock advances deterministic integer ticks at 1x and 2x", () => {
  const initial = createSimulationClock(production.clock);
  assert.equal(advanceClockFrame(initial, 99).ticks, 0);
  const oneX = advanceClockFrame(initial, 100);
  assert.equal(oneX.ticks, 1);
  assert.equal(oneX.clock.tick, 1);
  assert.equal(oneX.clock.accumulatorMicroseconds, 0);

  const twoXClock = setClockSpeed(initial, 2);
  const twoX = advanceClockFrame(twoXClock, 50);
  assert.equal(twoX.ticks, 1);
  assert.equal(twoX.clock.tick, oneX.clock.tick);
  assert.equal(twoX.clock.accumulatorMicroseconds, oneX.clock.accumulatorMicroseconds);
  assert.throws(() => setClockSpeed(initial, 0), /unsupported simulation speed/i);
});

test("pause stops all clock progress without discarding prior fractional progress", () => {
  const initial = createSimulationClock(production.clock);
  const partial = advanceClockFrame(initial, 50).clock;
  const paused = setClockPaused(partial, true);
  const stopped = advanceClockFrame(paused, 10_000);
  assert.equal(stopped.clock, paused);
  assert.equal(stopped.ticks, 0);
  assert.equal(stopped.clock.tick, 0);
  assert.equal(stopped.clock.accumulatorMicroseconds, 50_000);

  const resumed = advanceClockFrame(toggleClockPause(stopped.clock), 50);
  assert.equal(resumed.ticks, 1);
  assert.equal(resumed.clock.tick, 1);
});

test("inactive-tab catch-up is bounded to the authored 250 millisecond frame delta", () => {
  const initial = createSimulationClock(production.clock);
  const boundedOneX = advanceClockFrame(initial, 60_000);
  assert.equal(boundedOneX.clampedDeltaMicroseconds, 250_000);
  assert.equal(boundedOneX.ticks, 2);
  assert.equal(boundedOneX.clock.accumulatorMicroseconds, 50_000);

  const boundedTwoX = advanceClockFrame(setClockSpeed(initial, 2), 60_000);
  assert.equal(boundedTwoX.clampedDeltaMicroseconds, 250_000);
  assert.equal(boundedTwoX.ticks, 5);
  assert.equal(boundedTwoX.clock.accumulatorMicroseconds, 0);
});

test("clock reset restores tick zero, normal speed, unpaused state, and no remainder", () => {
  const advanced = advanceClockFrame(setClockSpeed(createSimulationClock(production.clock), 2), 75).clock;
  const paused = setClockPaused(advanced, true);
  assert.deepEqual(resetSimulationClock(paused), createSimulationClock(production.clock));
});
