import { clientToInternal } from "../world/hit-testing.js";
import { simulationControlAtPoint } from "../ui/simulation-controls.js";

export function createSimulationControlsInput({
  canvas,
  isBuildMenuOpen,
  togglePause,
  setSpeed
}) {
  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function internalPoint(event) {
    return clientToInternal(event.clientX, event.clientY, canvas.getBoundingClientRect(), {
      width: canvas.width,
      height: canvas.height
    });
  }

  function activate(controlId) {
    if (controlId === "pause") togglePause();
    else if (controlId === "speed-1") setSpeed(1);
    else if (controlId === "speed-2") setSpeed(2);
  }

  function onClick(event) {
    if (event.button !== 0) return;
    const controlId = simulationControlAtPoint(internalPoint(event));
    if (!controlId) return;
    consume(event);
    activate(controlId);
  }

  function onKeyDown(event) {
    if (event.code === "Space") {
      consume(event);
      togglePause();
      return;
    }
    if (isBuildMenuOpen()) return;
    if (event.code === "Digit1" || event.code === "Numpad1") {
      consume(event);
      setSpeed(1);
    } else if (event.code === "Digit2" || event.code === "Numpad2") {
      consume(event);
      setSpeed(2);
    }
  }

  canvas.addEventListener("click", onClick);
  canvas.addEventListener("keydown", onKeyDown);
  return {
    destroy() {
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("keydown", onKeyDown);
    }
  };
}
