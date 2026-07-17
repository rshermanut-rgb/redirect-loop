import { drawBitmapText } from "../ui/bitmap-text.js";

export const FINALE_STAGE_INDEX = Object.freeze({
  DORMANT: -1,
  ASTEROID_VISIBLE: 0,
  INCOMING_CONFIRMED: 1,
  SYSTEM_FAILURE: 2,
  NEAR_IMPACT: 3,
  IMPACT: 4,
  DESTROYED: 5,
  ENDING: 6
});

const ASTEROID_FRAME_SIZE = Object.freeze({ width: 128, height: 96 });
const IMPACT_FRAME_SIZE = Object.freeze({ width: 224, height: 160 });
const DEBRIS_FRAME_SIZE = Object.freeze({ width: 48, height: 40 });

function finaleState(world) {
  return world?.finale ?? null;
}

function currentTick(world) {
  return world?.clock?.tick ?? finaleState(world)?.tick ?? 0;
}

export function finaleStageIndex(world) {
  const stage = finaleState(world)?.currentStageId ?? finaleState(world)?.stage ?? "DORMANT";
  return FINALE_STAGE_INDEX[stage] ?? -1;
}

export function isFinaleTerminal(world) {
  return finaleStageIndex(world) >= FINALE_STAGE_INDEX.IMPACT;
}

export function isFinaleEnding(world) {
  return finaleStageIndex(world) >= FINALE_STAGE_INDEX.ENDING;
}

function configuredTick(world, key, fallback) {
  const finale = finaleState(world);
  const authoredStage = finale?.config?.stages?.find?.((stage) => stage.id === key);
  return authoredStage?.tick ?? finale?.stageTicks?.[key] ?? finale?.schedule?.[key] ?? fallback;
}

export function asteroidPresentation(world, options = {}) {
  const stageIndex = finaleStageIndex(world);
  if (stageIndex < 0 || stageIndex >= FINALE_STAGE_INDEX.IMPACT) return null;

  const tick = currentTick(world);
  const visibleTick = configuredTick(world, "ASTEROID_VISIBLE", 4660);
  const impactTick = configuredTick(world, "IMPACT", 4720);
  const elapsed = Math.max(0, tick - visibleTick);
  const duration = Math.max(1, impactTick - visibleTick);
  const progress = Math.min(1, elapsed / duration);
  const reducedMotion = options?.reducedMotion === true;
  const frame = reducedMotion ? Math.min(5, Math.max(0, stageIndex + 1)) :
    Math.min(5, Math.floor(progress * 6));
  return Object.freeze({
    frame,
    progress,
    x: reducedMotion ? 322 : Math.trunc(354 - progress * 176),
    y: reducedMotion ? 18 : Math.trunc(-10 + progress * 54)
  });
}

export function impactPresentation(world, options = {}) {
  const stageIndex = finaleStageIndex(world);
  if (stageIndex < FINALE_STAGE_INDEX.IMPACT || stageIndex >= FINALE_STAGE_INDEX.ENDING) return null;
  const tick = currentTick(world);
  const impactTick = configuredTick(world, "IMPACT", 4720);
  const elapsed = Math.max(0, tick - impactTick);
  let frame = Math.min(4, elapsed);
  if (options?.reducedFlash === true && frame < 2) frame = 2;
  if (options?.reducedMotion === true && frame > 0) frame = 3;
  return Object.freeze({
    frame,
    alpha: options?.reducedFlash === true ? 0.72 : 1
  });
}

function drawAsteroid(context, assets, scene, world, options) {
  const presentation = asteroidPresentation(world, options);
  if (!presentation) return false;
  context.drawImage(
    assets.asteroidEntry,
    presentation.frame * ASTEROID_FRAME_SIZE.width,
    0,
    ASTEROID_FRAME_SIZE.width,
    ASTEROID_FRAME_SIZE.height,
    scene.viewport.x + presentation.x,
    scene.viewport.y + presentation.y,
    ASTEROID_FRAME_SIZE.width,
    ASTEROID_FRAME_SIZE.height
  );
  return true;
}

function drawFailureDebris(context, assets, scene, world, options) {
  const stageIndex = finaleStageIndex(world);
  if (stageIndex < FINALE_STAGE_INDEX.SYSTEM_FAILURE || stageIndex >= FINALE_STAGE_INDEX.ENDING) {
    return false;
  }
  const tick = currentTick(world);
  const baseFrame = options?.reducedMotion === true ? 4 : Math.floor(tick / 2) % 6;
  const positions = (
    stageIndex >= FINALE_STAGE_INDEX.IMPACT ?
      [[42, 118], [194, 78], [334, 132], [112, 30], [274, 22]] :
      [[78, 126], [286, 112], [204, 34]]
  );
  positions.forEach(([x, y], index) => {
    const frame = (baseFrame + index * 2) % 6;
    context.drawImage(
      assets.finalDebris,
      frame * DEBRIS_FRAME_SIZE.width,
      0,
      DEBRIS_FRAME_SIZE.width,
      DEBRIS_FRAME_SIZE.height,
      scene.viewport.x + x,
      scene.viewport.y + y,
      DEBRIS_FRAME_SIZE.width,
      DEBRIS_FRAME_SIZE.height
    );
  });
  return true;
}

function drawImpact(context, assets, scene, world, options) {
  const presentation = impactPresentation(world, options);
  if (!presentation) return false;
  context.save();
  context.globalAlpha = presentation.alpha;
  context.drawImage(
    assets.impactSequence,
    presentation.frame * IMPACT_FRAME_SIZE.width,
    0,
    IMPACT_FRAME_SIZE.width,
    IMPACT_FRAME_SIZE.height,
    scene.viewport.x + 112,
    scene.viewport.y + 28,
    IMPACT_FRAME_SIZE.width,
    IMPACT_FRAME_SIZE.height
  );
  context.restore();
  return true;
}

function drawDestroyedFeed(context, assets, scene, world, options) {
  if (finaleStageIndex(world) < FINALE_STAGE_INDEX.DESTROYED) return false;
  context.save();
  context.globalAlpha = options?.reducedFlash === true ? 0.92 : 0.86;
  context.drawImage(
    assets.destroyedWorld,
    scene.viewport.x,
    scene.viewport.y,
    448,
    192
  );
  context.restore();
  return true;
}

export function drawFinaleWorldEffects(context, assets, scene, world, options = {}) {
  const normalized = {
    reducedFlash: options?.reducedFlash === true,
    reducedMotion: options?.reducedMotion === true
  };
  drawAsteroid(context, assets, scene, world, normalized);
  drawDestroyedFeed(context, assets, scene, world, normalized);
  drawFailureDebris(context, assets, scene, world, normalized);
  drawImpact(context, assets, scene, world, normalized);
}

export function drawEndingScreen(context, assets) {
  context.drawImage(assets.endingSignalLost, 0, 0, 480, 270);
  drawBitmapText(context, assets, "07:52 / SIGNAL LOST", 240, 72, "center");
  drawBitmapText(context, assets, "PRODUCTION CONTINUED", 240, 112, "center");
  drawBitmapText(context, assets, "UNTIL IMPACT.", 240, 126, "center");
  drawBitmapText(context, assets, "ENTER / NEW GAME", 240, 206, "center");
}
