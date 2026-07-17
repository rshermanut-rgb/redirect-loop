import { drawHud, drawMapLabel } from "../ui/hud.js";
import { drawFoundryExpansion, drawFoundryTerritory } from "./foundry-rendering.js";
import {
  drawConveyorItem,
  drawDirectionalConveyor,
  drawVisibleMachinePorts
} from "./logistics-rendering.js";
import { drawPlacementPreview } from "./placement-preview.js";
import { drawTradePacket, drawTradeStation } from "./trade-rendering.js";
import { drawResearchSensor } from "./research-rendering.js";
import { drawWarningSensorPulse, drawWarningWorldEffects } from "./warning-rendering.js";
import {
  drawEndingScreen,
  drawFinaleWorldEffects,
  isFinaleEnding,
  isFinaleTerminal
} from "./finale-rendering.js";
import { getVisibleTileRange, worldTileToScreen } from "../view/camera.js";
import { inspectTile } from "../world/hit-testing.js";

function tile(context, image, sourceIndex, sourceWidth, x, y, width = 16, height = 16) {
  context.drawImage(image, sourceIndex * sourceWidth, 0, sourceWidth, image.height, x, y, width, height);
}

function isGround(scene, column, row) {
  return scene.islandRows[row]?.[column] === "g";
}

function terrainHash(column, row) {
  let value = Math.imul(column + 1, 0x45d9f3b) ^ Math.imul(row + 1, 0x119de1f3);
  value ^= value >>> 16;
  return value >>> 0;
}

function worldToScreen(scene, viewState, column, row) {
  return worldTileToScreen({ x: column, y: row }, viewState.camera, scene.viewport);
}

function drawCoast(context, assets, scene, viewState, column, row) {
  if (!isGround(scene, column, row)) return;
  const exposed = [
    !isGround(scene, column, row - 1),
    !isGround(scene, column + 1, row),
    !isGround(scene, column, row + 1),
    !isGround(scene, column - 1, row)
  ];
  const edge = exposed.findIndex(Boolean);
  if (edge < 0) return;
  const position = worldToScreen(scene, viewState, column, row);
  const variant = (column + row) % 2;
  const halfTile = scene.viewport.tileSize / 2;
  context.save();
  context.translate(position.x + halfTile, position.y + halfTile);
  context.rotate(edge * Math.PI / 2);
  context.drawImage(assets.coast, variant * 16, 0, 16, 16, -halfTile, -halfTile, 16, 16);
  context.restore();
}

function drawBuildingMarker(context, assets, building, x, y) {
  if (!building.label) return;
  const markerIndex = building.label === "PLAYER" ? 0 : building.label === "FOUNDRY" ? 1 : 2;
  context.drawImage(assets.factionMarkers, markerIndex * 12, 0, 12, 12, x + 18, y - 9, 12, 12);
  drawMapLabel(context, assets, building.label, x + 24, y - 16);
}

function drawWorldTile(context, assets, scene, viewState, column, row) {
  const position = worldToScreen(scene, viewState, column, row);
  const seedColumn = column + scene.terrainSeedOffset.x;
  const seedRow = row + scene.terrainSeedOffset.y;
  const hash = terrainHash(seedColumn, seedRow);
  if (isGround(scene, column, row)) {
    const weighted = hash % 8;
    tile(context, assets.ground, weighted < 5 ? 0 : weighted - 4, 16, position.x, position.y);
  } else {
    tile(context, assets.water, hash % 2, 16, position.x, position.y);
  }
}

export function machineStatusBadgeFrame(building, simulationTick = 0) {
  switch (building?.operationalState) {
    case "RUNNING":
      return Math.floor(simulationTick / 2) % 2;
    case "ONLINE":
      return 2;
    case "IDLE":
    case "EMPTY":
    case "PARTIALLY FILLED":
      return 3;
    case "UNPOWERED":
      return 4;
    case "STARVED INPUT":
      return 5;
    case "BLOCKED OUTPUT":
    case "FULL":
    case "BLOCKED":
    case "INVALID OUTPUT":
      return 6;
    case "LOGISTICS NOT CONNECTED":
      return 7;
    default:
      return null;
  }
}

function drawMachineStatus(context, assets, placement, position, width, simulationTick) {
  if (placement.itemId === "conveyor" &&
      placement.operationalState !== "BLOCKED" &&
      placement.operationalState !== "INVALID OUTPUT") return;
  const frame = machineStatusBadgeFrame(placement, simulationTick);
  if (!Number.isInteger(frame)) return;
  context.drawImage(
    assets.statusBadges,
    frame * 10,
    0,
    10,
    10,
    position.x + width - 9,
    position.y - 3,
    10,
    10
  );
}

function drawSessionPlacements(context, assets, scene, viewState, placementCatalog, placementWorld) {
  if (!placementCatalog || !placementWorld) return;
  const renderEntries = placementWorld.placements.map((placement) => {
    const item = placementCatalog.items.find((candidate) => candidate.id === placement.itemId);
    const position = worldToScreen(scene, viewState, placement.anchor.x, placement.anchor.y);
    return { placement, item, position };
  });

  for (const { placement, item, position } of renderEntries) {
    if (placement.itemId !== "conveyor" || !item) continue;
    drawDirectionalConveyor(
      context,
      assets,
      placement,
      position,
      placementWorld.clock?.tick ?? 0
    );
  }

  for (const { placement, item, position } of renderEntries) {
    if (!item || placement.itemId === "conveyor") continue;
    if (placement.itemId === "trade-station") {
      drawTradeStation(context, assets, position, placement, placementWorld);
      drawMachineStatus(context, assets, placement, position, 32, placementWorld.clock?.tick ?? 0);
      continue;
    }
    const image = assets[item.worldAsset];
    if (!image) continue;
    const width = item.footprint.width * scene.viewport.tileSize;
    const height = item.footprint.height * scene.viewport.tileSize;
    if (Number.isInteger(item.worldFrame)) {
      context.drawImage(image, item.worldFrame * width, 0, width, height, position.x, position.y, width, height);
    } else {
      context.drawImage(image, position.x, position.y);
    }
    drawMachineStatus(context, assets, placement, position, width, placementWorld.clock?.tick ?? 0);
  }

  for (const { placement, item, position } of renderEntries) {
    if (placement.itemId !== "conveyor" || !item) continue;
    drawConveyorItem(context, assets, placement, position, placementWorld);
    drawMachineStatus(
      context,
      assets,
      placement,
      position,
      scene.viewport.tileSize,
      placementWorld.clock?.tick ?? 0
    );
  }

  drawTradePacket(context, assets, scene, viewState, placementWorld);
}

function drawWorldCollection(
  context,
  assets,
  scene,
  viewState,
  placementCatalog,
  placementWorld,
  placementPresentation,
  optionsState
) {
  const tileSize = scene.viewport.tileSize;
  scene.roads.forEach(([column, row, variant]) => {
    const position = worldToScreen(scene, viewState, column, row);
    tile(context, assets.road, variant, 16, position.x, position.y, tileSize, tileSize);
  });
  scene.conveyors.forEach(([column, row, variant]) => {
    const position = worldToScreen(scene, viewState, column, row);
    tile(context, assets.conveyor, variant, 16, position.x, position.y, tileSize, tileSize);
  });
  scene.ironDeposits.forEach((deposit) => {
    const position = worldToScreen(scene, viewState, deposit.x, deposit.y);
    context.drawImage(assets.ironDeposit, position.x, position.y, tileSize, tileSize);
  });
  scene.details.forEach(([column, row, variant]) => {
    const position = worldToScreen(scene, viewState, column, row);
    tile(context, assets.details, variant, 16, position.x, position.y, tileSize, tileSize);
  });
  scene.trees.forEach(([column, row, variant]) => {
    const position = worldToScreen(scene, viewState, column, row);
    tile(context, assets.trees, variant, 16, position.x, position.y - 8, tileSize, 24);
  });
  drawFoundryTerritory(
    context,
    assets,
    scene,
    viewState,
    placementWorld,
    placementPresentation
  );
  scene.buildings.forEach((building) => {
    const image = assets[building.asset];
    const position = worldToScreen(scene, viewState, building.x, building.y);
    const x = position.x;
    const y = position.y - Math.max(0, image.height - tileSize * 2);
    if (building.asset === "researchSensor") {
      drawWarningSensorPulse(context, assets, { x, y }, placementWorld, optionsState);
      drawResearchSensor(context, assets, { x, y }, placementWorld);
    } else {
      context.drawImage(image, x, y);
    }
    drawBuildingMarker(context, assets, building, x, y);
  });
  drawFoundryExpansion(context, assets, scene, viewState, placementWorld);
  drawSessionPlacements(context, assets, scene, viewState, placementCatalog, placementWorld);
}

function sameTile(first, second) {
  return first && second && first.x === second.x && first.y === second.y;
}

function drawCursorFrame(context, assets, scene, viewState, target, frame) {
  if (!target) return;
  const position = worldToScreen(scene, viewState, target.x, target.y);
  context.drawImage(assets.cursor, frame * 18, 0, 18, 18, position.x - 1, position.y - 1, 18, 18);
}

function drawWorldCursors(context, assets, scene, viewState, placementWorld) {
  drawCursorFrame(context, assets, scene, viewState, viewState.selectedTile, 2);
  if (!viewState.hoveredTile || sameTile(viewState.hoveredTile, viewState.selectedTile)) return;
  const info = inspectTile(scene, viewState.hoveredTile, placementWorld);
  drawCursorFrame(context, assets, scene, viewState, viewState.hoveredTile, info.occupied || info.deposit ? 2 : 1);
}

function drawPointerCursor(context, assets, viewState) {
  if (!viewState.internalMouse) return;
  if (viewState.isDragging) {
    context.drawImage(assets.cursor, 54, 0, 18, 18, viewState.internalMouse.x - 9, viewState.internalMouse.y - 9, 18, 18);
  } else if (!viewState.hoveredTile) {
    context.drawImage(assets.cursor, 0, 0, 18, 18, viewState.internalMouse.x, viewState.internalMouse.y, 18, 18);
  }
}

export function renderScene(
  context,
  assets,
  scene,
  viewState,
  placementCatalog = null,
  reviewCase = null,
  placementWorld = null,
  placementPresentation = null,
  optionsState = null,
  objective = null,
  developmentOverlay = null
) {
  context.imageSmoothingEnabled = false;
  context.clearRect(0, 0, 480, 270);
  if (isFinaleEnding(placementWorld)) {
    drawEndingScreen(context, assets);
    if (optionsState?.panelOpen === true) {
      drawHud(context, assets, scene, viewState, null, null, placementWorld, optionsState);
    }
    drawPointerCursor(context, assets, viewState);
    return;
  }
  context.drawImage(assets.frame, 0, 0, 480, 270);

  const { x, y, columns, rows, tileSize } = scene.viewport;
  const visible = getVisibleTileRange(viewState.camera, scene);
  context.save();
  context.beginPath();
  context.rect(x, y, columns * tileSize, rows * tileSize);
  context.clip();
  for (let row = visible.startRow; row < visible.endRow; row += 1) {
    for (let column = visible.startColumn; column < visible.endColumn; column += 1) {
      drawWorldTile(context, assets, scene, viewState, column, row);
    }
  }
  for (let row = visible.startRow; row < visible.endRow; row += 1) {
    for (let column = visible.startColumn; column < visible.endColumn; column += 1) {
      drawCoast(context, assets, scene, viewState, column, row);
    }
  }
  const terminal = isFinaleTerminal(placementWorld);
  const activePlacementPresentation = terminal ? null : reviewCase ?? placementPresentation;
  drawWorldCollection(
    context,
    assets,
    scene,
    viewState,
    placementCatalog,
    placementWorld,
    activePlacementPresentation,
    optionsState
  );
  drawWarningWorldEffects(context, assets, scene, placementWorld, optionsState);
  drawFinaleWorldEffects(context, assets, scene, placementWorld, optionsState);
  const hasPlacementPreview = placementCatalog && activePlacementPresentation ?
    drawPlacementPreview(context, assets, scene, viewState, placementCatalog, activePlacementPresentation) : false;
  const placementOwnsCursor = Boolean(
    hasPlacementPreview ||
    activePlacementPresentation?.selectedItemId ||
    activePlacementPresentation?.feedback
  );
  if (!terminal) {
    if (!placementOwnsCursor) drawWorldCursors(context, assets, scene, viewState, placementWorld);
    drawVisibleMachinePorts(
      context,
      assets,
      scene,
      viewState,
      placementWorld,
      activePlacementPresentation
    );
    if (typeof developmentOverlay === "function") {
      developmentOverlay(context, assets, viewState);
    }
  }
  context.restore();

  drawHud(
    context,
    assets,
    scene,
    viewState,
    placementCatalog,
    activePlacementPresentation,
    placementWorld,
    optionsState,
    objective
  );
  drawPointerCursor(context, assets, viewState);
}
