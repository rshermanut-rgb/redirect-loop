import { clientToInternal } from "../world/hit-testing.js";

const MOVEMENT_KEYS = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowLeft", "ArrowDown", "ArrowRight"]);
const KEY_NUDGES = {
  KeyW: [0, -4], ArrowUp: [0, -4],
  KeyA: [-4, 0], ArrowLeft: [-4, 0],
  KeyS: [0, 4], ArrowDown: [0, 4],
  KeyD: [4, 0], ArrowRight: [4, 0]
};

function axis(keys, negativeCodes, positiveCodes) {
  const negative = negativeCodes.some((code) => keys.has(code));
  const positive = positiveCodes.some((code) => keys.has(code));
  return Number(positive) - Number(negative);
}

export function createCanvasInput({ canvas, scene, getState, dispatch, developmentEnabled = false }) {
  const keys = new Set();
  const motionRemainder = { x: 0, y: 0 };
  let dragPointerId = null;
  let lastDragPoint = null;

  function internalPoint(event) {
    return clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
  }

  function stopDragging(event) {
    if (dragPointerId === null || (event?.pointerId !== undefined && event.pointerId !== dragPointerId)) return;
    const pointerId = dragPointerId;
    dragPointerId = null;
    lastDragPoint = null;
    if (canvas.hasPointerCapture?.(pointerId)) canvas.releasePointerCapture(pointerId);
    dispatch({ type: "SET_DRAGGING", value: false });
  }

  function onPointerDown(event) {
    canvas.focus({ preventScroll: true });
    const point = internalPoint(event);
    dispatch({ type: "POINTER_MOVE", point });
    if (event.button !== 1) return;
    event.preventDefault();
    dragPointerId = event.pointerId;
    lastDragPoint = point;
    canvas.setPointerCapture(event.pointerId);
    dispatch({ type: "SET_DRAGGING", value: true });
  }

  function onPointerMove(event) {
    const point = internalPoint(event);
    if (event.pointerId === dragPointerId && lastDragPoint) {
      const deltaX = point.x - lastDragPoint.x;
      const deltaY = point.y - lastDragPoint.y;
      if (deltaX || deltaY) dispatch({ type: "CAMERA_PAN", dx: -deltaX, dy: -deltaY });
      lastDragPoint = point;
    }
    dispatch({ type: "POINTER_MOVE", point });
  }

  function onPointerUp(event) {
    if (event.pointerId !== dragPointerId) return;
    event.preventDefault();
    stopDragging(event);
    dispatch({ type: "POINTER_MOVE", point: internalPoint(event) });
  }

  function onClick(event) {
    if (event.button !== 0) return;
    dispatch({ type: "SELECT_AT", point: internalPoint(event) });
  }

  function onPointerLeave() {
    if (dragPointerId === null) dispatch({ type: "POINTER_MOVE", point: null });
  }

  function onKeyDown(event) {
    if (MOVEMENT_KEYS.has(event.code)) {
      event.preventDefault();
      if (!keys.has(event.code)) {
        const [dx, dy] = KEY_NUDGES[event.code];
        dispatch({ type: "CAMERA_PAN", dx, dy });
      }
      keys.add(event.code);
      return;
    }
    if (event.code === "Escape") {
      event.preventDefault();
      dispatch({ type: "ESCAPE" });
    } else if (developmentEnabled && event.code === "Backquote") {
      event.preventDefault();
      dispatch({ type: "TOGGLE_DEV_OVERLAY" });
    }
  }

  function onKeyUp(event) {
    if (!MOVEMENT_KEYS.has(event.code)) return;
    event.preventDefault();
    keys.delete(event.code);
  }

  function onBlur() {
    keys.clear();
    stopDragging();
  }

  function update(elapsedMilliseconds) {
    let x = axis(keys, ["KeyA", "ArrowLeft"], ["KeyD", "ArrowRight"]);
    let y = axis(keys, ["KeyW", "ArrowUp"], ["KeyS", "ArrowDown"]);
    if (!x && !y) return;
    if (x && y) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    const seconds = Math.min(50, Math.max(0, elapsedMilliseconds)) / 1000;
    motionRemainder.x += x * scene.cameraSpeed * seconds;
    motionRemainder.y += y * scene.cameraSpeed * seconds;
    const deltaX = Math.trunc(motionRemainder.x);
    const deltaY = Math.trunc(motionRemainder.y);
    motionRemainder.x -= deltaX;
    motionRemainder.y -= deltaY;
    if (deltaX || deltaY) dispatch({ type: "CAMERA_PAN", dx: deltaX, dy: deltaY });
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", stopDragging);
  canvas.addEventListener("lostpointercapture", stopDragging);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("click", onClick);
  canvas.addEventListener("auxclick", (event) => event.preventDefault());
  canvas.addEventListener("keydown", onKeyDown);
  canvas.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);

  return {
    update,
    destroy() {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", stopDragging);
      canvas.removeEventListener("lostpointercapture", stopDragging);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("keydown", onKeyDown);
      canvas.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    }
  };
}
