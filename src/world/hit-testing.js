import { findStructureAtTile } from "../simulation/building-placement.js";

export function clientToInternal(clientX, clientY, rect, canvasSize) {
  if (!rect.width || !rect.height) return null;
  return {
    x: Math.floor((clientX - rect.left) * canvasSize.width / rect.width),
    y: Math.floor((clientY - rect.top) * canvasSize.height / rect.height)
  };
}

export function isInsideViewport(point, viewport) {
  if (!point) return false;
  const width = viewport.columns * viewport.tileSize;
  const height = viewport.rows * viewport.tileSize;
  return point.x >= viewport.x && point.y >= viewport.y &&
    point.x < viewport.x + width && point.y < viewport.y + height;
}

export function screenToWorld(point, camera, viewport) {
  if (!isInsideViewport(point, viewport)) return null;
  return {
    x: camera.x + point.x - viewport.x,
    y: camera.y + point.y - viewport.y
  };
}

export function worldToTile(point, tileSize) {
  if (!point) return null;
  return {
    x: Math.floor(point.x / tileSize),
    y: Math.floor(point.y / tileSize)
  };
}

export function screenToTile(point, camera, scene) {
  const tile = worldToTile(screenToWorld(point, camera, scene.viewport), scene.viewport.tileSize);
  if (!tile || tile.x < 0 || tile.y < 0 || tile.x >= scene.map.columns || tile.y >= scene.map.rows) return null;
  return tile;
}

function buildingAt(scene, tile) {
  return scene.buildings.find((building) => {
    const footprint = building.footprint;
    const left = building.x + footprint.offsetX;
    const top = building.y + footprint.offsetY;
    return tile.x >= left && tile.x < left + footprint.width &&
      tile.y >= top && tile.y < top + footprint.height;
  }) ?? null;
}

function itemAt(items, tile) {
  return items.find((item) => item.x === tile.x && item.y === tile.y) ?? null;
}

function tripletAt(items, tile) {
  return items.some(([column, row]) => column === tile.x && row === tile.y);
}

export function inspectTile(scene, tile, placementWorld = null) {
  if (!tile || tile.x < 0 || tile.y < 0 || tile.x >= scene.map.columns || tile.y >= scene.map.rows) return null;
  const building = placementWorld ? findStructureAtTile(placementWorld, tile) : buildingAt(scene, tile);
  const deposit = itemAt(placementWorld?.deposits ?? scene.ironDeposits, tile);
  return {
    tile: { x: tile.x, y: tile.y },
    terrain: scene.islandRows[tile.y][tile.x] === "g" ? "ground" : "water",
    occupied: Boolean(building),
    building,
    deposit,
    road: tripletAt(scene.roads, tile),
    conveyor: tripletAt(scene.conveyors, tile) || building?.itemId === "conveyor"
  };
}
