import { clientToInternal, screenToTile } from "../world/hit-testing.js";

const NUMBER_KEYS = new Map([
  ["Digit1", 0], ["Numpad1", 0],
  ["Digit2", 1], ["Numpad2", 1],
  ["Digit3", 2], ["Numpad3", 2],
  ["Digit4", 3], ["Numpad4", 3],
  ["Digit5", 4], ["Numpad5", 4],
  ["Digit6", 5], ["Numpad6", 5]
]);

function inside(point, rectangle) {
  return point && point.x >= rectangle.x && point.y >= rectangle.y &&
    point.x < rectangle.x + rectangle.width && point.y < rectangle.y + rectangle.height;
}

function menuEntries(catalog) {
  return [...catalog.items, catalog.cancel];
}

export function buildMenuEntryAtPoint(point, catalog) {
  if (!point) return null;
  const { x, y, size, stride, count } = catalog.layout.slots;
  if (point.y < y || point.y >= y + size) return null;
  for (let index = 0; index < count; index += 1) {
    const slotX = x + index * stride;
    if (point.x >= slotX && point.x < slotX + size) return menuEntries(catalog)[index] ?? null;
  }
  return null;
}

export function createBuildingPlacementInput({
  canvas,
  scene,
  catalog,
  getViewState,
  getPlacementState,
  isReviewActive,
  dispatchPlacement,
  attemptPlacement,
  resetSession,
  developmentResetEnabled = false
}) {
  function internalPoint(event) {
    return clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
  }

  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onPointerMove(event) {
    if (isReviewActive()) return;
    const state = getPlacementState();
    if (!state.menuOpen) return;
    const entry = buildMenuEntryAtPoint(internalPoint(event), catalog);
    dispatchPlacement({ type: "HOVER_BUILD_ITEM", itemId: entry?.id ?? null });
  }

  function onPointerLeave() {
    if (!getPlacementState().menuOpen) return;
    dispatchPlacement({ type: "HOVER_BUILD_ITEM", itemId: null });
  }

  function onClick(event) {
    if (event.button !== 0 || isReviewActive()) return;
    const point = internalPoint(event);
    const state = getPlacementState();
    if (!state.menuOpen && inside(point, catalog.layout.openButton)) {
      consume(event);
      dispatchPlacement({ type: "TOGGLE_BUILD_MENU" });
      return;
    }
    if (state.menuOpen) {
      const entry = buildMenuEntryAtPoint(point, catalog);
      if (entry) {
        consume(event);
        if (entry.id === catalog.cancel.id) {
          dispatchPlacement({ type: "ACTIVATE_CANCEL", tile: getViewState().hoveredTile });
        } else {
          dispatchPlacement({ type: "SELECT_BUILD_ITEM", itemId: entry.id });
        }
        return;
      }
      if (inside(point, catalog.layout.menu)) {
        consume(event);
        return;
      }
    }
    if (!state.selectedItemId) return;
    const tile = screenToTile(point, getViewState().camera, scene);
    if (!tile) return;
    consume(event);
    attemptPlacement(tile);
  }

  function onContextMenu(event) {
    if (isReviewActive() || !getPlacementState().selectedItemId) return;
    consume(event);
    dispatchPlacement({ type: "CANCEL_ACTIVE_PLACEMENT", tile: getViewState().hoveredTile });
  }

  function onKeyDown(event) {
    if (isReviewActive()) return;
    if (event.code === "KeyB") {
      consume(event);
      dispatchPlacement({ type: "TOGGLE_BUILD_MENU" });
      return;
    }
    const itemIndex = NUMBER_KEYS.get(event.code);
    if (itemIndex !== undefined && getPlacementState().menuOpen) {
      consume(event);
      const item = catalog.items[itemIndex];
      if (item) dispatchPlacement({ type: "SELECT_BUILD_ITEM", itemId: item.id });
      return;
    }
    if (event.code === "Escape" && (getPlacementState().selectedItemId || getPlacementState().menuOpen)) {
      consume(event);
      dispatchPlacement({ type: "ESCAPE_BUILD_MENU", tile: getViewState().hoveredTile });
      return;
    }
    if (event.code === "KeyR" && getPlacementState().selectedItemId === "conveyor") {
      consume(event);
      dispatchPlacement({
        type: event.shiftKey ? "ROTATE_CONVEYOR_COUNTERCLOCKWISE" : "ROTATE_CONVEYOR_CLOCKWISE"
      });
      return;
    }
    if (developmentResetEnabled && event.code === "KeyR" && event.shiftKey) {
      consume(event);
      resetSession();
    }
  }

  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("contextmenu", onContextMenu);
  canvas.addEventListener("keydown", onKeyDown);

  return {
    destroy() {
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("contextmenu", onContextMenu);
      canvas.removeEventListener("keydown", onKeyDown);
    }
  };
}
