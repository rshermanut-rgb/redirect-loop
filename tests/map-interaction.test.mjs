import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  clampCamera,
  getCameraBounds,
  getVisibleTileRange,
  panCamera
} from "../src/view/camera.js";
import { createViewState, reduceViewState } from "../src/view/view-state.js";
import {
  clientToInternal,
  inspectTile,
  isInsideViewport,
  screenToTile,
  screenToWorld,
  worldToTile
} from "../src/world/hit-testing.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));

function tileCenterOnScreen(tile, camera = scene.initialCamera) {
  const { x, y, tileSize } = scene.viewport;
  return {
    x: x + tile.x * tileSize - camera.x + tileSize / 2,
    y: y + tile.y * tileSize - camera.y + tileSize / 2
  };
}

test("authored navigation map is a rectangular 40 by 24 grid", () => {
  assert.deepEqual(scene.map, { columns: 40, rows: 24 });
  assert.equal(scene.islandRows.length, scene.map.rows);
  assert.ok(
    scene.islandRows.every((row) => row.length === scene.map.columns),
    "every authored terrain row must match the declared width"
  );
});

test("client coordinates convert to exact internal Canvas pixels", () => {
  const rect = { left: 100, top: 50, width: 960, height: 540 };
  const canvasSize = { width: 480, height: 270 };

  assert.deepEqual(clientToInternal(132, 82, rect, canvasSize), { x: 16, y: 16 });
  assert.deepEqual(clientToInternal(1059, 589, rect, canvasSize), { x: 479, y: 269 });
});

test("viewport hit testing includes its last map pixel and excludes frame and HUD", () => {
  assert.equal(isInsideViewport({ x: 16, y: 16 }, scene.viewport), true);
  assert.equal(isInsideViewport({ x: 463, y: 207 }, scene.viewport), true);
  assert.equal(isInsideViewport({ x: 15, y: 16 }, scene.viewport), false);
  assert.equal(isInsideViewport({ x: 464, y: 207 }, scene.viewport), false);
  assert.equal(isInsideViewport({ x: 100, y: 208 }, scene.viewport), false);
  assert.equal(isInsideViewport({ x: 100, y: 235 }, scene.viewport), false);
});

test("screen-to-world conversion accounts for viewport origin and camera", () => {
  const camera = { x: 96, y: 96 };
  assert.deepEqual(screenToWorld({ x: 16, y: 16 }, camera, scene.viewport), { x: 96, y: 96 });
  assert.deepEqual(screenToWorld({ x: 463, y: 207 }, camera, scene.viewport), { x: 543, y: 287 });
});

test("world positions convert to tiles with floor semantics", () => {
  assert.deepEqual(worldToTile({ x: 96, y: 96 }, 16), { x: 6, y: 6 });
  assert.deepEqual(worldToTile({ x: 111, y: 111 }, 16), { x: 6, y: 6 });
  assert.deepEqual(worldToTile({ x: 112, y: 112 }, 16), { x: 7, y: 7 });
  assert.deepEqual(worldToTile({ x: -1, y: -1 }, 16), { x: -1, y: -1 });
});

test("screen-to-tile works at the initial camera and every extreme", () => {
  assert.deepEqual(screenToTile({ x: 16, y: 16 }, { x: 96, y: 96 }, scene), { x: 6, y: 6 });
  assert.deepEqual(screenToTile({ x: 463, y: 207 }, { x: 0, y: 0 }, scene), { x: 27, y: 11 });
  assert.deepEqual(screenToTile({ x: 463, y: 207 }, { x: 192, y: 192 }, scene), { x: 39, y: 23 });
  assert.equal(screenToTile({ x: 100, y: 208 }, { x: 96, y: 96 }, scene), null);
  assert.equal(screenToTile({ x: 15, y: 16 }, { x: 96, y: 96 }, scene), null);
});

test("camera bounds are derived from rectangular map and viewport dimensions", () => {
  assert.deepEqual(getCameraBounds(scene), {
    minX: 0,
    minY: 0,
    maxX: 192,
    maxY: 192
  });
});

test("camera clamps independently at all four map boundaries", () => {
  assert.deepEqual(clampCamera({ x: -100, y: 80 }, scene), { x: 0, y: 80 });
  assert.deepEqual(clampCamera({ x: 999, y: 80 }, scene), { x: 192, y: 80 });
  assert.deepEqual(clampCamera({ x: 80, y: -100 }, scene), { x: 80, y: 0 });
  assert.deepEqual(clampCamera({ x: 80, y: 999 }, scene), { x: 80, y: 192 });
  assert.deepEqual(clampCamera({ x: -100, y: 999 }, scene), { x: 0, y: 192 });
});

test("camera panning remains integer-aligned and cannot escape the map", () => {
  const fractional = panCamera({ x: 96, y: 96 }, 2.6, -3.4, scene);
  assert.equal(Number.isInteger(fractional.x), true);
  assert.equal(Number.isInteger(fractional.y), true);

  assert.deepEqual(panCamera({ x: 96, y: 96 }, -999, -999, scene), { x: 0, y: 0 });
  assert.deepEqual(panCamera({ x: 96, y: 96 }, 999, 999, scene), { x: 192, y: 192 });
});

test("visible range is inclusive at the start and exclusive at the end", () => {
  assert.deepEqual(getVisibleTileRange({ x: 96, y: 96 }, scene), {
    startColumn: 6,
    startRow: 6,
    endColumn: 34,
    endRow: 18
  });
  assert.deepEqual(getVisibleTileRange({ x: 97, y: 95 }, scene), {
    startColumn: 6,
    startRow: 5,
    endColumn: 35,
    endRow: 18
  });
});

test("tile inspection uses authored footprints, not visible sprite pixels", () => {
  const headquarters = inspectTile(scene, { x: 10, y: 11 });
  assert.equal(headquarters.terrain, "ground");
  assert.equal(headquarters.occupied, true);
  assert.equal(headquarters.building?.name, "Player Headquarters");
  assert.equal(headquarters.deposit, null);

  const footprintEdge = inspectTile(scene, { x: 12, y: 13 });
  assert.equal(footprintEdge.occupied, true);
  assert.equal(footprintEdge.building?.name, "Player Headquarters");

  const beyondFootprint = inspectTile(scene, { x: 13, y: 11 });
  assert.notEqual(beyondFootprint.building?.name, "Player Headquarters");
});

test("tile inspection reports deposits independently from occupancy", () => {
  const deposit = inspectTile(scene, { x: 16, y: 14 });
  assert.equal(deposit.terrain, "ground");
  assert.equal(deposit.occupied, false);
  assert.equal(deposit.building, null);
  assert.equal(deposit.deposit?.name, "Iron Deposit");

  assert.equal(inspectTile(scene, { x: -1, y: 0 }), null);
  assert.equal(inspectTile(scene, { x: 40, y: 23 }), null);
});

test("view state starts at the authored camera with no hover or selection", () => {
  const state = createViewState(scene);
  assert.deepEqual(state.camera, scene.initialCamera);
  assert.equal(state.hoveredTile, null);
  assert.equal(state.selectedTile, null);
  assert.equal(state.internalMouse, null);
  assert.equal(state.devOverlay, false);
});

test("pointer movement tracks internal position but excludes the HUD from hover", () => {
  const start = createViewState(scene);
  const overMap = reduceViewState(start, { type: "POINTER_MOVE", point: { x: 16, y: 16 } }, scene);
  assert.deepEqual(overMap.internalMouse, { x: 16, y: 16 });
  assert.deepEqual(overMap.hoveredTile, { x: 6, y: 6 });

  const overHud = reduceViewState(overMap, { type: "POINTER_MOVE", point: { x: 100, y: 220 } }, scene);
  assert.deepEqual(overHud.internalMouse, { x: 100, y: 220 });
  assert.equal(overHud.hoveredTile, null);
});

test("a selected building tile persists while the camera pans", () => {
  const start = createViewState(scene);
  const point = tileCenterOnScreen({ x: 10, y: 11 }, start.camera);
  const selected = reduceViewState(start, { type: "SELECT_AT", point }, scene);
  assert.deepEqual(selected.selectedTile, { x: 10, y: 11 });

  const panned = reduceViewState(selected, { type: "CAMERA_PAN", dx: 999, dy: -999 }, scene);
  assert.deepEqual(panned.camera, { x: 192, y: 0 });
  assert.deepEqual(panned.selectedTile, { x: 10, y: 11 });
  assert.equal(Number.isInteger(panned.camera.x), true);
  assert.equal(Number.isInteger(panned.camera.y), true);
  assert.deepEqual(start.camera, scene.initialCamera, "the reducer must not mutate its input state");
});

test("clicking the frame, HUD, or outside map clears selection", () => {
  const start = createViewState(scene);
  const selected = reduceViewState(
    start,
    { type: "SELECT_AT", point: tileCenterOnScreen({ x: 10, y: 11 }, start.camera) },
    scene
  );

  const frameClick = reduceViewState(selected, { type: "SELECT_AT", point: { x: 15, y: 16 } }, scene);
  assert.equal(frameClick.selectedTile, null);

  const selectedAgain = reduceViewState(
    frameClick,
    { type: "SELECT_AT", point: tileCenterOnScreen({ x: 10, y: 11 }, frameClick.camera) },
    scene
  );
  const hudClick = reduceViewState(selectedAgain, { type: "SELECT_AT", point: { x: 100, y: 220 } }, scene);
  assert.equal(hudClick.selectedTile, null);
});

test("Escape and explicit clearing remove the current selection", () => {
  const start = createViewState(scene);
  const selected = reduceViewState(
    start,
    { type: "SELECT_AT", point: tileCenterOnScreen({ x: 10, y: 11 }, start.camera) },
    scene
  );
  assert.deepEqual(selected.selectedTile, { x: 10, y: 11 });
  assert.equal(reduceViewState(selected, { type: "ESCAPE" }, scene).selectedTile, null);
  assert.equal(reduceViewState(selected, { type: "CLEAR_SELECTION" }, scene).selectedTile, null);
});
