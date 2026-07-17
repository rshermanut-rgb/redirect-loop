const STAGE_INDEX = Object.freeze({
  CALM: -1,
  SENSOR_PULSE: 0,
  SKY_SHIFT: 1,
  SHADOW_PASS: 2,
  SIGNAL_BREAKUP: 3
});

const PULSE_PERIOD_BY_STAGE = Object.freeze({
  SENSOR_PULSE: 60,
  SKY_SHIFT: 40,
  SHADOW_PASS: 25,
  SIGNAL_BREAKUP: 15
});

const STAGE_OFFSET = Object.freeze({
  SENSOR_PULSE: 0,
  SKY_SHIFT: 150,
  SHADOW_PASS: 300,
  SIGNAL_BREAKUP: 450
});

function warningState(world) {
  return world?.warnings ?? null;
}

function currentTick(world) {
  return world?.clock?.tick ?? warningState(world)?.tick ?? 0;
}

export function warningStageIndex(world) {
  return STAGE_INDEX[warningState(world)?.status ?? "CALM"] ?? -1;
}

export function warningBadgeFrame(world) {
  return Math.max(0, warningStageIndex(world));
}

export function sensorPulseFrame(world, options = {}) {
  options = options ?? {};
  const warnings = warningState(world);
  const period = PULSE_PERIOD_BY_STAGE[warnings?.status];
  if (!period) return null;
  if (options.reducedMotion) return 2;
  const tick = currentTick(world);
  const start = (warnings.scheduledStartTick ?? tick) + (STAGE_OFFSET[warnings.status] ?? 0);
  const stageElapsed = Math.max(0, tick - start);
  const pulseTick = stageElapsed % period;
  const activeTicks = 12;
  if (pulseTick >= activeTicks) return null;
  return Math.min(5, Math.floor(pulseTick / 2));
}

export function drawWarningSensorPulse(context, assets, position, world, options = {}) {
  const frame = sensorPulseFrame(world, options);
  if (!Number.isInteger(frame)) return false;
  context.drawImage(
    assets.sensorPulse,
    frame * 48,
    0,
    48,
    48,
    Math.trunc(position.x) - 8,
    Math.trunc(position.y),
    48,
    48
  );
  return true;
}

export function shadowPresentation(world, options = {}) {
  options = options ?? {};
  const warnings = warningState(world);
  const stage = warningStageIndex(world);
  if (stage < 2 || !Number.isInteger(warnings?.scheduledStartTick)) return null;
  const shadowStart = warnings.scheduledStartTick + 300;
  const elapsed = Math.max(0, currentTick(world) - shadowStart);
  const progress = options.reducedMotion ? 0.48 : Math.min(1, elapsed / 150);
  return {
    frame: options.reducedMotion ? 2 : Math.min(3, Math.floor(progress * 4)),
    progress
  };
}

function drawWarningLight(context, assets, scene, world, options) {
  const stage = warningStageIndex(world);
  if (stage < 1) return false;
  const frame = Math.min(2, stage - 1);
  const alphaByFrame = [0.18, 0.24, 0.3];
  context.save();
  context.globalAlpha = options.reducedFlash ? Math.min(0.16, alphaByFrame[frame]) : alphaByFrame[frame];
  context.drawImage(
    assets.warningLight,
    frame * 448,
    0,
    448,
    192,
    scene.viewport.x,
    scene.viewport.y,
    448,
    192
  );
  context.restore();
  return true;
}

function drawMovingShadow(context, assets, scene, world, options) {
  const presentation = shadowPresentation(world, options);
  if (!presentation) return false;
  const width = scene.viewport.columns * scene.viewport.tileSize;
  const height = scene.viewport.rows * scene.viewport.tileSize;
  const x = Math.trunc(
    scene.viewport.x + width - 164 - presentation.progress * (width - 132)
  );
  const y = Math.trunc(scene.viewport.y + 14 + presentation.progress * Math.max(24, height - 74));
  context.save();
  context.globalAlpha = options.reducedMotion ? 0.38 : 0.5;
  context.drawImage(
    assets.movingShadow,
    presentation.frame * 96,
    0,
    96,
    64,
    x,
    y,
    96,
    64
  );
  context.restore();
  return true;
}

function drawSignalBreakup(context, assets, scene, world, options) {
  if (warningStageIndex(world) < 3) return false;
  const tick = currentTick(world);
  context.save();
  context.globalAlpha = 0.08;
  for (let y = scene.viewport.y; y < scene.viewport.y + 192; y += 12) {
    for (let x = scene.viewport.x; x < scene.viewport.x + 448; x += 16) {
      context.drawImage(assets.warningScanlines, x, y);
    }
  }
  context.restore();
  if (options.reducedMotion || tick % 20 !== 0) return true;

  const sourceY = scene.viewport.y + 8 + ((tick * 17) % 168);
  const displacement = (Math.floor(tick / 20) % 2 === 0 ? 2 : -2);
  context.drawImage(
    context.canvas,
    scene.viewport.x,
    sourceY,
    448,
    8,
    scene.viewport.x + displacement,
    sourceY,
    448,
    8
  );
  const strip = Math.floor(tick / 20) % 8;
  context.drawImage(assets.glitchStrips, 0, strip * 8, 480, 8, 0, sourceY, 480, 8);
  return true;
}

export function drawWarningWorldEffects(context, assets, scene, world, options = {}) {
  options = options ?? {};
  const normalizedOptions = {
    reducedFlash: options.reducedFlash === true,
    reducedMotion: options.reducedMotion === true
  };
  drawWarningLight(context, assets, scene, world, normalizedOptions);
  drawMovingShadow(context, assets, scene, world, normalizedOptions);
  drawSignalBreakup(context, assets, scene, world, normalizedOptions);
}
