const MICROSECONDS_PER_SECOND = 1_000_000;

function validateConfig(config) {
  if (!Number.isInteger(config?.ticksPerSecond) || config.ticksPerSecond <= 0 ||
      MICROSECONDS_PER_SECOND % config.ticksPerSecond !== 0) {
    throw new Error("Simulation ticks per second must divide one second exactly.");
  }
  if (!Number.isInteger(config.maxFrameDeltaMs) || config.maxFrameDeltaMs <= 0) {
    throw new Error("Simulation maximum frame delta must be a positive integer number of milliseconds.");
  }
  if (!Array.isArray(config.supportedSpeeds) || config.supportedSpeeds.length !== 2 ||
      config.supportedSpeeds[0] !== 1 || config.supportedSpeeds[1] !== 2) {
    throw new Error("Simulation clock supports exactly 1x and 2x speeds.");
  }
  if (!config.supportedSpeeds.includes(config.defaultSpeed)) {
    throw new Error("Simulation default speed must be supported.");
  }
}

export function createSimulationClock(config) {
  validateConfig(config);
  return {
    tick: 0,
    speed: config.defaultSpeed,
    paused: false,
    accumulatorMicroseconds: 0,
    ticksPerSecond: config.ticksPerSecond,
    tickDurationMicroseconds: MICROSECONDS_PER_SECOND / config.ticksPerSecond,
    maxFrameDeltaMicroseconds: config.maxFrameDeltaMs * 1000,
    supportedSpeeds: [...config.supportedSpeeds],
    defaultSpeed: config.defaultSpeed
  };
}

export function advanceClockFrame(clock, realDeltaMs) {
  if (typeof realDeltaMs !== "number" || !Number.isFinite(realDeltaMs) || realDeltaMs < 0) {
    throw new Error("Simulation frame delta must be a finite non-negative number.");
  }
  if (clock.paused || realDeltaMs === 0) {
    return { clock, ticks: 0, clampedDeltaMicroseconds: 0 };
  }

  const realDeltaMicroseconds = Math.floor(realDeltaMs * 1000);
  const clampedDeltaMicroseconds = Math.min(realDeltaMicroseconds, clock.maxFrameDeltaMicroseconds);
  const accumulated = clock.accumulatorMicroseconds + clampedDeltaMicroseconds * clock.speed;
  const ticks = Math.floor(accumulated / clock.tickDurationMicroseconds);
  return {
    clock: {
      ...clock,
      tick: clock.tick + ticks,
      accumulatorMicroseconds: accumulated - ticks * clock.tickDurationMicroseconds
    },
    ticks,
    clampedDeltaMicroseconds
  };
}

export function setClockSpeed(clock, speed) {
  if (!clock.supportedSpeeds.includes(speed)) {
    throw new Error(`Unsupported simulation speed: ${speed}.`);
  }
  return speed === clock.speed ? clock : { ...clock, speed };
}

export function setClockPaused(clock, paused) {
  if (typeof paused !== "boolean") throw new Error("Simulation pause state must be boolean.");
  return paused === clock.paused ? clock : { ...clock, paused };
}

export function toggleClockPause(clock) {
  return { ...clock, paused: !clock.paused };
}

export function resetSimulationClock(clock) {
  return {
    ...clock,
    tick: 0,
    speed: clock.defaultSpeed,
    paused: false,
    accumulatorMicroseconds: 0
  };
}
