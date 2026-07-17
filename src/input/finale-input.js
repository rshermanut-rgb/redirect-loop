import { clientToInternal } from "../world/hit-testing.js";

const RESTART_KEYS = new Set(["Enter", "KeyN", "KeyR"]);

function endingVisible(world) {
  return world?.finale?.currentStageId === "ENDING" || world?.finale?.status === "ENDING";
}

export function createFinaleInput({ canvas, getWorld, isReviewActive = () => false, restart }) {
  function onKeyDown(event) {
    if (isReviewActive() || !endingVisible(getWorld()) || !RESTART_KEYS.has(event.code)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restart();
  }

  function onPointerDown(event) {
    if (isReviewActive() || !endingVisible(getWorld())) return;
    const point = clientToInternal(
      event.clientX,
      event.clientY,
      canvas.getBoundingClientRect(),
      { width: canvas.width, height: canvas.height }
    );
    if (point.x < 170 || point.x >= 310 || point.y < 188 || point.y >= 232) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    restart();
  }

  canvas.addEventListener("keydown", onKeyDown, true);
  canvas.addEventListener("pointerdown", onPointerDown, true);

  return {
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown, true);
      canvas.removeEventListener("pointerdown", onPointerDown, true);
    }
  };
}
