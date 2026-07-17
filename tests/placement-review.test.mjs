import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  createPlacementReviewState,
  getPlacementReviewCase,
  parsePlacementReviewRequest,
  reducePlacementReviewState
} from "../src/review/placement-review-state.js";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import { renderScene } from "../src/rendering/renderer.js";
import { createViewState } from "../src/view/view-state.js";
import { worldTileToScreen } from "../src/view/camera.js";
import { inspectTile } from "../src/world/hit-testing.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

async function pngInfo(name, path) {
  const buffer = await readFile(path);
  assert.deepEqual([...buffer.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10], `${path} must be a PNG`);
  return {
    name,
    src: path,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
    bitDepth: buffer[24],
    colorType: buffer[25]
  };
}

const assets = Object.fromEntries(
  await Promise.all(Object.entries(ASSET_PATHS).map(async ([name, path]) => [name, await pngInfo(name, path)]))
);

function createRecordingContext() {
  const calls = [];
  const translations = [];
  const rotations = [];
  return {
    calls,
    translations,
    rotations,
    imageSmoothingEnabled: true,
    drawImage(image, ...args) { calls.push({ image, args }); },
    translate(x, y) { translations.push([x, y]); },
    rotate(angle) { rotations.push(angle); },
    save() {},
    restore() {},
    beginPath() {},
    rect() {},
    clip() {},
    clearRect() {}
  };
}

function drawGeometry(image, args) {
  if (args.length === 2) {
    return {
      source: [image.width, image.height],
      destination: [args[0], args[1], image.width, image.height]
    };
  }
  if (args.length === 4) {
    return {
      source: [image.width, image.height],
      destination: args
    };
  }
  return {
    source: [args[2], args[3]],
    destination: args.slice(4, 8)
  };
}

function caseById(id) {
  const reviewCase = catalog.cases.find((candidate) => candidate.id === id);
  assert.ok(reviewCase, `missing placement review case: ${id}`);
  return reviewCase;
}

function itemById(id) {
  const item = catalog.items.find((candidate) => candidate.id === id);
  assert.ok(item, `missing buildable item: ${id}`);
  return item;
}

function footprintTiles(item, anchor) {
  const result = [];
  for (let y = 0; y < item.footprint.height; y += 1) {
    for (let x = 0; x < item.footprint.width; x += 1) {
      result.push({ x: anchor.x + x, y: anchor.y + y });
    }
  }
  return result;
}

const reviewAssetNames = new Set(
  Object.keys(ASSET_PATHS).filter((name) =>
    name === "placementCursor" ||
    name === "buildIconSlots" ||
    name.startsWith("buildIcon") ||
    name.startsWith("ghost") ||
    name.startsWith("footprint")
  )
);

test("placement catalog exposes exactly the approved six buildables", () => {
  assert.equal(catalog.milestone, 4);
  assert.deepEqual(catalog.items.map((item) => item.id), [
    "generator",
    "extractor",
    "smelter",
    "storage",
    "conveyor",
    "trade-station"
  ]);
  assert.ok(catalog.items.every((item) => !/headquarters|foundry|meridian|research/i.test(`${item.id} ${item.name}`)));

  assert.deepEqual(catalog.items.map((item) => item.footprint), [
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 2, height: 2 },
    { width: 1, height: 1 },
    { width: 2, height: 2 }
  ]);
  assert.ok(catalog.items.every((item) =>
    Number.isInteger(item.footprint.width) && item.footprint.width > 0 &&
    Number.isInteger(item.footprint.height) && item.footprint.height > 0
  ));

  assert.equal(itemById("extractor").requirement, "IRON DEPOSIT");
  assert.ok(catalog.items.filter((item) => item.id !== "extractor").every((item) => item.requirement === "OPEN GROUND"));
  assert.equal(new Set(catalog.items.map((item) => item.shortcut)).size, catalog.items.length);
  assert.ok(catalog.items.every((item) => item.name && item.purpose && item.requirement));
  assert.equal(catalog.cancel.id, "cancel");
  assert.equal(catalog.cancel.shortcut, "ESC");
});

test("placement metadata contains no deferred economy or production fields", () => {
  const forbidden = /^(cost|costs|price|power|powerCost|powerUse|production|productionRate|rate|recipe|recipes|output|input)$/i;
  const visit = (value, location) => {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      assert.doesNotMatch(key, forbidden, `deferred field ${location}.${key}`);
      visit(child, `${location}.${key}`);
    }
  };
  visit({ items: catalog.items, cancel: catalog.cancel }, "catalog");
});

test("all authored review cases are complete and reference approved catalog assets", () => {
  const requiredCases = [
    "menu-closed",
    "menu-open",
    "menu-hover",
    "menu-selected",
    "ghost-neutral",
    "generator-valid",
    "generator-invalid",
    "generator-occupied",
    "extractor-valid",
    "extractor-invalid",
    "conveyor-preview",
    "conveyor-invalid",
    "cancel-placement"
  ];
  assert.deepEqual(catalog.cases.map((reviewCase) => reviewCase.id), requiredCases);
  assert.equal(new Set(requiredCases).size, requiredCases.length);
  assert.ok(requiredCases.includes(catalog.defaultCaseId));

  const itemIds = new Set(catalog.items.map((item) => item.id));
  const entryIds = new Set([...itemIds, catalog.cancel.id]);
  for (const reviewCase of catalog.cases) {
    assert.ok(reviewCase.instruction, `${reviewCase.id} needs an instruction`);
    if (reviewCase.selectedItemId) assert.ok(itemIds.has(reviewCase.selectedItemId), `${reviewCase.id} selected item`);
    if (reviewCase.hoveredItemId) assert.ok(entryIds.has(reviewCase.hoveredItemId), `${reviewCase.id} hovered item`);
    for (const unavailableId of reviewCase.unavailableItemIds ?? []) {
      assert.ok(itemIds.has(unavailableId), `${reviewCase.id} unavailable item`);
    }
    if (!reviewCase.preview) continue;
    const { preview } = reviewCase;
    assert.ok(Number.isInteger(preview.tile.x) && Number.isInteger(preview.tile.y), `${reviewCase.id} tile anchor`);
    assert.ok(preview.tile.x >= 0 && preview.tile.x < scene.map.columns);
    assert.ok(preview.tile.y >= 0 && preview.tile.y < scene.map.rows);
    if (preview.itemId) assert.ok(itemIds.has(preview.itemId), `${reviewCase.id} preview item`);
    if (preview.ghostFrame !== undefined) assert.ok([0, 1, 2].includes(preview.ghostFrame), `${reviewCase.id} ghost frame`);
    if (preview.cursorFrame !== undefined) assert.ok([0, 1, 2, 3].includes(preview.cursorFrame), `${reviewCase.id} cursor frame`);
    for (const assetName of preview.overlayAssets ?? []) {
      assert.ok(assetName in ASSET_PATHS, `${reviewCase.id} overlay ${assetName}`);
    }
  }
});

test("placement review state and query parsing are deterministic and pure", () => {
  const catalogBefore = clone(catalog);
  const inactive = createPlacementReviewState(catalog);
  assert.deepEqual(inactive, { active: false, caseId: "menu-open" });
  assert.deepEqual(createPlacementReviewState(catalog, { active: true, caseId: "not-a-case" }), {
    active: true,
    caseId: "menu-open"
  });

  const parsed = parsePlacementReviewRequest(
    new URLSearchParams("review=placement&case=extractor-valid"),
    catalog
  );
  assert.deepEqual(parsed, { active: true, caseId: "extractor-valid" });
  assert.deepEqual(parsePlacementReviewRequest(new URLSearchParams("case=generator-valid"), catalog), {
    active: false,
    caseId: "generator-valid"
  });
  assert.equal(getPlacementReviewCase(catalog, inactive), null);
  assert.equal(getPlacementReviewCase(catalog, parsed)?.id, "extractor-valid");

  const toggled = reducePlacementReviewState(inactive, { type: "TOGGLE_PLACEMENT_REVIEW" }, catalog);
  assert.deepEqual(toggled, { active: true, caseId: "menu-open" });
  assert.deepEqual(inactive, { active: false, caseId: "menu-open" }, "reducer mutated its input state");
  assert.deepEqual(
    reducePlacementReviewState(toggled, { type: "SET_PLACEMENT_REVIEW_CASE", caseId: "generator-valid" }, catalog),
    { active: true, caseId: "generator-valid" }
  );
  assert.deepEqual(
    reducePlacementReviewState(toggled, { type: "SET_PLACEMENT_REVIEW_CASE", caseId: "unknown" }, catalog),
    { active: true, caseId: "menu-open" }
  );

  const first = createPlacementReviewState(catalog, { active: true, caseId: catalog.cases[0].id });
  const last = catalog.cases.at(-1).id;
  assert.equal(reducePlacementReviewState(first, { type: "PREVIOUS_PLACEMENT_REVIEW_CASE" }, catalog).caseId, last);
  const lastState = createPlacementReviewState(catalog, { active: true, caseId: last });
  assert.equal(reducePlacementReviewState(lastState, { type: "NEXT_PLACEMENT_REVIEW_CASE" }, catalog).caseId, catalog.cases[0].id);
  assert.deepEqual(catalog, catalogBefore, "state helpers mutated placement catalog data");
});

test("build menu layout remains integer-aligned inside the fixed lower HUD", () => {
  const [canvasWidth, canvasHeight] = scene.internalResolution;
  const worldBottom = scene.viewport.y + scene.viewport.rows * scene.viewport.tileSize;
  const { menu, slots, shortcutsY, text } = catalog.layout;
  const numbers = [
    menu.x, menu.y, menu.width, menu.height,
    slots.x, slots.y, slots.size, slots.stride, slots.count,
    shortcutsY,
    text.x, text.line1Y, text.line2Y, text.line3Y, text.maxX
  ];
  assert.ok(numbers.every(Number.isInteger));
  assert.ok(menu.x >= 0 && menu.y >= worldBottom);
  assert.ok(menu.x + menu.width <= canvasWidth);
  assert.ok(menu.y + menu.height <= canvasHeight);
  assert.equal(slots.count, catalog.items.length + 1);
  assert.ok(slots.stride >= slots.size, "build icon slots overlap");

  const lastSlotRight = slots.x + (slots.count - 1) * slots.stride + slots.size;
  assert.ok(slots.x >= menu.x && lastSlotRight <= menu.x + menu.width);
  assert.ok(slots.y >= menu.y && slots.y + slots.size <= menu.y + menu.height);
  assert.ok(shortcutsY >= menu.y && shortcutsY + 10 <= menu.y + menu.height);
  assert.ok(text.x >= lastSlotRight && text.maxX <= menu.x + menu.width);
  assert.ok(text.line1Y >= menu.y && text.line3Y + 10 <= menu.y + menu.height);
});

test("preview anchors demonstrate the intended validity conditions and stay visible", () => {
  const checks = [
    ["generator-valid", "generator"],
    ["generator-invalid", "generator"],
    ["generator-occupied", "generator"],
    ["extractor-valid", "extractor"],
    ["extractor-invalid", "extractor"],
    ["conveyor-preview", "conveyor"],
    ["conveyor-invalid", "conveyor"]
  ];
  const camera = scene.initialCamera;
  const viewportRight = scene.viewport.x + scene.viewport.columns * scene.viewport.tileSize;
  const viewportBottom = scene.viewport.y + scene.viewport.rows * scene.viewport.tileSize;

  for (const [caseId, itemId] of checks) {
    const reviewCase = caseById(caseId);
    const item = itemById(itemId);
    const position = worldTileToScreen(reviewCase.preview.tile, camera, scene.viewport);
    assert.ok(Number.isInteger(position.x) && Number.isInteger(position.y), `${caseId} screen anchor`);
    assert.equal((position.x - scene.viewport.x + camera.x) % scene.viewport.tileSize, 0, `${caseId} x grid`);
    assert.equal((position.y - scene.viewport.y + camera.y) % scene.viewport.tileSize, 0, `${caseId} y grid`);
    assert.ok(position.x >= scene.viewport.x && position.y >= scene.viewport.y, `${caseId} starts inside viewport`);
    assert.ok(position.x + item.footprint.width * scene.viewport.tileSize <= viewportRight, `${caseId} width visible`);
    assert.ok(position.y + item.footprint.height * scene.viewport.tileSize <= viewportBottom, `${caseId} height visible`);
  }

  const generatorValidTiles = footprintTiles(itemById("generator"), caseById("generator-valid").preview.tile);
  assert.ok(generatorValidTiles.every((tile) => {
    const info = inspectTile(scene, tile);
    return info.terrain === "ground" && !info.occupied && !info.deposit;
  }));

  const generatorInvalidTiles = footprintTiles(itemById("generator"), caseById("generator-invalid").preview.tile);
  assert.ok(generatorInvalidTiles.some((tile) => inspectTile(scene, tile).terrain === "water"));

  const occupiedTiles = footprintTiles(itemById("generator"), caseById("generator-occupied").preview.tile);
  assert.ok(occupiedTiles.some((tile) => inspectTile(scene, tile).occupied));

  const extractorValidTiles = footprintTiles(itemById("extractor"), caseById("extractor-valid").preview.tile);
  assert.ok(extractorValidTiles.some((tile) => inspectTile(scene, tile).deposit?.name === "Iron Deposit"));
  const extractorInvalidTiles = footprintTiles(itemById("extractor"), caseById("extractor-invalid").preview.tile);
  assert.ok(extractorInvalidTiles.every((tile) => !inspectTile(scene, tile).deposit));

  assert.equal(inspectTile(scene, caseById("conveyor-preview").preview.tile).occupied, false);
  assert.equal(inspectTile(scene, caseById("conveyor-invalid").preview.tile).road, true);
});

test("placement icons, cursor frames, overlays, and ghost sheets have native dimensions", () => {
  const iconNames = [
    "buildIconGenerator",
    "buildIconExtractor",
    "buildIconSmelter",
    "buildIconStorage",
    "buildIconConveyor",
    "buildIconTradeStation",
    "buildIconCancel"
  ];
  for (const name of iconNames) {
    assert.deepEqual([assets[name].width, assets[name].height], [16, 16], name);
    assert.equal(assets[name].bitDepth, 8, `${name} bit depth`);
    assert.equal(assets[name].colorType, 6, `${name} must retain an alpha channel`);
  }
  assert.deepEqual([assets.buildIconSlots.width, assets.buildIconSlots.height], [80, 20]);
  assert.deepEqual([assets.placementCursor.width, assets.placementCursor.height], [72, 18]);

  const expectedGhosts = {
    ghostGenerator: [96, 32],
    ghostExtractor: [96, 32],
    ghostSmelter: [96, 32],
    ghostStorage: [96, 32],
    ghostConveyor: [48, 16],
    ghostConveyorDirectional: [192, 16],
    ghostTradeStation: [96, 32]
  };
  for (const [name, dimensions] of Object.entries(expectedGhosts)) {
    assert.deepEqual([assets[name].width, assets[name].height], dimensions, name);
    assert.equal(assets[name].colorType, 6, `${name} must retain an alpha channel`);
  }

  const buildingOverlays = [
    "footprintBuildingValid",
    "footprintBuildingInvalid",
    "footprintOccupied",
    "footprintDepositRequired"
  ];
  for (const name of buildingOverlays) {
    assert.deepEqual([assets[name].width, assets[name].height], [32, 32], name);
  }
  for (const name of ["footprintConveyorValid", "footprintConveyorInvalid"]) {
    assert.deepEqual([assets[name].width, assets[name].height], [16, 16], name);
  }
});

test("every review case renders without mutating authored scene, catalog, or view state", () => {
  const sceneBefore = clone(scene);
  const catalogBefore = clone(catalog);
  for (const reviewCase of catalog.cases) {
    const viewState = createViewState(scene);
    const viewStateBefore = clone(viewState);
    renderScene(createRecordingContext(), assets, scene, viewState, catalog, reviewCase);
    assert.deepEqual(viewState, viewStateBefore, `${reviewCase.id} mutated view state`);
    assert.deepEqual(scene, sceneBefore, `${reviewCase.id} mutated scene data`);
    assert.deepEqual(catalog, catalogBefore, `${reviewCase.id} mutated placement catalog`);
  }
});

test("review rendering keeps all pixels integer-aligned and review art unscaled", () => {
  for (const reviewCase of catalog.cases) {
    const context = createRecordingContext();
    renderScene(context, assets, scene, createViewState(scene), catalog, reviewCase);
    assert.equal(context.imageSmoothingEnabled, false, `${reviewCase.id} smoothing`);

    for (const { image, args } of context.calls) {
      assert.ok(image, `${reviewCase.id} attempted to draw a missing asset`);
      const geometry = drawGeometry(image, args);
      assert.ok(geometry.destination.every(Number.isInteger), `${reviewCase.id}/${image.name}: fractional destination`);
      const scale = [
        geometry.destination[2] / geometry.source[0],
        geometry.destination[3] / geometry.source[1]
      ];
      assert.ok(scale.every((value) => Number.isInteger(value) && value > 0), `${reviewCase.id}/${image.name}: ${scale}`);
      if (reviewAssetNames.has(image.name)) {
        assert.deepEqual(scale, [1, 1], `${reviewCase.id}/${image.name} must render at native size`);
      }
    }
    assert.ok(context.translations.every((pair) => pair.every(Number.isInteger)), `${reviewCase.id} translations`);
    assert.ok(context.rotations.every((angle) =>
      Math.abs(angle / (Math.PI / 2) - Math.round(angle / (Math.PI / 2))) < 1e-8
    ), `${reviewCase.id} rotations`);

    if (reviewCase.menuOpen) {
      assert.equal(context.calls.filter(({ image }) => image.name === "buildIconSlots").length, 7, `${reviewCase.id} menu slots`);
      for (const item of [...catalog.items, catalog.cancel]) {
        assert.ok(context.calls.some(({ image }) => image.name === item.iconAsset), `${reviewCase.id} missing ${item.iconAsset}`);
      }
    }
    if (reviewCase.preview?.itemId) {
      const item = itemById(reviewCase.preview.itemId);
      const ghostAsset = item.id === "conveyor" ? "ghostConveyorDirectional" : item.ghostAsset;
      assert.ok(context.calls.some(({ image }) => image.name === ghostAsset), `${reviewCase.id} missing ghost`);
    }
    for (const overlay of reviewCase.preview?.overlayAssets ?? []) {
      assert.ok(context.calls.some(({ image }) => image.name === overlay), `${reviewCase.id} missing ${overlay}`);
    }
    if (reviewCase.preview?.cursorFrame !== undefined) {
      assert.ok(context.calls.some(({ image }) => image.name === "placementCursor"), `${reviewCase.id} missing cursor`);
    }
  }
});

test("ordinary navigation render does not draw placement-review assets", () => {
  const context = createRecordingContext();
  renderScene(context, assets, scene, createViewState(scene));
  assert.equal(context.calls.some(({ image }) => reviewAssetNames.has(image.name)), false);
});
