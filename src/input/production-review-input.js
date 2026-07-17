export function createProductionReviewInput({ canvas, isActive, changeScenario, resetScenario }) {
  function consume(event) {
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function onKeyDown(event) {
    if (!isActive()) return;
    if (event.code === "BracketRight") {
      consume(event);
      changeScenario(1);
    } else if (event.code === "BracketLeft") {
      consume(event);
      changeScenario(-1);
    } else if (event.code === "KeyR" && event.shiftKey) {
      consume(event);
      resetScenario();
    }
  }

  canvas.addEventListener("keydown", onKeyDown);
  return {
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown);
    }
  };
}
