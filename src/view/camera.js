function integer(value) {
  return Number.isFinite(value) ? Math.trunc(value) : 0;
}

export function getCameraBounds(scene) {
  const tileSize = scene.viewport.tileSize;
  const mapWidth = scene.map.columns * tileSize;
  const mapHeight = scene.map.rows * tileSize;
  const viewportWidth = scene.viewport.columns * tileSize;
  const viewportHeight = scene.viewport.rows * tileSize;
  return {
    minX: 0,
    minY: 0,
    maxX: Math.max(0, mapWidth - viewportWidth),
    maxY: Math.max(0, mapHeight - viewportHeight)
  };
}

export function clampCamera(camera, scene) {
  const bounds = getCameraBounds(scene);
  return {
    x: Math.min(bounds.maxX, Math.max(bounds.minX, integer(camera.x))),
    y: Math.min(bounds.maxY, Math.max(bounds.minY, integer(camera.y)))
  };
}

export function panCamera(camera, deltaX, deltaY, scene) {
  return clampCamera({
    x: integer(camera.x) + integer(deltaX),
    y: integer(camera.y) + integer(deltaY)
  }, scene);
}

export function getVisibleTileRange(camera, scene) {
  const tileSize = scene.viewport.tileSize;
  const width = scene.viewport.columns * tileSize;
  const height = scene.viewport.rows * tileSize;
  const clamped = clampCamera(camera, scene);
  return {
    startColumn: Math.max(0, Math.floor(clamped.x / tileSize)),
    startRow: Math.max(0, Math.floor(clamped.y / tileSize)),
    endColumn: Math.min(scene.map.columns, Math.ceil((clamped.x + width) / tileSize)),
    endRow: Math.min(scene.map.rows, Math.ceil((clamped.y + height) / tileSize))
  };
}

export function worldTileToScreen(tile, camera, viewport) {
  return {
    x: viewport.x + tile.x * viewport.tileSize - Math.trunc(camera.x),
    y: viewport.y + tile.y * viewport.tileSize - Math.trunc(camera.y)
  };
}
