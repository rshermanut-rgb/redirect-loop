import { worldTileToScreen } from "../view/camera.js";
import { drawConveyorItem, drawDirectionalConveyor } from "./logistics-rendering.js";

const FOUNDRY_OWNER = "FOUNDRY";
const FITTING_FRAME_BY_DIRECTION = Object.freeze({
  NORTH: 0,
  EAST: 1,
  SOUTH: 2,
  WEST: 3
});

const STRUCTURE_FRAME_BY_TYPE = Object.freeze({
  extractor: 0,
  smelter: 1,
  storage: 2
});

const CARDINAL_NEIGHBORS = Object.freeze([
  Object.freeze({ x: 0, y: -1 }),
  Object.freeze({ x: 1, y: 0 }),
  Object.freeze({ x: 0, y: 1 }),
  Object.freeze({ x: -1, y: 0 })
]);

function ownerId(value) {
  return String(value?.ownerId ?? value?.owner ?? "").toUpperCase();
}

export function isFoundryOwned(value) {
  return ownerId(value) === FOUNDRY_OWNER;
}

export function foundryState(placementWorld) {
  return placementWorld?.factions?.FOUNDRY ??
    placementWorld?.factions?.foundry ??
    placementWorld?.foundry ??
    placementWorld?.foundryState ??
    null;
}

function copyPoint(value) {
  if (Array.isArray(value) && Number.isInteger(value[0]) && Number.isInteger(value[1])) {
    return { x: value[0], y: value[1] };
  }
  if (Number.isInteger(value?.x) && Number.isInteger(value?.y)) {
    return { x: value.x, y: value.y };
  }
  return null;
}

function expandTiles(value, output) {
  if (!value) return;
  if (Array.isArray(value)) {
    const point = copyPoint(value);
    if (point) {
      output.push(point);
      return;
    }
    value.forEach((entry) => expandTiles(entry, output));
    return;
  }
  if (typeof value !== "object") return;

  const point = copyPoint(value);
  const width = value.width ?? value.footprint?.width;
  const height = value.height ?? value.footprint?.height;
  if (point && Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0) {
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) output.push({ x: point.x + x, y: point.y + y });
    }
    return;
  }
  if (point) {
    output.push(point);
    return;
  }
  if (Number.isInteger(value.row) && Number.isInteger(value.fromX) && Number.isInteger(value.toX)) {
    for (let x = value.fromX; x <= value.toX; x += 1) output.push({ x, y: value.row });
  }
}

function uniqueTiles(sources) {
  const expanded = [];
  sources.forEach((source) => expandTiles(source, expanded));
  const byCoordinate = new Map();
  for (const tile of expanded) byCoordinate.set(`${tile.x},${tile.y}`, tile);
  return [...byCoordinate.values()].sort((first, second) => first.y - second.y || first.x - second.x);
}

export function foundryTerritoryTiles(placementWorld) {
  const faction = foundryState(placementWorld);
  const territory = faction?.territory ?? faction?.territoryState ?? null;
  const registry = placementWorld?.factionTerritories?.FOUNDRY ??
    placementWorld?.factionTerritories?.foundry ??
    placementWorld?.territories?.FOUNDRY ??
    placementWorld?.territories?.foundry ??
    null;
  const sources = [
    territory?.claimedTiles,
    territory?.activeTiles,
    territory?.tiles,
    territory?.regions,
    faction?.territoryTiles,
    faction?.claimedTerritoryTiles,
    registry?.claimedTiles,
    registry?.activeTiles,
    registry?.tiles,
    Array.isArray(registry) ? registry : null
  ];
  if (faction?.annexClaimed || faction?.annex?.claimed || territory?.annexClaimed) {
    sources.push(faction?.annex?.tiles, territory?.annexTiles);
  }
  return uniqueTiles(sources);
}

function structureCollections(placementWorld) {
  const faction = foundryState(placementWorld);
  return [
    placementWorld?.authoredStructures,
    placementWorld?.placements,
    faction?.structures,
    faction?.activeStructures
  ].filter(Array.isArray);
}

function allFoundryStructures(placementWorld) {
  const byId = new Map();
  for (const collection of structureCollections(placementWorld)) {
    for (const structure of collection) {
      if (!isFoundryOwned(structure)) continue;
      const key = structure.id ?? structure.siteId ??
        `${structure.buildingType}:${structure.anchor?.x},${structure.anchor?.y}`;
      if (!byId.has(key)) byId.set(key, structure);
    }
  }
  return [...byId.values()];
}

function sceneFootprint(building) {
  const footprint = building.footprint ?? {};
  return {
    x: building.x + (footprint.offsetX ?? 0),
    y: building.y + (footprint.offsetY ?? 0),
    width: footprint.width ?? 1,
    height: footprint.height ?? 1
  };
}

function sameFootprint(first, second) {
  return first && second && first.x === second.x && first.y === second.y &&
    first.width === second.width && first.height === second.height;
}

function isSceneBackedFoundryStructure(scene, structure) {
  return scene.buildings.some((building) => isFoundryOwned(building) &&
    sameFootprint(sceneFootprint(building), structure.footprint));
}

export function dynamicFoundryStructures(scene, placementWorld) {
  return allFoundryStructures(placementWorld).filter((structure) =>
    !isSceneBackedFoundryStructure(scene, structure));
}

function structureAtTile(placementWorld, tile) {
  if (!tile) return null;
  return allFoundryStructures(placementWorld).find((structure) => {
    const footprint = structure.footprint;
    return footprint && tile.x >= footprint.x && tile.x < footprint.x + footprint.width &&
      tile.y >= footprint.y && tile.y < footprint.y + footprint.height;
  }) ?? null;
}

function tileDistance(first, second) {
  return Math.max(Math.abs(first.x - second.x), Math.abs(first.y - second.y));
}

export function shouldShowFoundryTerritory({ viewState, placementPresentation, placementWorld }) {
  if (viewState?.devOverlay) return true;
  if (isFoundryOwned(structureAtTile(placementWorld, viewState?.selectedTile))) return true;
  if (!placementPresentation?.selectedItemId) return false;
  const previewTile = placementPresentation.preview?.tile ?? viewState?.hoveredTile;
  if (!previewTile) return false;
  return foundryTerritoryTiles(placementWorld).some((tile) => tileDistance(tile, previewTile) <= 2);
}

function boundaryMarkerFrame(tile, territoryKeys) {
  const missingSides = CARDINAL_NEIGHBORS.flatMap((offset, index) =>
    territoryKeys.has(`${tile.x + offset.x},${tile.y + offset.y}`) ? [] : [index]);
  if (missingSides.length > 1) return 3;
  return missingSides[0] ?? 3;
}

export function visibleFoundryTerritoryMarkers({ viewState, placementPresentation, placementWorld }) {
  const tiles = foundryTerritoryTiles(placementWorld);
  if (!tiles.length || !shouldShowFoundryTerritory({ viewState, placementPresentation, placementWorld })) return [];
  const keys = new Set(tiles.map((tile) => `${tile.x},${tile.y}`));
  return tiles.flatMap((tile) => {
    const frame = boundaryMarkerFrame(tile, keys);
    const boundary = CARDINAL_NEIGHBORS.some((offset) => !keys.has(`${tile.x + offset.x},${tile.y + offset.y}`));
    return boundary ? [{ ...tile, frame }] : [];
  });
}

export function drawFoundryTerritory(
  context,
  assets,
  scene,
  viewState,
  placementWorld,
  placementPresentation
) {
  if (!assets.foundryTerritory) return 0;
  const markers = visibleFoundryTerritoryMarkers({ viewState, placementPresentation, placementWorld });
  for (const marker of markers) {
    const position = worldTileToScreen(marker, viewState.camera, scene.viewport);
    context.drawImage(
      assets.foundryTerritory,
      marker.frame * 16,
      0,
      16,
      16,
      position.x,
      position.y,
      16,
      16
    );
  }
  return markers.length;
}

function foundrySites(placementWorld) {
  const faction = foundryState(placementWorld);
  const collections = [
    faction?.sites,
    faction?.expansionSites,
    faction?.siteStates,
    placementWorld?.foundrySites
  ].filter(Array.isArray);
  const byId = new Map();
  for (const collection of collections) {
    for (const site of collection) {
      const key = site.id ?? site.siteId ?? `${site.anchor?.x},${site.anchor?.y}`;
      byId.set(key, { ...(byId.get(key) ?? {}), ...site });
    }
  }
  return [...byId.values()];
}

function siteStatus(site) {
  return String(
    site.runtime?.status ?? site.construction?.status ?? site.constructionState ?? site.status ?? site.state ?? ""
  ).toUpperCase();
}

function siteAnchor(site) {
  return copyPoint(site.anchorTile ?? site.anchor ?? site.tile ?? site.footprint);
}

function constructionFrame(site, simulationTick) {
  const explicit = site.runtime?.constructionFrame ?? site.construction?.frame ?? site.constructionFrame;
  if (Number.isInteger(explicit)) return Math.max(0, Math.min(5, explicit));
  const startTick = site.runtime?.startedTick ?? site.construction?.startedTick ??
    site.constructionStartedTick ?? site.startedTick;
  const duration = site.constructionDurationTicks ?? site.durationTicks ?? site.construction?.durationTicks;
  const progress = site.runtime?.progressTicks ?? site.construction?.progressTicks ?? site.progressTicks ??
    (Number.isInteger(startTick) ? Math.max(0, simulationTick - startTick) : 0);
  if (!Number.isInteger(duration) || duration <= 0) return 0;
  return Math.max(0, Math.min(5, Math.floor(progress * 6 / duration)));
}

function activeConstructionSites(placementWorld) {
  return foundrySites(placementWorld).filter((site) => {
    const status = siteStatus(site);
    const footprint = site.footprint ?? {};
    const width = footprint.width ?? site.width ?? 2;
    const height = footprint.height ?? site.height ?? 2;
    const active = site.construction?.active === true ||
      status.includes("CONSTRUCT") || status.includes("ASSEMBL") || status.includes("FOUNDATION");
    return active && width === 2 && height === 2 && siteAnchor(site);
  });
}

export function drawFoundryConstruction(context, assets, scene, viewState, placementWorld) {
  if (!assets.foundryConstruction) return 0;
  const simulationTick = placementWorld?.clock?.tick ?? 0;
  const sites = activeConstructionSites(placementWorld);
  for (const site of sites) {
    const anchor = siteAnchor(site);
    const position = worldTileToScreen(anchor, viewState.camera, scene.viewport);
    const frame = constructionFrame(site, simulationTick);
    context.drawImage(
      assets.foundryConstruction,
      frame * 32,
      0,
      32,
      32,
      position.x,
      position.y,
      32,
      32
    );
  }
  return sites.length;
}

export function foundryStructureFrame(structure) {
  const type = String(structure?.buildingType ?? structure?.type ?? "").toLowerCase();
  if (Object.hasOwn(STRUCTURE_FRAME_BY_TYPE, type)) return STRUCTURE_FRAME_BY_TYPE[type];
  const identity = [structure?.role, structure?.siteId, structure?.id, structure?.name, type]
    .filter(Boolean).join(" ").toLowerCase();
  return /annex|export.?yard/.test(identity) ? 3 : null;
}

function drawFoundryConveyorFitting(context, assets, structure, position) {
  if (!assets.foundryConveyorFittings) return;
  const frame = FITTING_FRAME_BY_DIRECTION[structure.direction] ?? FITTING_FRAME_BY_DIRECTION.EAST;
  context.drawImage(
    assets.foundryConveyorFittings,
    frame * 16,
    0,
    16,
    16,
    position.x,
    position.y,
    16,
    16
  );
}

export function drawFoundryExpansion(context, assets, scene, viewState, placementWorld) {
  if (!placementWorld) return { structures: 0, conveyors: 0, constructionSites: 0 };
  const entries = dynamicFoundryStructures(scene, placementWorld);
  const conveyors = entries.filter((entry) => entry.buildingType === "conveyor" || entry.itemId === "conveyor");
  const structures = entries.filter((entry) => !conveyors.includes(entry) && Number.isInteger(foundryStructureFrame(entry)));
  const simulationTick = placementWorld.clock?.tick ?? 0;

  for (const conveyor of conveyors) {
    const position = worldTileToScreen(conveyor.anchor, viewState.camera, scene.viewport);
    drawDirectionalConveyor(context, assets, conveyor, position, simulationTick);
    drawFoundryConveyorFitting(context, assets, conveyor, position);
  }
  for (const structure of structures) {
    const position = worldTileToScreen(structure.anchor, viewState.camera, scene.viewport);
    const frame = foundryStructureFrame(structure);
    context.drawImage(
      assets.foundryStructures,
      frame * 32,
      0,
      32,
      32,
      position.x,
      position.y,
      32,
      32
    );
  }
  const constructionSites = drawFoundryConstruction(context, assets, scene, viewState, placementWorld);
  for (const conveyor of conveyors) {
    const position = worldTileToScreen(conveyor.anchor, viewState.camera, scene.viewport);
    drawConveyorItem(context, assets, conveyor, position, placementWorld);
  }
  return { structures: structures.length, conveyors: conveyors.length, constructionSites };
}
