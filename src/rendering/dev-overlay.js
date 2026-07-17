import { drawBitmapText } from "../ui/bitmap-text.js";

function point(value) {
  return value ? `${value.x},${value.y}` : "--";
}

export function drawDevelopmentOverlay(context, assets, viewState) {
  if (!viewState.devOverlay) return;
  const lines = [
    `CAM ${point(viewState.camera)}`,
    `HOVER ${point(viewState.hoveredTile)}`,
    `SELECT ${point(viewState.selectedTile)}`,
    `MOUSE ${point(viewState.internalMouse)}`
  ];
  lines.forEach((line, index) => drawBitmapText(context, assets, line, 22, 22 + index * 12));
}
