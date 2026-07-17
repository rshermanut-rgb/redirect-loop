import { RESEARCH_STATUSES } from "../simulation/research.js";

export const RESEARCH_SENSOR_FRAME_WIDTH = 32;
export const RESEARCH_SENSOR_FRAME_HEIGHT = 48;
export const RESEARCH_SENSOR_FRAME_COUNT = 6;

const MONITORING_SWEEP = Object.freeze([0, 1, 2, 3, 4, 3, 2, 1]);

export function researchSensorFrame(world) {
  if (world?.research?.status === RESEARCH_STATUSES.UNUSUAL_READING) return 5;
  const tick = world?.clock?.tick ?? world?.research?.tick ?? 0;
  return MONITORING_SWEEP[Math.floor(tick / 6) % MONITORING_SWEEP.length];
}

export function drawResearchSensor(context, assets, position, world) {
  if (!assets.researchSensorSweep) return false;
  const frame = researchSensorFrame(world);
  context.drawImage(
    assets.researchSensorSweep,
    frame * RESEARCH_SENSOR_FRAME_WIDTH,
    0,
    RESEARCH_SENSOR_FRAME_WIDTH,
    RESEARCH_SENSOR_FRAME_HEIGHT,
    Math.trunc(position.x),
    Math.trunc(position.y),
    RESEARCH_SENSOR_FRAME_WIDTH,
    RESEARCH_SENSOR_FRAME_HEIGHT
  );
  return true;
}
