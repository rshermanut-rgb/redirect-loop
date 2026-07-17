import { worldTileToScreen } from "../view/camera.js";

const DIRECTION_FRAME_INDEX = Object.freeze({
  NORTH: 0,
  EAST: 1,
  SOUTH: 2,
  WEST: 3
});

const DIRECTION_OFFSETS = Object.freeze({
  NORTH: Object.freeze({ x: 0, y: -1 }),
  EAST: Object.freeze({ x: 1, y: 0 }),
  SOUTH: Object.freeze({ x: 0, y: 1 }),
  WEST: Object.freeze({ x: -1, y: 0 })
});

const ITEM_FRAME_INDEX = Object.freeze({
  "iron-ore": 0,
  "metal-plates": 1
});

const PORTS_BY_BUILDING_TYPE = Object.freeze({
  extractor: Object.freeze([
    Object.freeze({ kind: "output", contact: Object.freeze({ x: 1, y: 1 }), edge: "EAST" })
  ]),
  smelter: Object.freeze([
    Object.freeze({ kind: "input", contact: Object.freeze({ x: 0, y: 1 }), edge: "WEST" }),
    Object.freeze({ kind: "output", contact: Object.freeze({ x: 1, y: 1 }), edge: "EAST" })
  ]),
  storage: Object.freeze([
    Object.freeze({ kind: "input", contact: Object.freeze({ x: 0, y: 1 }), edge: "WEST" })
  ])
});

function wholeTick(value) {
  return Number.isInteger(value) && value >= 0 ? value : 0;
}

function movementTicksPerTile(placementWorld) {
  const candidates = [
    placementWorld?.logistics?.conveyorTicksPerTile,
    placementWorld?.logistics?.movementTicksPerTile,
    placementWorld?.logistics?.movementTicks,
    placementWorld?.production?.logistics?.conveyorTicksPerTile
  ];
  return candidates.find((value) => Number.isInteger(value) && value > 0) ?? 10;
}

function directionOffset(direction) {
  return DIRECTION_OFFSETS[direction] ?? DIRECTION_OFFSETS.EAST;
}

export function conveyorDirectionFrameIndex(direction) {
  return DIRECTION_FRAME_INDEX[direction] ?? DIRECTION_FRAME_INDEX.EAST;
}

export function conveyorBeltFrame(direction, simulationTick = 0) {
  const directionFrame = conveyorDirectionFrameIndex(direction);
  const animationFrame = Math.floor(wholeTick(simulationTick) * 4 / 5) % 4;
  return directionFrame * 4 + animationFrame;
}

function inboundOffset(previousTile, currentTile) {
  if (!previousTile || !currentTile ||
      !Number.isInteger(previousTile.x) || !Number.isInteger(previousTile.y) ||
      !Number.isInteger(currentTile.x) || !Number.isInteger(currentTile.y)) {
    return { x: 0, y: 0 };
  }
  const x = previousTile.x - currentTile.x;
  const y = previousTile.y - currentTile.y;
  return Math.abs(x) + Math.abs(y) === 1 ? { x, y } : { x: 0, y: 0 };
}

export function quantizeConveyorItemPosition(
  position,
  direction,
  progressTicks,
  totalTicks = 10,
  previousTile = null,
  currentTile = null
) {
  const safeTotal = Number.isInteger(totalTicks) && totalTicks > 0 ? totalTicks : 10;
  const safeProgress = Math.max(0, Math.min(safeTotal, wholeTick(progressTicks)));
  const inbound = inboundOffset(previousTile, currentTile);
  const outbound = directionOffset(direction);
  const firstHalf = safeProgress * 2 <= safeTotal;
  const offset = firstHalf ? {
    x: Math.round(inbound.x * 8 * (safeTotal - safeProgress * 2) / safeTotal),
    y: Math.round(inbound.y * 8 * (safeTotal - safeProgress * 2) / safeTotal)
  } : {
    x: Math.round(outbound.x * 8 * (safeProgress * 2 - safeTotal) / safeTotal),
    y: Math.round(outbound.y * 8 * (safeProgress * 2 - safeTotal) / safeTotal)
  };
  return {
    x: position.x + 5 + offset.x,
    y: position.y + 5 + offset.y
  };
}

export function drawDirectionalConveyor(
  context,
  assets,
  placement,
  position,
  simulationTick = 0
) {
  const frame = conveyorBeltFrame(placement.direction, simulationTick);
  context.drawImage(
    assets.conveyorDirectional,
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

export function drawConveyorItem(context, assets, placement, position, placementWorld) {
  const item = placement.machineState?.item ?? null;
  const frame = ITEM_FRAME_INDEX[item?.resourceId];
  if (!Number.isInteger(frame)) return false;
  const itemPosition = quantizeConveyorItemPosition(
    position,
    placement.direction,
    item.movementProgressTicks ?? placement.machineState?.movementProgressTicks,
    movementTicksPerTile(placementWorld),
    item.previousTile,
    placement.anchor
  );
  context.drawImage(
    assets.conveyorItems,
    frame * 6,
    0,
    6,
    6,
    itemPosition.x,
    itemPosition.y,
    6,
    6
  );
  return true;
}

function markerPosition(scene, viewState, structure, port) {
  const contactTile = {
    x: structure.anchor.x + port.contact.x,
    y: structure.anchor.y + port.contact.y
  };
  const position = worldTileToScreen(contactTile, viewState.camera, scene.viewport);
  if (port.edge === "WEST") return { x: position.x - 4, y: position.y + 4 };
  return { x: position.x + 12, y: position.y + 4 };
}

function portsForStructure(placementWorld, structure) {
  const definition = placementWorld.logistics?.machinePorts?.find((entry) =>
    entry.buildingType === structure.buildingType);
  if (definition) {
    return definition.ports.map((port) => ({
      kind: String(port.kind).toLowerCase(),
      contact: port.contactOffset,
      edge: port.side
    }));
  }
  return PORTS_BY_BUILDING_TYPE[structure.buildingType] ?? [];
}

export function visibleMachinePortMarkers({
  scene,
  viewState,
  placementWorld,
  placementPresentation
}) {
  if (!placementWorld) return [];
  const showDevelopmentPorts = viewState.devOverlay;
  const showPlayerPlacementPorts = placementPresentation?.selectedItemId === "conveyor";
  const showAll = showDevelopmentPorts || showPlayerPlacementPorts;
  let selectedStructureId = null;
  if (!showAll && viewState.selectedTile) {
    const structures = [...placementWorld.placements, ...placementWorld.authoredStructures];
    selectedStructureId = structures.find((structure) => {
      const footprint = structure.footprint;
      return viewState.selectedTile.x >= footprint.x &&
        viewState.selectedTile.x < footprint.x + footprint.width &&
        viewState.selectedTile.y >= footprint.y &&
        viewState.selectedTile.y < footprint.y + footprint.height;
    })?.id ?? null;
  }
  if (!showAll && !selectedStructureId) return [];

  const markers = [];
  const structures = [...placementWorld.authoredStructures, ...placementWorld.placements];
  for (const structure of structures) {
    const owner = String(structure.ownerId ?? structure.owner ?? "").toUpperCase();
    if (showPlayerPlacementPorts && !showDevelopmentPorts && owner !== "PLAYER") continue;
    if (!showAll && structure.id !== selectedStructureId) continue;
    for (const port of portsForStructure(placementWorld, structure)) {
      markers.push({
        structureId: structure.id,
        kind: port.kind,
        ...markerPosition(scene, viewState, structure, port)
      });
    }
  }
  return markers;
}

export function drawVisibleMachinePorts(
  context,
  assets,
  scene,
  viewState,
  placementWorld,
  placementPresentation
) {
  const markers = visibleMachinePortMarkers({
    scene,
    viewState,
    placementWorld,
    placementPresentation
  });
  for (const marker of markers) {
    const frame = marker.kind === "input" ? 0 : 1;
    context.drawImage(assets.machinePorts, frame * 8, 0, 8, 8, marker.x, marker.y, 8, 8);
  }
  return markers.length;
}
