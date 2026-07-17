import {
  insertInventory,
  inventoryAvailableSpace,
  inventoryQuantity,
  removeInventory
} from "./inventory.js";
import {
  OWNER_IDS,
  OWNER_ID_ORDER,
  normalizeOwnerId,
  ownerIdOf,
  ownerItemPrefix,
  sameOwner,
  withCanonicalOwner
} from "./owners.js";
import { synchronizeProductionStructures } from "./production.js";

export const CONVEYOR_DIRECTIONS = Object.freeze({
  NORTH: "NORTH",
  EAST: "EAST",
  SOUTH: "SOUTH",
  WEST: "WEST"
});

export const DEFAULT_CONVEYOR_DIRECTION = CONVEYOR_DIRECTIONS.EAST;

export const CONVEYOR_STATES = Object.freeze({
  EMPTY: "EMPTY",
  MOVING_ORE: "MOVING ORE",
  MOVING_PLATE: "MOVING PLATE",
  BLOCKED: "BLOCKED",
  INVALID_OUTPUT: "INVALID OUTPUT",
  WAITING_FOR_INPUT: "WAITING FOR INPUT"
});

export const LOGISTICS_TARGET_TYPES = Object.freeze({
  CONVEYOR: "CONVEYOR",
  SMELTER: "SMELTER",
  STORAGE: "STORAGE",
  TRADE_STATION: "TRADE STATION",
  BLOCKED_TERRAIN: "BLOCKED TERRAIN",
  NONE: "NONE"
});

const DIRECTION_ORDER = Object.freeze([
  CONVEYOR_DIRECTIONS.NORTH,
  CONVEYOR_DIRECTIONS.EAST,
  CONVEYOR_DIRECTIONS.SOUTH,
  CONVEYOR_DIRECTIONS.WEST
]);

const DIRECTION_OFFSETS = Object.freeze({
  NORTH: Object.freeze({ x: 0, y: -1 }),
  EAST: Object.freeze({ x: 1, y: 0 }),
  SOUTH: Object.freeze({ x: 0, y: 1 }),
  WEST: Object.freeze({ x: -1, y: 0 })
});

const REQUIRED_MACHINE_TYPES = Object.freeze([
  "headquarters",
  "generator",
  "extractor",
  "smelter",
  "storage",
  "trade-station"
]);

const REQUIRED_RESOURCE_IDS = Object.freeze(["iron-ore", "metal-plates"]);

function copyPoint(point) {
  return { x: point.x, y: point.y };
}

function samePoint(first, second) {
  return first.x === second.x && first.y === second.y;
}

function addPoint(first, second) {
  return { x: first.x + second.x, y: first.y + second.y };
}

function exactIds(entries, expectedIds, label, idSelector = (entry) => entry?.buildingType) {
  if (!Array.isArray(entries) || entries.length !== expectedIds.length) {
    throw new Error(`${label} must contain exactly ${expectedIds.length} entries.`);
  }
  const ids = entries.map(idSelector);
  if (new Set(ids).size !== expectedIds.length || expectedIds.some((id) => !ids.includes(id))) {
    throw new Error(`${label} contains an unapproved or duplicate ID.`);
  }
}

function normalizedOffset(value, label) {
  if (!Number.isInteger(value?.x) || !Number.isInteger(value?.y)) {
    throw new Error(`${label} must use integer x/y offsets.`);
  }
  return copyPoint(value);
}

function normalizePort(port, supportedResourceIds, label) {
  if (typeof port?.id !== "string" || port.id.length === 0 ||
      !["INPUT", "OUTPUT"].includes(port.kind) ||
      !DIRECTION_ORDER.includes(port.side) ||
      typeof port.inventoryId !== "string" || port.inventoryId.length === 0) {
    throw new Error(`${label} has incomplete port metadata.`);
  }
  if (!Array.isArray(port.resourceIds) || port.resourceIds.length === 0 ||
      new Set(port.resourceIds).size !== port.resourceIds.length ||
      port.resourceIds.some((id) => !supportedResourceIds.includes(id))) {
    throw new Error(`${label} has unsupported or duplicate resources.`);
  }
  return {
    id: port.id,
    kind: port.kind,
    side: port.side,
    inventoryId: port.inventoryId,
    contactOffset: normalizedOffset(port.contactOffset, `${label} contact`),
    targetOffset: normalizedOffset(port.targetOffset, `${label} target`),
    resourceIds: [...port.resourceIds]
  };
}

function assertExactPortContract(machinePorts) {
  const byType = new Map(machinePorts.map((entry) => [entry.buildingType, entry.ports]));
  const expected = [
    ["headquarters", []],
    ["generator", []],
    ["extractor", [
      ["output", "OUTPUT", "EAST", "output", { x: 1, y: 1 }, { x: 2, y: 1 }, ["iron-ore"]]
    ]],
    ["smelter", [
      ["input", "INPUT", "WEST", "input", { x: 0, y: 1 }, { x: -1, y: 1 }, ["iron-ore"]],
      ["output", "OUTPUT", "EAST", "output", { x: 1, y: 1 }, { x: 2, y: 1 }, ["metal-plates"]]
    ]],
    ["storage", [
      ["input", "INPUT", "WEST", "contents", { x: 0, y: 1 }, { x: -1, y: 1 }, REQUIRED_RESOURCE_IDS],
      ["output", "OUTPUT", "EAST", "contents", { x: 1, y: 1 }, { x: 2, y: 1 }, ["metal-plates"]]
    ]],
    ["trade-station", [
      ["input", "INPUT", "WEST", "cargo", { x: 0, y: 1 }, { x: -1, y: 1 }, ["metal-plates"]]
    ]]
  ];
  for (const [buildingType, expectedPorts] of expected) {
    const ports = byType.get(buildingType);
    if (ports.length !== expectedPorts.length) {
      throw new Error(`Logistics port count does not match the prototype: ${buildingType}.`);
    }
    for (let index = 0; index < expectedPorts.length; index += 1) {
      const [id, kind, side, inventoryId, contactOffset, targetOffset, resourceIds] = expectedPorts[index];
      const port = ports[index];
      if (port.id !== id || port.kind !== kind || port.side !== side || port.inventoryId !== inventoryId ||
          !samePoint(port.contactOffset, contactOffset) || !samePoint(port.targetOffset, targetOffset) ||
          port.resourceIds.length !== resourceIds.length ||
          resourceIds.some((resourceId) => !port.resourceIds.includes(resourceId))) {
        throw new Error(`Logistics port definition does not match the prototype: ${buildingType}.${id}.`);
      }
    }
  }
}

export function normalizeLogisticsData(data, production) {
  if (!Number.isInteger(data?.movementTicksPerTile) || data.movementTicksPerTile <= 0) {
    throw new Error("Logistics movement ticks per tile must be a positive integer.");
  }
  exactIds(
    (data.supportedResourceIds ?? []).map((id) => ({ id })),
    REQUIRED_RESOURCE_IDS,
    "Logistics supported resources",
    (entry) => entry?.id
  );
  for (const resourceId of data.supportedResourceIds) {
    if (!production.transferableResourceIds.includes(resourceId)) {
      throw new Error(`Logistics resource is not production-transferable: ${resourceId}.`);
    }
  }
  exactIds(data.machinePorts, REQUIRED_MACHINE_TYPES, "Logistics machine ports");
  const machinePorts = data.machinePorts.map((definition) => {
    if (!Array.isArray(definition.ports)) {
      throw new Error(`Logistics ports must be an array: ${definition.buildingType}.`);
    }
    const ports = definition.ports.map((port, index) => normalizePort(
      port,
      data.supportedResourceIds,
      `${definition.buildingType} port ${index}`
    ));
    if (new Set(ports.map((port) => port.id)).size !== ports.length) {
      throw new Error(`Logistics port IDs must be unique per machine: ${definition.buildingType}.`);
    }
    return { buildingType: definition.buildingType, ports };
  });
  assertExactPortContract(machinePorts);
  return {
    movementTicksPerTile: data.movementTicksPerTile,
    supportedResourceIds: [...data.supportedResourceIds],
    machinePorts
  };
}

export function conveyorDirectionOffset(direction) {
  const offset = DIRECTION_OFFSETS[direction];
  if (!offset) throw new Error(`Unknown Conveyor direction: ${direction}.`);
  return copyPoint(offset);
}

export function rotateConveyorDirection(direction, step = 1) {
  if (!Number.isInteger(step)) throw new Error("Conveyor rotation step must be an integer.");
  const index = DIRECTION_ORDER.indexOf(direction);
  if (index < 0) throw new Error(`Unknown Conveyor direction: ${direction}.`);
  const rotatedIndex = ((index + step) % DIRECTION_ORDER.length + DIRECTION_ORDER.length) % DIRECTION_ORDER.length;
  return DIRECTION_ORDER[rotatedIndex];
}

export function machinePorts(logistics, buildingType) {
  return logistics.machinePorts.find((definition) => definition.buildingType === buildingType)?.ports ?? [];
}

export function portWorldPositions(structure, logistics) {
  return machinePorts(logistics, structure.buildingType).map((port) => ({
    id: port.id,
    kind: port.kind,
    side: port.side,
    inventoryId: port.inventoryId,
    resourceIds: [...port.resourceIds],
    contactTile: addPoint(structure.anchor, port.contactOffset),
    targetTile: addPoint(structure.anchor, port.targetOffset)
  }));
}

function validDirection(direction) {
  return DIRECTION_ORDER.includes(direction);
}

export function initializeLogisticsStructure(structure, logistics, direction = DEFAULT_CONVEYOR_DIRECTION) {
  const ownedStructure = withCanonicalOwner(structure);
  if (!logistics || ownedStructure.buildingType !== "conveyor") return ownedStructure;
  if (!validDirection(direction)) throw new Error(`Unknown Conveyor direction: ${direction}.`);
  return {
    ...ownedStructure,
    direction,
    operationalState: CONVEYOR_STATES.EMPTY,
    machineState: {
      ownerId: ownedStructure.ownerId,
      item: null,
      movementProgressTicks: 0
    }
  };
}

function allStructures(state) {
  return [...state.authoredStructures, ...state.placements];
}

function containsTile(structure, tile) {
  return tile.x >= structure.footprint.x && tile.x < structure.footprint.x + structure.footprint.width &&
    tile.y >= structure.footprint.y && tile.y < structure.footprint.y + structure.footprint.height;
}

function structureAtTile(structures, tile) {
  return structures.find((structure) => containsTile(structure, tile)) ?? null;
}

function tileAt(items, tile) {
  return items.find((item) => item.x === tile.x && item.y === tile.y) ?? null;
}

export function conveyorTargetTile(conveyor) {
  return addPoint(conveyor.anchor, conveyorDirectionOffset(conveyor.direction));
}

function inputPortAt(structure, conveyor, targetTile, logistics) {
  return portWorldPositions(structure, logistics).find((port) =>
    port.kind === "INPUT" && samePoint(port.contactTile, targetTile) && samePoint(port.targetTile, conveyor.anchor)
  ) ?? null;
}

function blockedTerrainAt(state, tile) {
  if (tile.x < 0 || tile.y < 0 || tile.x >= state.map.columns || tile.y >= state.map.rows) return true;
  if (state.map.terrainRows[tile.y][tile.x] !== "g") return true;
  if (tileAt(state.roads, tile)) return true;
  if (tileAt(state.scenery, tile)?.blocksPlacement) return true;
  if (tileAt(state.deposits, tile)) return true;
  return false;
}

function targetResult(type, tile, details = {}) {
  return {
    type,
    tile: copyPoint(tile),
    structureId: details.structureId ?? null,
    portId: details.portId ?? null,
    inventoryId: details.inventoryId ?? null,
    ownerId: details.ownerId ?? null,
    acceptsResource: details.acceptsResource ?? null,
    available: details.available ?? false,
    reason: details.reason ?? null
  };
}

export function describeConveyorTarget(state, conveyor, resourceId = conveyor.machineState?.item?.resourceId ?? null) {
  if (!state.logistics || conveyor.buildingType !== "conveyor" || !validDirection(conveyor.direction)) {
    throw new Error("Conveyor target inspection requires an initialized logistics Conveyor.");
  }
  const conveyorOwnerId = ownerIdOf(conveyor);
  const carriedItem = conveyor.machineState?.item ?? null;
  if (carriedItem && ownerIdOf(carriedItem, conveyorOwnerId) !== conveyorOwnerId) {
    return targetResult(LOGISTICS_TARGET_TYPES.BLOCKED_TERRAIN, conveyorTargetTile(conveyor), {
      ownerId: conveyorOwnerId,
      reason: "ITEM OWNER MISMATCH"
    });
  }
  const targetTile = conveyorTargetTile(conveyor);
  const targetStructure = structureAtTile(allStructures(state), targetTile);
  if (targetStructure?.buildingType === "conveyor") {
    const destinationOwnerId = ownerIdOf(targetStructure);
    const ownerMatches = destinationOwnerId === conveyorOwnerId;
    const accepted = resourceId === null || state.logistics.supportedResourceIds.includes(resourceId);
    const empty = targetStructure.machineState?.item === null;
    return targetResult(LOGISTICS_TARGET_TYPES.CONVEYOR, targetTile, {
      structureId: targetStructure.id,
      ownerId: destinationOwnerId,
      acceptsResource: accepted,
      available: ownerMatches && accepted && empty,
      reason: !ownerMatches ? "OWNER MISMATCH" : !accepted ? "RESOURCE REJECTED" : empty ? null : "OCCUPIED"
    });
  }
  if (targetStructure) {
    const destinationOwnerId = ownerIdOf(targetStructure);
    const ownerMatches = destinationOwnerId === conveyorOwnerId;
    const port = inputPortAt(targetStructure, conveyor, targetTile, state.logistics);
    if (!port) {
      return targetResult(LOGISTICS_TARGET_TYPES.BLOCKED_TERRAIN, targetTile, {
        structureId: targetStructure.id,
        ownerId: destinationOwnerId,
        reason: "NO INPUT PORT"
      });
    }
    const inventory = targetStructure.machineState?.inventories?.[port.inventoryId];
    const acceptsResource = resourceId === null ? null : port.resourceIds.includes(resourceId);
    const hasRoom = inventory ? inventoryAvailableSpace(inventory) >= 1 : false;
    const type = targetStructure.buildingType === "smelter" ? LOGISTICS_TARGET_TYPES.SMELTER :
      targetStructure.buildingType === "trade-station" ? LOGISTICS_TARGET_TYPES.TRADE_STATION :
        LOGISTICS_TARGET_TYPES.STORAGE;
    return targetResult(type, targetTile, {
      structureId: targetStructure.id,
      ownerId: destinationOwnerId,
      portId: port.id,
      inventoryId: port.inventoryId,
      acceptsResource,
      available: ownerMatches && acceptsResource === true && hasRoom,
      reason: !ownerMatches ? "OWNER MISMATCH" : acceptsResource === false ? "RESOURCE REJECTED" : !hasRoom ? "FULL" : null
    });
  }
  if (blockedTerrainAt(state, targetTile)) {
    return targetResult(LOGISTICS_TARGET_TYPES.BLOCKED_TERRAIN, targetTile, { reason: "BLOCKED TERRAIN" });
  }
  return targetResult(LOGISTICS_TARGET_TYPES.NONE, targetTile, { reason: "NO RECEIVER" });
}

function copyItemWithProgress(item, movementProgressTicks, fallbackOwner) {
  return {
    ...item,
    ownerId: ownerIdOf(item, fallbackOwner),
    previousTile: copyPoint(item.previousTile),
    sourceLocation: { ...item.sourceLocation },
    movementProgressTicks
  };
}

function progressConveyor(structure, movementTicksPerTile) {
  const item = structure.machineState?.item;
  if (structure.buildingType !== "conveyor" || !item) return structure;
  const movementProgressTicks = Math.min(movementTicksPerTile, item.movementProgressTicks + 1);
  return {
    ...structure,
    machineState: {
      ...structure.machineState,
      item: copyItemWithProgress(item, movementProgressTicks, structure),
      movementProgressTicks
    }
  };
}

function outputPortFor(structure, logistics) {
  return portWorldPositions(structure, logistics).find((port) => port.kind === "OUTPUT") ?? null;
}

function machineOutputIntent(structure, structures, state) {
  if (!structure.machineState) return null;
  const ownerId = ownerIdOf(structure);
  const port = outputPortFor(structure, state.logistics);
  if (!port) return null;
  const resourceId = port.resourceIds[0];
  const inventory = structure.machineState.inventories[port.inventoryId];
  if (inventoryQuantity(inventory, resourceId) < 1) return null;
  const destination = structureAtTile(structures, port.targetTile);
  if (destination?.buildingType !== "conveyor" || destination.machineState.item !== null ||
      ownerIdOf(destination) !== ownerId) return null;
  return {
    id: `intent:${structure.id}`,
    ownerId,
    sourceId: structure.id,
    sourceType: "MACHINE",
    sourceInventoryId: port.inventoryId,
    resourceId,
    previousTile: port.contactTile,
    destinationId: destination.id,
    destinationType: "CONVEYOR",
    destinationKey: `conveyor:${destination.id}`
  };
}

function conveyorIntent(conveyor, state) {
  const item = conveyor.machineState?.item;
  if (!item || item.movementProgressTicks < state.logistics.movementTicksPerTile) return null;
  const ownerId = ownerIdOf(conveyor);
  if (ownerIdOf(item, ownerId) !== ownerId) return null;
  const target = describeConveyorTarget(state, conveyor, item.resourceId);
  if (!target.available) return null;
  if (target.type === LOGISTICS_TARGET_TYPES.CONVEYOR) {
    return {
      id: `intent:${conveyor.id}`,
      ownerId,
      sourceId: conveyor.id,
      sourceType: "CONVEYOR",
      resourceId: item.resourceId,
      destinationId: target.structureId,
      destinationType: "CONVEYOR",
      destinationKey: `conveyor:${target.structureId}`
    };
  }
  if ([
    LOGISTICS_TARGET_TYPES.SMELTER,
    LOGISTICS_TARGET_TYPES.STORAGE,
    LOGISTICS_TARGET_TYPES.TRADE_STATION
  ].includes(target.type)) {
    return {
      id: `intent:${conveyor.id}`,
      ownerId,
      sourceId: conveyor.id,
      sourceType: "CONVEYOR",
      resourceId: item.resourceId,
      destinationId: target.structureId,
      destinationType: "MACHINE",
      destinationInventoryId: target.inventoryId,
      destinationKey: `machine:${target.structureId}:${target.inventoryId}`
    };
  }
  return null;
}

function stableSourceOrder(first, second) {
  if (first.sourceId < second.sourceId) return -1;
  if (first.sourceId > second.sourceId) return 1;
  return first.id < second.id ? -1 : first.id > second.id ? 1 : 0;
}

export function createTransferIntentions(state) {
  if (!state.logistics) return { state, intentions: [] };
  const authoredStructures = state.authoredStructures.map((structure) =>
    progressConveyor(structure, state.logistics.movementTicksPerTile)
  );
  const placements = state.placements.map((structure) =>
    progressConveyor(structure, state.logistics.movementTicksPerTile)
  );
  const progressedState = { ...state, authoredStructures, placements };
  const structures = allStructures(progressedState);
  const intentions = [];
  for (const structure of structures) {
    const intent = structure.buildingType === "conveyor" ?
      conveyorIntent(structure, progressedState) : machineOutputIntent(structure, structures, progressedState);
    if (intent) intentions.push(intent);
  }
  return { state: progressedState, intentions: intentions.sort(stableSourceOrder) };
}

export function resolveTransferIntentions(intentions) {
  const claimedDestinations = new Set();
  const accepted = [];
  const rejected = [];
  for (const intent of [...intentions].sort(stableSourceOrder)) {
    if (claimedDestinations.has(intent.destinationKey)) {
      rejected.push({ ...intent, rejectionReason: "DESTINATION CONFLICT" });
      continue;
    }
    claimedDestinations.add(intent.destinationKey);
    accepted.push(intent);
  }
  return { accepted, rejected };
}

function paddedItemId(owner, sequence) {
  return `${ownerItemPrefix(owner)}-${String(sequence).padStart(6, "0")}`;
}

function itemSequences(state) {
  return Object.fromEntries(OWNER_ID_ORDER.map((ownerId) => {
    const sequence = state.nextItemSequenceByOwner?.[ownerId] ??
      (ownerId === OWNER_IDS.PLAYER ? state.nextItemSequence : 1) ?? 1;
    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error(`Next item sequence must be a positive integer: ${ownerId}.`);
    }
    return [ownerId, sequence];
  }));
}

function inventoryOwnerId(inventory, fallbackOwner) {
  return normalizeOwnerId(inventory?.ownerId, ownerIdOf(fallbackOwner));
}

function removeConveyorItem(structure) {
  return {
    ...structure,
    machineState: { ...structure.machineState, item: null, movementProgressTicks: 0 }
  };
}

function insertConveyorItem(structure, item, previousTile) {
  const movedItem = {
    ...item,
    currentConveyorId: structure.id,
    previousTile: copyPoint(previousTile),
    sourceLocation: { ...item.sourceLocation },
    movementProgressTicks: 0
  };
  return {
    ...structure,
    machineState: { ...structure.machineState, item: movedItem, movementProgressTicks: 0 }
  };
}

function updateStructureCollections(state, structuresById) {
  return {
    ...state,
    authoredStructures: state.authoredStructures.map((structure) => structuresById.get(structure.id)),
    placements: state.placements.map((structure) => structuresById.get(structure.id))
  };
}

export function applyTransferIntentions(state, accepted) {
  const structuresById = new Map(allStructures(state).map((structure) => [structure.id, structure]));
  const nextItemSequenceByOwner = itemSequences(state);
  const retainsOwnerSequences = state.nextItemSequenceByOwner !== undefined ||
    accepted.some((intent) => normalizeOwnerId(intent.ownerId, OWNER_IDS.PLAYER) !== OWNER_IDS.PLAYER);
  const transfers = [];
  for (const intent of accepted) {
    let source = structuresById.get(intent.sourceId);
    let destination = structuresById.get(intent.destinationId);
    if (!source || !destination) throw new Error(`Logistics transfer references a missing structure: ${intent.id}.`);
    const ownerId = ownerIdOf(source);
    if (ownerIdOf(destination) !== ownerId || normalizeOwnerId(intent.ownerId, ownerId) !== ownerId) {
      throw new Error(`Logistics transfer cannot cross owners: ${intent.id}.`);
    }

    if (intent.sourceType === "MACHINE") {
      const sourceInventory = source.machineState.inventories[intent.sourceInventoryId];
      if (inventoryOwnerId(sourceInventory, source) !== ownerId) {
        throw new Error(`Machine inventory owner does not match its structure: ${intent.id}.`);
      }
      const removed = removeInventory(sourceInventory, intent.resourceId, 1);
      if (!removed.ok || destination.machineState.item !== null) {
        throw new Error(`Accepted machine transfer became invalid during apply: ${intent.id}.`);
      }
      source = {
        ...source,
        machineState: {
          ...source.machineState,
          inventories: { ...source.machineState.inventories, [intent.sourceInventoryId]: removed.inventory }
        }
      };
      const item = {
        id: paddedItemId(ownerId, nextItemSequenceByOwner[ownerId]),
        ownerId,
        resourceId: intent.resourceId,
        currentConveyorId: destination.id,
        sourceLocation: { type: "MACHINE", sourceId: source.id },
        previousTile: copyPoint(intent.previousTile),
        movementProgressTicks: 0
      };
      nextItemSequenceByOwner[ownerId] += 1;
      destination = insertConveyorItem(destination, item, intent.previousTile);
      transfers.push({ ...intent, itemId: item.id });
    } else {
      const item = source.machineState.item;
      if (!item || item.resourceId !== intent.resourceId) {
        throw new Error(`Accepted Conveyor transfer lost its source item: ${intent.id}.`);
      }
      if (ownerIdOf(item, ownerId) !== ownerId) {
        throw new Error(`Conveyor item owner does not match its structure: ${intent.id}.`);
      }
      if (intent.destinationType === "CONVEYOR") {
        if (destination.machineState.item !== null) {
          throw new Error(`Accepted Conveyor destination became occupied: ${intent.id}.`);
        }
        source = removeConveyorItem(source);
        destination = insertConveyorItem(destination, item, source.anchor);
      } else {
        const destinationInventory = destination.machineState.inventories[intent.destinationInventoryId];
        if (inventoryOwnerId(destinationInventory, destination) !== ownerId) {
          throw new Error(`Machine inventory owner does not match its structure: ${intent.id}.`);
        }
        const inserted = insertInventory(
          destinationInventory,
          intent.resourceId,
          1
        );
        if (!inserted.ok) throw new Error(`Accepted machine intake became invalid: ${intent.id}.`);
        source = removeConveyorItem(source);
        destination = {
          ...destination,
          machineState: {
            ...destination.machineState,
            inventories: {
              ...destination.machineState.inventories,
              [intent.destinationInventoryId]: inserted.inventory
            }
          }
        };
      }
      transfers.push({ ...intent, itemId: item.id });
    }
    structuresById.set(source.id, source);
    structuresById.set(destination.id, destination);
  }
  return {
    state: {
      ...updateStructureCollections(state, structuresById),
      nextItemSequence: nextItemSequenceByOwner[OWNER_IDS.PLAYER],
      ...(retainsOwnerSequences ? { nextItemSequenceByOwner } : {})
    },
    transfers
  };
}

function hasRecognizedUpstream(state, conveyor) {
  const structures = allStructures(state);
  for (const source of structures) {
    if (source.id === conveyor.id || !sameOwner(source, conveyor)) continue;
    if (source.buildingType === "conveyor" && samePoint(conveyorTargetTile(source), conveyor.anchor)) return true;
    const port = outputPortFor(source, state.logistics);
    if (port && samePoint(port.targetTile, conveyor.anchor)) return true;
  }
  return false;
}

function conveyorOperationalState(state, conveyor) {
  const item = conveyor.machineState.item;
  if (!item) return hasRecognizedUpstream(state, conveyor) ?
    CONVEYOR_STATES.WAITING_FOR_INPUT : CONVEYOR_STATES.EMPTY;
  if (item.movementProgressTicks < state.logistics.movementTicksPerTile) {
    return item.resourceId === "iron-ore" ? CONVEYOR_STATES.MOVING_ORE : CONVEYOR_STATES.MOVING_PLATE;
  }
  const target = describeConveyorTarget(state, conveyor, item.resourceId);
  if ([
    LOGISTICS_TARGET_TYPES.CONVEYOR,
    LOGISTICS_TARGET_TYPES.SMELTER,
    LOGISTICS_TARGET_TYPES.STORAGE,
    LOGISTICS_TARGET_TYPES.TRADE_STATION
  ]
    .includes(target.type) && target.acceptsResource !== false) {
    return CONVEYOR_STATES.BLOCKED;
  }
  return CONVEYOR_STATES.INVALID_OUTPUT;
}

export function synchronizeConveyorStates(state) {
  if (!state.logistics) return state;
  const power = state.powerByOwner ?? state.power;
  const syncedProduction = {
    ...state,
    authoredStructures: synchronizeProductionStructures(state.authoredStructures, power, state.production),
    placements: synchronizeProductionStructures(state.placements, power, state.production)
  };
  const applyState = (structure) => structure.buildingType === "conveyor" ? {
    ...structure,
    machineState: { ...structure.machineState, ownerId: ownerIdOf(structure) },
    operationalState: conveyorOperationalState(syncedProduction, structure)
  } : structure;
  return {
    ...syncedProduction,
    authoredStructures: syncedProduction.authoredStructures.map(applyState),
    placements: syncedProduction.placements.map(applyState)
  };
}

export function advanceLogisticsTick(state) {
  if (!state.logistics) return { state, intentions: [], acceptedTransfers: [], rejectedTransfers: [] };
  const intentionResult = createTransferIntentions(state);
  const resolution = resolveTransferIntentions(intentionResult.intentions);
  const application = applyTransferIntentions(intentionResult.state, resolution.accepted);
  return {
    state: synchronizeConveyorStates(application.state),
    intentions: intentionResult.intentions,
    acceptedTransfers: application.transfers,
    rejectedTransfers: resolution.rejected
  };
}

function zeroCounts(resourceIds) {
  return Object.fromEntries(resourceIds.map((resourceId) => [resourceId, 0]));
}

function quantitiesInStructures(structures, resourceIds, owner = OWNER_IDS.PLAYER) {
  const ownerId = ownerIdOf(owner);
  const quantities = zeroCounts(resourceIds);
  for (const structure of structures) {
    if (ownerIdOf(structure) !== ownerId || !structure.machineState) continue;
    for (const inventory of Object.values(structure.machineState.inventories ?? {})) {
      if (inventoryOwnerId(inventory, structure) !== ownerId) {
        throw new Error(`Inventory owner does not match structure during conservation audit: ${structure.id}.`);
      }
      for (const resourceId of resourceIds) quantities[resourceId] += inventoryQuantity(inventory, resourceId);
    }
    const item = structure.machineState.item;
    if (item) {
      if (ownerIdOf(item, structure) !== ownerId) {
        throw new Error(`Item owner does not match Conveyor during conservation audit: ${structure.id}.`);
      }
      if (resourceIds.includes(item.resourceId)) quantities[item.resourceId] += 1;
    }
  }
  return quantities;
}

export function createLogisticsAudit(structures, supportedResourceIds, owner = OWNER_IDS.PLAYER) {
  const starting = quantitiesInStructures(structures, supportedResourceIds, owner);
  return {
    resourceIds: [...supportedResourceIds],
    starting,
    sourceProduced: zeroCounts(supportedResourceIds),
    recipeConsumed: zeroCounts(supportedResourceIds),
    recipeProduced: zeroCounts(supportedResourceIds),
    externalRemoved: zeroCounts(supportedResourceIds)
  };
}

export function createLogisticsAuditsByOwner(structures, supportedResourceIds) {
  return Object.fromEntries(OWNER_ID_ORDER.map((ownerId) => [
    ownerId,
    createLogisticsAudit(structures, supportedResourceIds, ownerId)
  ]));
}

export function rebaseLogisticsAudit(state) {
  if (!state.logistics) return state;
  const logisticsAuditByOwner = createLogisticsAuditsByOwner(
    allStructures(state),
    state.logistics.supportedResourceIds
  );
  return {
    ...state,
    logisticsAudit: logisticsAuditByOwner[OWNER_IDS.PLAYER],
    logisticsAuditByOwner
  };
}

export function recordProductionEvents(state, events) {
  if (!state.logistics || events.length === 0) return state;
  const sourceAudits = state.logisticsAuditByOwner ?? {
    ...createLogisticsAuditsByOwner(allStructures(state), state.logistics.supportedResourceIds),
    [OWNER_IDS.PLAYER]: state.logisticsAudit
  };
  const logisticsAuditByOwner = Object.fromEntries(OWNER_ID_ORDER.map((ownerId) => {
    const source = sourceAudits[ownerId];
    return [ownerId, {
      ...source,
      sourceProduced: { ...source.sourceProduced },
      recipeConsumed: { ...source.recipeConsumed },
      recipeProduced: { ...source.recipeProduced },
      externalRemoved: { ...source.externalRemoved }
    }];
  }));
  for (const event of events) {
    const ownerId = normalizeOwnerId(event.ownerId, OWNER_IDS.PLAYER);
    const audit = logisticsAuditByOwner[ownerId];
    if (!audit.resourceIds.includes(event.resourceId)) continue;
    const counter = event.type === "SOURCE PRODUCED" ? "sourceProduced" :
      event.type === "RECIPE CONSUMED" ? "recipeConsumed" :
        event.type === "RECIPE PRODUCED" ? "recipeProduced" : null;
    if (!counter) continue;
    audit[counter][event.resourceId] += event.quantity;
  }
  return {
    ...state,
    logisticsAudit: logisticsAuditByOwner[OWNER_IDS.PLAYER],
    logisticsAuditByOwner
  };
}

export function recordLogisticsExternalRemoval(state, {
  ownerId = OWNER_IDS.PLAYER,
  resourceId,
  quantity
} = {}) {
  if (!state.logistics || !state.logisticsAuditByOwner) {
    throw new Error("External logistics removal requires initialized owner audits.");
  }
  const normalizedOwnerId = normalizeOwnerId(ownerId, OWNER_IDS.PLAYER);
  const sourceAudit = state.logisticsAuditByOwner[normalizedOwnerId];
  if (!sourceAudit?.resourceIds.includes(resourceId)) {
    throw new Error(`External logistics removal references an unsupported resource: ${resourceId}.`);
  }
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new Error("External logistics removal quantity must be a positive integer.");
  }
  const updatedAudit = {
    ...sourceAudit,
    sourceProduced: { ...sourceAudit.sourceProduced },
    recipeConsumed: { ...sourceAudit.recipeConsumed },
    recipeProduced: { ...sourceAudit.recipeProduced },
    externalRemoved: {
      ...sourceAudit.externalRemoved,
      [resourceId]: sourceAudit.externalRemoved[resourceId] + quantity
    }
  };
  const logisticsAuditByOwner = {
    ...state.logisticsAuditByOwner,
    [normalizedOwnerId]: updatedAudit
  };
  return {
    ...state,
    logisticsAudit: logisticsAuditByOwner[OWNER_IDS.PLAYER],
    logisticsAuditByOwner
  };
}

export function auditLogisticsConservation(state, owner = OWNER_IDS.PLAYER) {
  const ownerId = ownerIdOf(owner);
  const audit = state.logisticsAuditByOwner?.[ownerId] ??
    (ownerId === OWNER_IDS.PLAYER ? state.logisticsAudit : null);
  if (!state.logistics || !audit) {
    throw new Error("Logistics conservation audit requires an initialized logistics world.");
  }
  const actual = quantitiesInStructures(allStructures(state), audit.resourceIds, ownerId);
  const resources = audit.resourceIds.map((resourceId) => {
    const startingQuantity = audit.starting[resourceId];
    const producedQuantity = audit.sourceProduced[resourceId];
    const recipeConsumedQuantity = audit.recipeConsumed[resourceId];
    const recipeProducedQuantity = audit.recipeProduced[resourceId];
    const externallyRemovedQuantity = audit.externalRemoved?.[resourceId] ?? 0;
    const expectedQuantity = startingQuantity + producedQuantity + recipeProducedQuantity -
      recipeConsumedQuantity - externallyRemovedQuantity;
    const actualQuantity = actual[resourceId];
    return {
      resourceId,
      startingQuantity,
      producedQuantity,
      recipeConsumedQuantity,
      recipeProducedQuantity,
      externallyRemovedQuantity,
      expectedQuantity,
      actualQuantity,
      delta: actualQuantity - expectedQuantity,
      conserved: actualQuantity === expectedQuantity
    };
  });
  return { ownerId, conserved: resources.every((entry) => entry.conserved), resources };
}

export function auditLogisticsConservationByOwner(state) {
  return Object.fromEntries(OWNER_ID_ORDER.map((ownerId) => [
    ownerId,
    auditLogisticsConservation(state, ownerId)
  ]));
}
