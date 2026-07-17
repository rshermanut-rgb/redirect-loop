import { worldTileToScreen } from "../view/camera.js";
import { conveyorDirectionFrameIndex } from "./logistics-rendering.js";

function findItem(catalog, itemId) {
  return catalog.items.find((item) => item.id === itemId) ?? null;
}

export function drawPlacementPreview(context, assets, scene, viewState, catalog, reviewCase) {
  const preview = reviewCase?.preview;
  if (!preview) return false;
  const position = worldTileToScreen(preview.tile, viewState.camera, scene.viewport);
  const item = findItem(catalog, preview.itemId);

  if (item) {
    const width = item.footprint.width * scene.viewport.tileSize;
    const height = item.footprint.height * scene.viewport.tileSize;
    const stateFrame = Number.isInteger(preview.ghostFrame) ? preview.ghostFrame : 0;
    const directionalConveyor = item.id === "conveyor";
    const ghost = directionalConveyor ? assets.ghostConveyorDirectional : assets[item.ghostAsset];
    const direction = preview.direction ?? reviewCase.conveyorDirection ?? "EAST";
    const frame = directionalConveyor ? conveyorDirectionFrameIndex(direction) * 3 + stateFrame : stateFrame;
    context.drawImage(ghost, frame * width, 0, width, height, position.x, position.y, width, height);
  }

  for (const assetName of preview.overlayAssets ?? []) {
    const overlay = assets[assetName];
    context.drawImage(overlay, position.x, position.y);
  }

  if (Number.isInteger(preview.cursorFrame)) {
    context.drawImage(
      assets.placementCursor,
      preview.cursorFrame * 18,
      0,
      18,
      18,
      position.x - 1,
      position.y - 1,
      18,
      18
    );
  }
  return true;
}
