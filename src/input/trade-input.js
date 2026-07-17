import { TRADE_STATUSES } from "../simulation/trade.js";
import { clientToInternal } from "../world/hit-testing.js";

const CONTRACT_ACTION = Object.freeze({ x: 16, y: 208, width: 352, height: 46 });

function inside(point, rectangle) {
  return point && point.x >= rectangle.x && point.y >= rectangle.y &&
    point.x < rectangle.x + rectangle.width && point.y < rectangle.y + rectangle.height;
}

export function canAcceptSelectedFoundryContract(world, selectedInfo) {
  const ownerId = String(selectedInfo?.building?.ownerId ?? selectedInfo?.building?.owner ?? "").toUpperCase();
  return ownerId === "FOUNDRY" && world?.trade?.status === TRADE_STATUSES.OFFER_AVAILABLE;
}

export function createTradeInput({ canvas, getWorld, getSelectedInfo, isBuildMenuOpen, isReviewActive, accept }) {
  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function available() {
    return !isReviewActive() && !isBuildMenuOpen() &&
      canAcceptSelectedFoundryContract(getWorld(), getSelectedInfo());
  }

  function onKeyDown(event) {
    if (event.code !== "KeyT" || !available()) return;
    consume(event);
    accept();
  }

  function onClick(event) {
    if (event.button !== 0 || !available()) return;
    const point = clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
    if (!inside(point, CONTRACT_ACTION)) return;
    consume(event);
    accept();
  }

  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("click", onClick);
  return {
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("click", onClick);
    }
  };
}
