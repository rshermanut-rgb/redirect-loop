import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import {
  buildMenuEntryAtPoint,
  createBuildingPlacementInput
} from "../src/input/building-placement-input.js";
import { ASSET_PATHS } from "../src/rendering/assets.js";
import { renderScene } from "../src/rendering/renderer.js";
import {
  confirmPlacement,
  createPlacementWorldState as createPlacementWorldStateFromData,
  resetSessionPlacements,
  validatePlacement
} from "../src/simulation/building-placement.js";
import { createPlacementPresentation, placementStatus } from "../src/view/placement-presentation.js";
import { createPlacementState, reducePlacementState } from "../src/view/placement-state.js";
import { createViewState, reduceViewState } from "../src/view/view-state.js";
import { inspectTile } from "../src/world/hit-testing.js";

const scene = JSON.parse(await readFile("data/demo-scene.json", "utf8"));
const catalog = JSON.parse(await readFile("data/placement-review.json", "utf8"));
const economy = JSON.parse(await readFile("data/economy.json", "utf8"));
const production = JSON.parse(await readFile("data/production.json", "utf8"));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createWorld() {
  return createPlacementWorldStateFromData(scene, catalog.items, economy, production);
}

function openMenu(state = createPlacementState()) {
  return reducePlacementState(state, { type: "TOGGLE_BUILD_MENU" }, catalog);
}

function selectItem(itemId, state = openMenu()) {
  return reducePlacementState(state, { type: "SELECT_BUILD_ITEM", itemId }, catalog);
}

function tileCenterOnScreen(tile, camera = scene.initialCamera) {
  return {
    x: scene.viewport.x + tile.x * scene.viewport.tileSize - camera.x + scene.viewport.tileSize / 2,
    y: scene.viewport.y + tile.y * scene.viewport.tileSize - camera.y + scene.viewport.tileSize / 2
  };
}

async function pngDimensions(name, path) {
  const buffer = await readFile(path);
  return {
    name,
    src: path,
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20)
  };
}

const assets = Object.fromEntries(
  await Promise.all(Object.entries(ASSET_PATHS).map(async ([name, path]) => [name, await pngDimensions(name, path)]))
);

function recordingContext() {
  return {
    imageSmoothingEnabled: true,
    calls: [],
    translations: [],
    rotations: [],
    drawImage(image, ...args) { this.calls.push({ image, args }); },
    translate(x, y) { this.translations.push([x, y]); },
    rotate(angle) { this.rotations.push(angle); },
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
    return { source: [image.width, image.height], destination: [args[0], args[1], image.width, image.height] };
  }
  if (args.length === 4) {
    return { source: [image.width, image.height], destination: args };
  }
  return { source: [args[2], args[3]], destination: args.slice(4, 8) };
}

function fakeCanvas() {
  const listeners = new Map();
  return {
    width: 480,
    height: 270,
    addEventListener(type, listener) {
      const group = listeners.get(type) ?? [];
      group.push(listener);
      listeners.set(type, group);
    },
    removeEventListener(type, listener) {
      listeners.set(type, (listeners.get(type) ?? []).filter((candidate) => candidate !== listener));
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 960, height: 540 };
    },
    emit(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
    }
  };
}

function inputEvent(fields = {}) {
  return {
    button: 0,
    clientX: 0,
    clientY: 0,
    code: "",
    shiftKey: false,
    defaultPrevented: false,
    propagationStopped: false,
    preventDefault() { this.defaultPrevented = true; },
    stopImmediatePropagation() { this.propagationStopped = true; },
    ...fields
  };
}

test("B-style build-menu reducer opens and closes without retaining stale state", () => {
  const initial = createPlacementState();
  const opened = reducePlacementState(initial, { type: "TOGGLE_BUILD_MENU" }, catalog);
  assert.equal(opened.menuOpen, true);
  assert.equal(opened.selectedItemId, null);
  assert.equal(opened.hoveredItemId, null);

  const selected = reducePlacementState(opened, { type: "SELECT_BUILD_ITEM", itemId: "generator" }, catalog);
  const withFeedback = reducePlacementState(selected, {
    type: "SHOW_PLACEMENT_FEEDBACK",
    kind: "success",
    status: "PLACED BIOMASS GENERATOR",
    tile: { x: 18, y: 11 },
    itemId: "generator"
  }, catalog);
  const closed = reducePlacementState(withFeedback, { type: "TOGGLE_BUILD_MENU" }, catalog);
  assert.deepEqual(closed, {
    menuOpen: false,
    selectedItemId: null,
    conveyorDirection: "EAST",
    hoveredItemId: null,
    feedback: null,
    feedbackSequence: 1
  });
  assert.equal(initial.menuOpen, false, "reducer mutated its input state");
  assert.equal(reducePlacementState(closed, { type: "SELECT_BUILD_ITEM", itemId: "storage" }, catalog), closed);
});

test("each of the six buildable items can become the active repeated-placement item", () => {
  assert.equal(catalog.items.length, 6);
  for (const item of catalog.items) {
    const state = selectItem(item.id);
    assert.equal(state.menuOpen, true, item.id);
    assert.equal(state.selectedItemId, item.id, item.id);
    assert.equal(state.hoveredItemId, item.id, item.id);
    assert.equal(state.feedback, null, item.id);
  }
  const opened = openMenu();
  assert.equal(reducePlacementState(opened, { type: "SELECT_BUILD_ITEM", itemId: "cancel" }, catalog), opened);
  assert.equal(reducePlacementState(opened, { type: "SELECT_BUILD_ITEM", itemId: "headquarters" }, catalog), opened);
});

test("mouse menu hit testing honors every exact slot edge, gap, and cancel slot", () => {
  const entries = [...catalog.items, catalog.cancel];
  const { x, y, size, stride, count } = catalog.layout.slots;
  assert.equal(count, entries.length);
  entries.forEach((entry, index) => {
    const slotX = x + index * stride;
    assert.equal(buildMenuEntryAtPoint({ x: slotX, y }, catalog)?.id, entry.id, `${entry.id} top-left`);
    assert.equal(
      buildMenuEntryAtPoint({ x: slotX + size - 1, y: y + size - 1 }, catalog)?.id,
      entry.id,
      `${entry.id} bottom-right`
    );
    if (index < entries.length - 1) {
      assert.equal(buildMenuEntryAtPoint({ x: slotX + size, y }, catalog), null, `${entry.id} first gap pixel`);
      assert.equal(buildMenuEntryAtPoint({ x: slotX + stride - 1, y }, catalog), null, `${entry.id} last gap pixel`);
    }
  });
  assert.equal(buildMenuEntryAtPoint({ x: x - 1, y }, catalog), null);
  assert.equal(buildMenuEntryAtPoint({ x, y: y - 1 }, catalog), null);
  assert.equal(buildMenuEntryAtPoint({ x, y: y + size }, catalog), null);
  assert.equal(buildMenuEntryAtPoint(null, catalog), null);
  assert.equal(
    buildMenuEntryAtPoint({ x: x + (entries.length - 1) * stride + size - 1, y }, catalog)?.id,
    "cancel"
  );
});

test("the compact visible B HUD marker opens the menu with the mouse", () => {
  let interaction = createPlacementState();
  const canvas = fakeCanvas();
  const input = createBuildingPlacementInput({
    canvas,
    scene,
    catalog,
    getViewState: () => createViewState(scene),
    getPlacementState: () => interaction,
    isReviewActive: () => false,
    dispatchPlacement(action) {
      interaction = reducePlacementState(interaction, action, catalog);
    },
    attemptPlacement() {},
    resetSession() {}
  });
  const { x, y } = catalog.layout.openButton;
  const event = inputEvent({ clientX: (x + 1) * 2, clientY: (y + 1) * 2 });
  canvas.emit("click", event);
  assert.equal(interaction.menuOpen, true);
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.propagationStopped, true);
  input.destroy();
});

test("Escape is two-stage and right-click cancellation only cancels the active item", () => {
  const selected = selectItem("generator");
  const firstEscape = reducePlacementState(selected, {
    type: "ESCAPE_BUILD_MENU",
    tile: { x: 18, y: 11 }
  }, catalog);
  assert.equal(firstEscape.menuOpen, true);
  assert.equal(firstEscape.selectedItemId, null);
  assert.equal(firstEscape.feedback.kind, "cancel");
  assert.equal(firstEscape.feedback.itemId, "generator");
  assert.deepEqual(firstEscape.feedback.tile, { x: 18, y: 11 });

  const secondEscape = reducePlacementState(firstEscape, { type: "ESCAPE_BUILD_MENU" }, catalog);
  assert.equal(secondEscape.menuOpen, false);
  assert.equal(secondEscape.feedback, null);

  const rightCancelled = reducePlacementState(selected, {
    type: "CANCEL_ACTIVE_PLACEMENT",
    tile: { x: 19, y: 11 }
  }, catalog);
  assert.equal(rightCancelled.menuOpen, true);
  assert.equal(rightCancelled.selectedItemId, null);
  assert.equal(rightCancelled.feedback.kind, "cancel");
  assert.deepEqual(rightCancelled.feedback.tile, { x: 19, y: 11 });
  assert.equal(reducePlacementState(openMenu(), { type: "CANCEL_ACTIVE_PLACEMENT" }, catalog).feedback, null);

  const cancelIconFirst = reducePlacementState(selected, { type: "ACTIVATE_CANCEL" }, catalog);
  assert.equal(cancelIconFirst.menuOpen, true);
  assert.equal(cancelIconFirst.selectedItemId, null);
  const cancelIconSecond = reducePlacementState(cancelIconFirst, { type: "ACTIVATE_CANCEL" }, catalog);
  assert.equal(cancelIconSecond.menuOpen, false);
});

test("presentation derives status and preview only from authoritative validation", () => {
  const world = createWorld();
  const cases = [
    ["generator", { x: 18, y: 11 }, true, "VALID - COST AVAILABLE", ["footprintBuildingValid"]],
    ["generator", { x: 7, y: 7 }, false, "INVALID WATER", ["footprintBuildingInvalid"]],
    ["generator", { x: 15, y: 14 }, false, "IRON DEPOSIT RESERVED", ["footprintDepositRequired", "footprintBuildingInvalid"]],
    ["extractor", { x: 15, y: 14 }, true, "IRON DEPOSIT - COST AVAILABLE", ["footprintBuildingValid"]],
    ["extractor", { x: 17, y: 1 }, false, "IRON DEPOSIT UNAVAILABLE", ["footprintDepositRequired", "footprintBuildingInvalid"]],
    ["extractor", { x: 19, y: 11 }, false, "REQUIRES IRON DEPOSIT", ["footprintDepositRequired", "footprintBuildingInvalid"]],
    ["conveyor", { x: 20, y: 12 }, true, "VALID - COST AVAILABLE", ["footprintConveyorValid"]],
    ["conveyor", { x: 20, y: 10 }, false, "INVALID ROAD", ["footprintConveyorInvalid"]]
  ];
  for (const [itemId, tile, expectedValid, expectedStatus, overlays] of cases) {
    const interaction = selectItem(itemId);
    const viewState = { ...createViewState(scene), hoveredTile: tile };
    const authoritative = validatePlacement(world, itemId, tile);
    const presentation = createPlacementPresentation({ interaction, world, viewState, catalog });
    assert.deepEqual(presentation.validation, authoritative, `${itemId} ${tile.x},${tile.y}`);
    assert.equal(presentation.validation.valid, expectedValid);
    assert.equal(placementStatus(authoritative), expectedStatus);
    assert.equal(presentation.instruction, expectedStatus);
    assert.deepEqual(presentation.preview.overlayAssets, overlays);
  }

  const placed = confirmPlacement(world, "generator", { x: 18, y: 11 });
  const occupiedPresentation = createPlacementPresentation({
    interaction: selectItem("storage"),
    world: placed.state,
    viewState: { ...createViewState(scene), hoveredTile: { x: 18, y: 11 } },
    catalog
  });
  assert.equal(occupiedPresentation.instruction, "INVALID OCCUPIED");
  assert.deepEqual(occupiedPresentation.preview.overlayAssets, ["footprintOccupied", "footprintBuildingInvalid"]);
});

test("placed two-by-two buildings and one-tile conveyors occupy exactly their footprints", () => {
  const generator = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  const conveyor = confirmPlacement(generator.state, "conveyor", { x: 20, y: 12 });
  assert.equal(generator.ok, true);
  assert.equal(conveyor.ok, true);

  for (const tile of [
    { x: 18, y: 11 }, { x: 19, y: 11 },
    { x: 18, y: 12 }, { x: 19, y: 12 }
  ]) {
    const info = inspectTile(scene, tile, conveyor.state);
    assert.equal(info.occupied, true);
    assert.equal(info.building.id, "placement-001");
    assert.equal(info.conveyor, false);
  }
  const conveyorInfo = inspectTile(scene, { x: 20, y: 12 }, conveyor.state);
  assert.equal(conveyorInfo.occupied, true);
  assert.equal(conveyorInfo.building.id, "placement-002");
  assert.equal(conveyorInfo.conveyor, true);
  assert.equal(inspectTile(scene, { x: 20, y: 13 }, conveyor.state).building, null);
});

test("one selected item places repeatedly while duplicate coordinates remain atomic", () => {
  let interaction = selectItem("conveyor");
  const first = confirmPlacement(createWorld(), interaction.selectedItemId, { x: 18, y: 11 });
  interaction = reducePlacementState(interaction, {
    type: "SHOW_PLACEMENT_FEEDBACK",
    kind: "success",
    status: "PLACED CONVEYOR",
    tile: { x: 18, y: 11 },
    itemId: interaction.selectedItemId
  }, catalog);
  assert.equal(interaction.selectedItemId, "conveyor");

  const repeatedCoordinate = confirmPlacement(first.state, interaction.selectedItemId, { x: 18, y: 11 });
  assert.equal(repeatedCoordinate.ok, false);
  assert.equal(repeatedCoordinate.state, first.state);
  assert.equal(repeatedCoordinate.state.placements.length, 1);

  interaction = reducePlacementState(interaction, {
    type: "CLEAR_PLACEMENT_FEEDBACK",
    feedbackId: interaction.feedback.id
  }, catalog);
  assert.equal(interaction.selectedItemId, "conveyor");
  const second = confirmPlacement(first.state, interaction.selectedItemId, { x: 27, y: 14 });
  assert.equal(second.ok, true);
  assert.deepEqual(second.state.placements.map((placement) => placement.itemId), ["conveyor", "conveyor"]);
  assert.deepEqual(second.state.placements.map((placement) => placement.id), ["placement-001", "placement-002"]);
});

test("cancelling placement changes no world data", () => {
  const world = createWorld();
  const before = clone(world);
  const selected = selectItem("extractor");
  reducePlacementState(selected, { type: "ESCAPE_BUILD_MENU", tile: { x: 15, y: 14 } }, catalog);
  reducePlacementState(selected, { type: "CANCEL_ACTIVE_PLACEMENT", tile: { x: 15, y: 14 } }, catalog);
  reducePlacementState(selected, { type: "ACTIVATE_CANCEL", tile: { x: 15, y: 14 } }, catalog);
  assert.deepEqual(world, before);
});

test("development reset clears session world, placement UI, and selected tile only when enabled", () => {
  let world = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 }).state;
  let interaction = selectItem("generator");
  let viewState = { ...createViewState(scene), selectedTile: { x: 18, y: 11 } };
  let resetCalls = 0;
  const canvas = fakeCanvas();
  const input = createBuildingPlacementInput({
    canvas,
    scene,
    catalog,
    getViewState: () => viewState,
    getPlacementState: () => interaction,
    isReviewActive: () => false,
    dispatchPlacement(action) { interaction = reducePlacementState(interaction, action, catalog); },
    attemptPlacement() {},
    resetSession() {
      resetCalls += 1;
      world = resetSessionPlacements(world);
      interaction = reducePlacementState(interaction, { type: "RESET_PLACEMENT_INTERFACE" }, catalog);
      viewState = reduceViewState(viewState, { type: "CLEAR_SELECTION" }, scene);
    },
    developmentResetEnabled: true
  });
  const event = inputEvent({ code: "KeyR", shiftKey: true });
  canvas.emit("keydown", event);
  assert.equal(resetCalls, 1);
  assert.equal(event.defaultPrevented, true);
  assert.equal(event.propagationStopped, true);
  assert.deepEqual(world.placements, []);
  assert.equal(world.nextPlacementSequence, 1);
  assert.deepEqual(interaction, createPlacementState());
  assert.equal(viewState.selectedTile, null);
  input.destroy();

  const disabledCanvas = fakeCanvas();
  let disabledCalls = 0;
  const disabled = createBuildingPlacementInput({
    canvas: disabledCanvas,
    scene,
    catalog,
    getViewState: () => createViewState(scene),
    getPlacementState: () => createPlacementState(),
    isReviewActive: () => false,
    dispatchPlacement() {},
    attemptPlacement() {},
    resetSession() { disabledCalls += 1; },
    developmentResetEnabled: false
  });
  disabledCanvas.emit("keydown", inputEvent({ code: "KeyR", shiftKey: true }));
  assert.equal(disabledCalls, 0);
  disabled.destroy();
});

test("camera movement remains available while a build item stays selected", () => {
  const interaction = selectItem("generator");
  let viewState = createViewState(scene);
  const fixedPointer = tileCenterOnScreen({ x: 18, y: 11 }, viewState.camera);
  viewState = reduceViewState(viewState, { type: "POINTER_MOVE", point: fixedPointer }, scene);
  assert.deepEqual(viewState.hoveredTile, { x: 18, y: 11 });
  viewState = reduceViewState(viewState, { type: "CAMERA_PAN", dx: 16, dy: 0 }, scene);
  assert.deepEqual(viewState.camera, { x: 112, y: 96 });
  assert.deepEqual(viewState.hoveredTile, { x: 19, y: 11 });
  assert.equal(interaction.selectedItemId, "generator");

  const presentation = createPlacementPresentation({
    interaction,
    world: createWorld(),
    viewState,
    catalog
  });
  assert.equal(presentation.selectedItemId, "generator");
  assert.deepEqual(presentation.preview.tile, { x: 19, y: 11 });
});

test("renderer draws placed buildings and conveyors at native size on integer pixels", () => {
  const generator = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  const conveyor = confirmPlacement(generator.state, "conveyor", { x: 20, y: 12 });
  const viewState = createViewState(scene);
  const presentation = createPlacementPresentation({
    interaction: createPlacementState(),
    world: conveyor.state,
    viewState,
    catalog
  });
  const context = recordingContext();
  renderScene(context, assets, scene, viewState, catalog, null, conveyor.state, presentation);
  assert.equal(context.imageSmoothingEnabled, false);

  const generatorCall = context.calls.find(({ image, args }) =>
    image.name === "biomassGenerator" && args.length === 2 && args[0] === 208 && args[1] === 96
  );
  assert.ok(generatorCall, "placed generator was not drawn at its world anchor");
  assert.deepEqual(drawGeometry(generatorCall.image, generatorCall.args), {
    source: [32, 32],
    destination: [208, 96, 32, 32]
  });

  const conveyorCall = context.calls.find(({ image, args }) =>
    image.name === "conveyorDirectional" && args.length === 8 &&
    args[0] === 64 && args[1] === 0 && args[2] === 16 && args[3] === 16 &&
    args[4] === 240 && args[5] === 112 && args[6] === 16 && args[7] === 16
  );
  assert.ok(conveyorCall, "placed conveyor was not drawn at its world anchor");
  assert.deepEqual(drawGeometry(conveyorCall.image, conveyorCall.args), {
    source: [16, 16],
    destination: [240, 112, 16, 16]
  });
  for (const call of [generatorCall, conveyorCall]) {
    const geometry = drawGeometry(call.image, call.args);
    assert.ok(geometry.destination.every(Number.isInteger));
    assert.deepEqual([
      geometry.destination[2] / geometry.source[0],
      geometry.destination[3] / geometry.source[1]
    ], [1, 1]);
  }
});

test("click-selection resolves the same placed building through every footprint tile", () => {
  const placed = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 });
  for (const tile of [
    { x: 18, y: 11 }, { x: 19, y: 11 },
    { x: 18, y: 12 }, { x: 19, y: 12 }
  ]) {
    const start = createViewState(scene);
    const selected = reduceViewState(start, {
      type: "SELECT_AT",
      point: tileCenterOnScreen(tile, start.camera)
    }, scene);
    assert.deepEqual(selected.selectedTile, tile);
    assert.equal(inspectTile(scene, selected.selectedTile, placed.state).building.id, "placement-001");
  }
});

test("review rendering overrides live placement presentation and mutates neither world", () => {
  const placedWorld = confirmPlacement(createWorld(), "generator", { x: 18, y: 11 }).state;
  const liveInteraction = selectItem("extractor");
  const viewState = { ...createViewState(scene), hoveredTile: { x: 15, y: 14 } };
  const livePresentation = createPlacementPresentation({
    interaction: liveInteraction,
    world: placedWorld,
    viewState,
    catalog
  });
  assert.equal(livePresentation.preview.itemId, "extractor");
  const reviewCase = catalog.cases.find((candidate) => candidate.id === "generator-invalid");
  const worldBefore = clone(placedWorld);
  const interactionBefore = clone(liveInteraction);
  const context = recordingContext();
  renderScene(context, assets, scene, viewState, catalog, reviewCase, placedWorld, livePresentation);
  assert.ok(context.calls.some(({ image }) => image.name === "ghostGenerator"));
  assert.equal(context.calls.some(({ image }) => image.name === "ghostExtractor"), false);
  assert.deepEqual(placedWorld, worldBefore);
  assert.deepEqual(liveInteraction, interactionBefore);

  const canvas = fakeCanvas();
  let dispatches = 0;
  let attempts = 0;
  const reviewInput = createBuildingPlacementInput({
    canvas,
    scene,
    catalog,
    getViewState: () => viewState,
    getPlacementState: () => liveInteraction,
    isReviewActive: () => true,
    dispatchPlacement() { dispatches += 1; },
    attemptPlacement() { attempts += 1; },
    resetSession() {},
    developmentResetEnabled: true
  });
  canvas.emit("keydown", inputEvent({ code: "KeyB" }));
  canvas.emit("click", inputEvent({ clientX: 416, clientY: 192 }));
  canvas.emit("contextmenu", inputEvent({ button: 2 }));
  assert.equal(dispatches, 0);
  assert.equal(attempts, 0);
  reviewInput.destroy();
});
