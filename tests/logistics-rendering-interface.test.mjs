import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { createLogisticsReviewInput } from "../src/input/logistics-review-input.js";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import {
  conveyorBeltFrame,
  drawConveyorItem,
  drawDirectionalConveyor,
  quantizeConveyorItemPosition,
  visibleMachinePortMarkers
} from "../src/rendering/logistics-rendering.js";
import { drawPlacementPreview } from "../src/rendering/placement-preview.js";
import {
  getLogisticsReviewScenario,
  parseLogisticsReviewRequest,
  reduceLogisticsReviewState
} from "../src/review/logistics-review-state.js";
import { formatBuildMenuDetails } from "../src/ui/build-menu.js";
import { createViewState } from "../src/view/view-state.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const reviewCatalog = JSON.parse(await readFile("data/logistics-review.json", "utf8"));

async function pngDimensions(path) {
  const buffer = await readFile(path);
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), src: path };
}

function fakeCanvas() {
  const listeners = new Map();
  return {
    addEventListener(type, listener) {
      const entries = listeners.get(type) ?? [];
      entries.push(listener);
      listeners.set(type, entries);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((entry) => entry !== listener));
    },
    emit(type, fields = {}) {
      const event = {
        code: "",
        shiftKey: false,
        defaultPrevented: false,
        propagationStopped: false,
        preventDefault() { this.defaultPrevented = true; },
        stopImmediatePropagation() { this.propagationStopped = true; },
        ...fields
      };
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
      return event;
    }
  };
}

function recordingContext() {
  return {
    calls: [],
    drawImage(image, ...args) { this.calls.push({ image, args }); }
  };
}

test("coordinated Conveyor assets are registered at their exact native sheet dimensions", async () => {
  const expected = {
    conveyorDirectional: ["assets/visual/logistics/conveyor_directional.png", 256, 16],
    conveyorItems: ["assets/visual/logistics/conveyor_items.png", 12, 6],
    machinePorts: ["assets/visual/logistics/machine_ports.png", 16, 8],
    ghostConveyorDirectional: ["assets/visual/placement/ghost_conveyor_directional.png", 192, 16]
  };
  for (const [assetName, [path, width, height]] of Object.entries(expected)) {
    assert.equal(ASSET_PATHS[assetName], path);
    const dimensions = await pngDimensions(path);
    assert.deepEqual([dimensions.width, dimensions.height], [width, height]);
  }
});

test("belt phase is direction-major, deterministic at 8 fps, and driven only by simulation tick", () => {
  assert.deepEqual(
    Array.from({ length: 11 }, (_, tick) => conveyorBeltFrame("NORTH", tick)),
    [0, 0, 1, 2, 3, 0, 0, 1, 2, 3, 0]
  );
  assert.equal(conveyorBeltFrame("EAST", 0), 4);
  assert.equal(conveyorBeltFrame("SOUTH", 0), 8);
  assert.equal(conveyorBeltFrame("WEST", 0), 12);
  assert.equal(conveyorBeltFrame("EAST", 25), 4);
});

test("carried items follow a quantized inbound-center-outbound path through corners", () => {
  const position = { x: 100, y: 80 };
  const currentTile = { x: 18, y: 14 };
  const previousTile = { x: 17, y: 14 };
  assert.deepEqual(
    quantizeConveyorItemPosition(position, "NORTH", 0, 10, previousTile, currentTile),
    { x: 97, y: 85 },
    "item must enter from the west edge"
  );
  assert.deepEqual(
    quantizeConveyorItemPosition(position, "NORTH", 5, 10, previousTile, currentTile),
    { x: 105, y: 85 },
    "item must pass through the tile center"
  );
  assert.deepEqual(
    quantizeConveyorItemPosition(position, "NORTH", 10, 10, previousTile, currentTile),
    { x: 105, y: 77 },
    "item must leave through the north edge"
  );
  for (let tick = 0; tick <= 10; tick += 1) {
    const result = quantizeConveyorItemPosition(position, "SOUTH", tick, 10, { x: 18, y: 13 }, currentTile);
    assert.ok(Number.isInteger(result.x) && Number.isInteger(result.y));
  }
});

test("belt and item draw hooks use native source sizes and whole destination pixels", () => {
  const context = recordingContext();
  const assets = {
    conveyorDirectional: { width: 256, height: 16, name: "belt" },
    conveyorItems: { width: 12, height: 6, name: "items" }
  };
  const placement = {
    anchor: { x: 18, y: 14 },
    direction: "NORTH",
    machineState: {
      movementProgressTicks: 7,
      item: {
        resourceId: "iron-ore",
        movementProgressTicks: 7,
        previousTile: { x: 17, y: 14 }
      }
    }
  };
  drawDirectionalConveyor(context, assets, placement, { x: 100, y: 80 }, 2);
  assert.deepEqual(context.calls[0].args, [16, 0, 16, 16, 100, 80, 16, 16]);
  assert.equal(drawConveyorItem(context, assets, placement, { x: 100, y: 80 }, {
    logistics: { movementTicksPerTile: 10 }
  }), true);
  assert.deepEqual(context.calls[1].args.slice(0, 4), [0, 0, 6, 6]);
  assert.ok(context.calls[1].args.slice(4).every(Number.isInteger));
  assert.deepEqual(context.calls[1].args.slice(6), [6, 6]);
});

test("port markers appear only for Conveyor placement, selected machines, or the development overlay", () => {
  const baseView = createViewState(scene);
  const placementWorld = {
    logistics: {
      machinePorts: [
        { buildingType: "extractor", ports: [
          { kind: "OUTPUT", side: "EAST", contactOffset: { x: 1, y: 1 } }
        ] },
        { buildingType: "smelter", ports: [
          { kind: "INPUT", side: "WEST", contactOffset: { x: 0, y: 1 } },
          { kind: "OUTPUT", side: "EAST", contactOffset: { x: 1, y: 1 } }
        ] },
        { buildingType: "storage", ports: [
          { kind: "INPUT", side: "WEST", contactOffset: { x: 0, y: 1 } }
        ] }
      ]
    },
    authoredStructures: [],
    placements: [
      { id: "extractor", owner: "player", buildingType: "extractor", anchor: { x: 15, y: 14 }, footprint: { x: 15, y: 14, width: 2, height: 2 } },
      { id: "smelter", owner: "player", buildingType: "smelter", anchor: { x: 21, y: 14 }, footprint: { x: 21, y: 14, width: 2, height: 2 } },
      { id: "storage", owner: "player", buildingType: "storage", anchor: { x: 27, y: 14 }, footprint: { x: 27, y: 14, width: 2, height: 2 } }
    ]
  };
  const markerArgs = { scene, placementWorld, placementPresentation: null };
  assert.deepEqual(visibleMachinePortMarkers({ ...markerArgs, viewState: baseView }), []);

  const selectedView = { ...baseView, selectedTile: { x: 21, y: 14 } };
  assert.deepEqual(
    visibleMachinePortMarkers({ ...markerArgs, viewState: selectedView }).map(({ kind, x, y }) => ({ kind, x, y })),
    [
      { kind: "input", x: 252, y: 164 },
      { kind: "output", x: 284, y: 164 }
    ]
  );

  const all = visibleMachinePortMarkers({
    ...markerArgs,
    viewState: baseView,
    placementPresentation: { selectedItemId: "conveyor" }
  });
  assert.equal(all.length, 4);
  assert.deepEqual(all.map(({ structureId }) => structureId), ["extractor", "smelter", "smelter", "storage"]);
  assert.equal(visibleMachinePortMarkers({
    ...markerArgs,
    viewState: { ...baseView, devOverlay: true }
  }).length, 4);
});

test("directional Conveyor ghost and compact build details expose the active direction", async () => {
  const assets = Object.fromEntries(await Promise.all(Object.entries(ASSET_PATHS).map(async ([name, path]) =>
    [name, { name, ...await pngDimensions(path) }])));
  const context = recordingContext();
  const viewState = createViewState(scene);
  const presentation = {
    menuOpen: true,
    selectedItemId: "conveyor",
    conveyorDirection: "SOUTH",
    instruction: "VALID - COST AVAILABLE",
    preview: {
      itemId: "conveyor",
      tile: { x: 20, y: 12 },
      direction: "SOUTH",
      ghostFrame: 1,
      overlayAssets: [],
      cursorFrame: 2
    }
  };
  drawPlacementPreview(context, assets, scene, viewState, catalog, presentation);
  const ghostCall = context.calls.find(({ image }) => image.name === "ghostConveyorDirectional");
  assert.ok(ghostCall);
  assert.deepEqual(ghostCall.args.slice(0, 4), [112, 0, 16, 16]);
  assert.deepEqual(ghostCall.args.slice(6), [16, 16]);

  const lines = formatBuildMenuDetails(catalog.items.find((entry) => entry.id === "conveyor"),
    presentation.instruction, {
      ...presentation,
      itemEconomy: [{ itemId: "conveyor", affordable: true, cost: [{ resourceId: "metal-plates", quantity: 1 }] }],
      resourceDefinitions: [
        { id: "biomass", costCode: "B" },
        { id: "iron-ore", costCode: "O" },
        { id: "metal-plates", costCode: "P" },
        { id: "circuits", costCode: "C" }
      ]
    });
  assert.deepEqual(lines, [
    "CONVEYOR 1X1 | DIR SOUTH",
    "VALID | R ROTATE",
    "COST B00 O00 P01 C00 | AFFORDABLE"
  ]);
});

test("logistics review routing, cycling, input priority, and reset are isolated and deterministic", () => {
  const inactive = parseLogisticsReviewRequest(
    new URLSearchParams("review=logistics&case=corner-path"),
    reviewCatalog
  );
  assert.deepEqual(inactive, { active: false, scenarioId: "corner-path" });
  const active = parseLogisticsReviewRequest(
    new URLSearchParams("debug=1&review=logistics&case=corner-path"),
    reviewCatalog
  );
  assert.deepEqual(active, { active: true, scenarioId: "corner-path" });
  assert.equal(getLogisticsReviewScenario(reviewCatalog, active).id, "corner-path");
  assert.equal(getLogisticsReviewScenario(reviewCatalog, inactive), null);
  assert.equal(reduceLogisticsReviewState(active, {
    type: "NEXT_LOGISTICS_REVIEW_SCENARIO"
  }, reviewCatalog).scenarioId, "extractor-output");
  assert.equal(reduceLogisticsReviewState({ active: true, scenarioId: "straight-eastbound" }, {
    type: "PREVIOUS_LOGISTICS_REVIEW_SCENARIO"
  }, reviewCatalog).scenarioId, "complete-chain");

  const canvas = fakeCanvas();
  const calls = [];
  let enabled = false;
  const input = createLogisticsReviewInput({
    canvas,
    isActive: () => enabled,
    changeScenario: (direction) => calls.push(direction),
    resetScenario: () => calls.push("reset")
  });
  assert.equal(canvas.emit("keydown", { code: "BracketRight" }).defaultPrevented, false);
  enabled = true;
  assert.equal(canvas.emit("keydown", { code: "BracketRight" }).defaultPrevented, true);
  canvas.emit("keydown", { code: "BracketLeft" });
  canvas.emit("keydown", { code: "KeyR", shiftKey: true });
  assert.deepEqual(calls, [1, -1, "reset"]);
  input.destroy();
  canvas.emit("keydown", { code: "BracketRight" });
  assert.deepEqual(calls, [1, -1, "reset"]);
});
