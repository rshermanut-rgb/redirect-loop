export function createPlacementReviewInput({ canvas, getState, dispatch }) {
  function onKeyDown(event) {
    if (event.code === "KeyP") {
      event.preventDefault();
      dispatch({ type: "TOGGLE_PLACEMENT_REVIEW" });
      return;
    }
    if (!getState().active) return;
    if (event.code === "BracketRight") {
      event.preventDefault();
      dispatch({ type: "NEXT_PLACEMENT_REVIEW_CASE" });
    } else if (event.code === "BracketLeft") {
      event.preventDefault();
      dispatch({ type: "PREVIOUS_PLACEMENT_REVIEW_CASE" });
    } else if (event.code === "Escape") {
      event.preventDefault();
      dispatch({ type: "TOGGLE_PLACEMENT_REVIEW" });
    }
  }

  canvas.addEventListener("keydown", onKeyDown);
  return {
    destroy() {
      canvas.removeEventListener("keydown", onKeyDown);
    }
  };
}
