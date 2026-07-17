const CONTROL_ORDER = Object.freeze(["pause", "speed-1", "speed-2"]);

export const SIMULATION_CONTROL_HITBOXES = Object.freeze({
  pause: Object.freeze({ x: 372, y: 211, width: 19, height: 14 }),
  "speed-1": Object.freeze({ x: 392, y: 211, width: 25, height: 14 }),
  "speed-2": Object.freeze({ x: 418, y: 211, width: 25, height: 14 })
});

function inside(point, rectangle) {
  return point && point.x >= rectangle.x && point.y >= rectangle.y &&
    point.x < rectangle.x + rectangle.width && point.y < rectangle.y + rectangle.height;
}

export function simulationControlAtPoint(point) {
  return CONTROL_ORDER.find((id) => inside(point, SIMULATION_CONTROL_HITBOXES[id])) ?? null;
}

export function formatSimulationElapsed(clock) {
  if (!clock || !Number.isInteger(clock.tick) || !Number.isInteger(clock.ticksPerSecond) ||
      clock.ticksPerSecond <= 0) return "00:00";
  const totalSeconds = Math.floor(clock.tick / clock.ticksPerSecond);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function simulationControlLabels(clock) {
  return {
    pause: clock?.paused ? "[P]" : " P ",
    speed1: !clock?.paused && clock?.speed === 1 ? "[1X]" : " 1X ",
    speed2: !clock?.paused && clock?.speed === 2 ? "[2X]" : " 2X "
  };
}
