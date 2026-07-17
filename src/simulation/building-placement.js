import {
  calculatePowerByOwner,
  playerPowerProjection
} from "./power-allocation.js";
import {
  advanceProductionTick,
  initializeProductionStructure,
  normalizeProductionData,
  synchronizeProductionStructures
} from "./production.js";
import {
  DEFAULT_CONVEYOR_DIRECTION,
  advanceLogisticsTick,
  initializeLogisticsStructure,
  normalizeLogisticsData,
  rebaseLogisticsAudit,
  recordProductionEvents,
  synchronizeConveyorStates
} from "./logistics.js";
import {
  createResourceLedger,
  deductResources,
  evaluateAffordability,
  resetResourceLedger
} from "./resource-ledger.js";
import {
  advanceClockFrame,
  createSimulationClock,
  resetSimulationClock,
  setClockPaused,
  setClockSpeed,
  toggleClockPause
} from "./simulation-clock.js";
import {
  advanceFoundryWorldTick,
  createFoundryWorld,
  foundryTerritoryAtTile,
  resetFoundryWorld,
  synchronizeFoundryWorld
} from "./foundry-world.js";
import { OWNER_IDS, ownerIdOf } from "./owners.js";
import { TRADE_STATUSES } from "./trade.js";
import {
  advanceTradeWorldTick,
  createTradeWorld,
  resetTradeWorld,
  synchronizeTradeWorld
} from "./trade-world.js";
import {
  advanceResearchWorldTick,
  createResearchWorld,
  resetResearchWorld
} from "./research-world.js";
import {
  advanceWarningsWorldTick,
  createWarningsWorld,
  resetWarningsWorld
} from "./warnings-world.js";
import {
  advanceFinaleWorldTick,
  createFinaleWorld,
  finaleWorldGameplayStopped,
  finaleWorldTerminal,
  resetFinaleWorld
} from "./finale-world.js";

export const BUILDABLE_ITEM_IDS = Object.freeze([
  "generator",
  "extractor",
  "smelter",
  "storage",
  "conveyor",
  "trade-station"
]);

// The release prototype has one processing line. Limiting its two freely
// repeatable expensive machines prevents an unrecoverable construction-wallet
// dead end without adding demolition, refunds, or another economy system.
export const SINGLE_LINE_BUILDING_IDS = Object.freeze(["smelter", "storage"]);

export const PLACEMENT_FAILURES = Object.freeze({
  UNKNOWN_ITEM: "unknown-item",
  INVALID_ANCHOR: "invalid-anchor",
  OUT_OF_BOUNDS: "out-of-bounds",
  WATER: "water",
  ROAD: "road",
  SCENERY: "scenery",
  AUTHORED_STRUCTURE: "authored-structure",
  FACTION_STRUCTURE: "faction-structure",
  FACTION_TERRITORY: "faction-territory",
  PLACED_STRUCTURE: "placed-structure",
  DEPOSIT_REQUIRED: "deposit-required",
  DEPOSIT_USED: "deposit-used",
  DEPOSIT_RESERVED: "deposit-reserved",
  DEPOSIT_UNAVAILABLE: "deposit-unavailable",
  INSUFFICIENT_RESOURCES: "insufficient-resources",
  TRADE_LOCKED: "trade-locked",
  TRADE_STATION_EXISTS: "trade-station-exists",
  SINGLE_LINE_BUILDING_EXISTS: "single-line-building-exists",
  GAMEPLAY_STOPPED: "gameplay-stopped"
});

const RESOURCE_IDS = Object.freeze(["biomass", "iron-ore", "metal-plates", "circuits"]);
const ECONOMY_BUILDING_TYPE_IDS = Object.freeze(["headquarters", ...BUILDABLE_ITEM_IDS]);

const DEPOSIT_AVAILABILITY = Object.freeze({
  PLAYER_CLAIMABLE: "player-claimable",
  UNAVAILABLE: "unavailable"
});

function paddedId(prefix, number) {
  return `${prefix}-${String(number).padStart(3, "0")}`;
}

function copyPoint(point) {
  return { x: point.x, y: point.y };
}

function normalizeCatalog(items) {
  if (!Array.isArray(items) || items.length !== BUILDABLE_ITEM_IDS.length) {
    throw new Error("Placement catalog must contain exactly six buildable items.");
  }
  const sourceById = new Map(items.map((item) => [item.id, item]));
  if (sourceById.size !== BUILDABLE_ITEM_IDS.length ||
      BUILDABLE_ITEM_IDS.some((id) => !sourceById.has(id))) {
    throw new Error("Placement catalog contains an unapproved or duplicate item.");
  }
  return BUILDABLE_ITEM_IDS.map((id) => {
    const source = sourceById.get(id);
    const width = source.footprint?.width;
    const height = source.footprint?.height;
    if (!Number.isInteger(width) || width <= 0 || !Number.isInteger(height) || height <= 0) {
      throw new Error(`Placement footprint must use positive integer dimensions: ${id}.`);
    }
    return {
      id,
      name: source.name,
      purpose: source.purpose,
      requirement: source.requirement,
      footprint: { width, height }
    };
  });
}

function exactIds(entries, expectedIds, label) {
  if (!Array.isArray(entries) || entries.length !== expectedIds.length) {
    throw new Error(`${label} must contain exactly ${expectedIds.length} entries.`);
  }
  const ids = new Set(entries.map((entry) => entry?.id));
  if (ids.size !== expectedIds.length || expectedIds.some((id) => !ids.has(id))) {
    throw new Error(`${label} contains an unapproved or duplicate ID.`);
  }
}

function normalizeEconomy(economyData) {
  if (!economyData) throw new Error("Placement world requires authored economy data.");
  exactIds(economyData.resources, RESOURCE_IDS, "Economy resources");
  exactIds(economyData.buildingTypes, ECONOMY_BUILDING_TYPE_IDS, "Economy building types");

  const resources = economyData.resources.map((resource) => ({
    id: resource.id,
    displayName: resource.displayName,
    hudLabel: resource.hudLabel,
    costCode: resource.costCode,
    iconAsset: resource.iconAsset,
    startingQuantity: resource.startingQuantity
  }));
  for (const resource of resources) {
    if ([resource.displayName, resource.hudLabel, resource.costCode, resource.iconAsset]
      .some((value) => typeof value !== "string" || value.length === 0)) {
      throw new Error(`Economy resource requires complete UI metadata: ${resource.id}.`);
    }
  }
  const validationLedger = createResourceLedger(resources);
  const buildingTypes = economyData.buildingTypes.map((definition) => {
    if (!Number.isInteger(definition.power?.supply) || definition.power.supply < 0 ||
        !Number.isInteger(definition.power?.demand) || definition.power.demand < 0) {
      throw new Error(`Building power values must be non-negative integers: ${definition.id}.`);
    }
    evaluateAffordability(validationLedger, definition.cost);
    return {
      id: definition.id,
      cost: definition.cost.map((entry) => ({
        resourceId: entry.resourceId,
        quantity: entry.quantity
      })),
      power: {
        supply: definition.power.supply,
        demand: definition.power.demand
      }
    };
  });
  const headquarters = buildingTypes.find((definition) => definition.id === "headquarters");
  if (headquarters.cost.length !== 0 || headquarters.power.supply !== 0 || headquarters.power.demand !== 0) {
    throw new Error("Headquarters must have no construction cost or power requirement.");
  }
  return { resources, buildingTypes };
}

function normalizeAuthoredStructures(scene, buildingTypeIds) {
  const buildings = scene.buildings.map((building, index) => {
    if (typeof building.owner !== "string" || building.owner.length === 0) {
      throw new Error(`Authored building requires an explicit owner: ${building.name ?? index}.`);
    }
    if (building.owner === "player" && !buildingTypeIds.has(building.buildingType)) {
      throw new Error(`Authored player building requires a known building type: ${building.name ?? index}.`);
    }
    const offsetX = building.footprint?.offsetX ?? 0;
    const offsetY = building.footprint?.offsetY ?? 0;
    return {
      id: paddedId("authored", index + 1),
      source: "authored",
      owner: building.owner,
      ownerId: ownerIdOf(building.owner),
      itemId: null,
      buildingType: building.buildingType ?? null,
      name: building.name,
      asset: building.asset,
      anchor: { x: building.x + offsetX, y: building.y + offsetY },
      footprint: {
        x: building.x + offsetX,
        y: building.y + offsetY,
        width: building.footprint?.width ?? 1,
        height: building.footprint?.height ?? 1
      }
    };
  });
  const conveyors = scene.conveyors.map(([x, y], index) => ({
    id: paddedId("authored-conveyor", index + 1),
    source: "authored",
    owner: "player",
    ownerId: OWNER_IDS.PLAYER,
    itemId: "conveyor",
    buildingType: "conveyor",
    name: "Authored Conveyor",
    asset: "conveyor",
    anchor: { x, y },
    footprint: { x, y, width: 1, height: 1 }
  }));
  return [...buildings, ...conveyors];
}

function normalizeSceneryCollision(scene) {
  const policy = scene.sceneryCollision;
  if (typeof policy?.trees !== "boolean" || typeof policy?.details !== "boolean") {
    throw new Error("Placement world requires explicit boolean scenery collision policy.");
  }
  return { trees: policy.trees, details: policy.details };
}

function normalizeScenery(scene, collisionPolicy) {
  return [
    ...scene.trees.map(([x, y], index) => ({
      id: paddedId("tree", index + 1),
      kind: "tree",
      x,
      y,
      blocksPlacement: collisionPolicy.trees
    })),
    ...scene.details.map(([x, y], index) => ({
      id: paddedId("detail", index + 1),
      kind: "detail",
      x,
      y,
      blocksPlacement: collisionPolicy.details
    }))
  ];
}

function normalizeDeposits(scene) {
  const deposits = scene.ironDeposits.map((deposit, index) => {
    if (!Object.values(DEPOSIT_AVAILABILITY).includes(deposit.availability)) {
      throw new Error(`Iron deposit requires explicit availability: ${index}.`);
    }
    return {
      id: paddedId("deposit", index + 1),
      x: deposit.x,
      y: deposit.y,
      name: deposit.name,
      availability: deposit.availability,
      usedBy: null
    };
  });
  if (deposits.filter((deposit) => deposit.availability === DEPOSIT_AVAILABILITY.PLAYER_CLAIMABLE).length !== 1) {
    throw new Error("Placement world requires exactly one player-claimable iron deposit.");
  }
  return deposits;
}

export function createPlacementWorldState(
  scene,
  catalogItems,
  economyData,
  productionData,
  logisticsData = null,
  foundryData = null,
  options = {}
) {
  if (!scene?.map || !Array.isArray(scene.islandRows)) {
    throw new Error("Placement world requires authored map data.");
  }
  const catalog = normalizeCatalog(catalogItems);
  const economy = normalizeEconomy(economyData);
  const production = normalizeProductionData(productionData, economy.resources.map((resource) => resource.id));
  const logistics = logisticsData ? normalizeLogisticsData(logisticsData, production) : null;
  const buildingTypeIds = new Set(economy.buildingTypes.map((definition) => definition.id));
  const sceneryCollision = normalizeSceneryCollision(scene);
  const initializedAuthoredStructures = normalizeAuthoredStructures(scene, buildingTypeIds)
    .map((structure) => initializeProductionStructure(structure, production))
    .map((structure) => initializeLogisticsStructure(
      structure,
      logistics,
      structure.direction ?? DEFAULT_CONVEYOR_DIRECTION
    ));
  const ledger = createResourceLedger(economy.resources);
  const powerByOwner = calculatePowerByOwner(initializedAuthoredStructures, economy.buildingTypes);
  const power = playerPowerProjection(powerByOwner);
  const authoredStructures = synchronizeProductionStructures(initializedAuthoredStructures, powerByOwner, production);
  const world = {
    map: {
      columns: scene.map.columns,
      rows: scene.map.rows,
      terrainRows: [...scene.islandRows]
    },
    catalog,
    economy,
    production,
    logistics,
    clock: createSimulationClock(production.clock),
    ...ledger,
    roads: scene.roads.map(([x, y]) => ({ x, y })),
    sceneryCollision,
    scenery: normalizeScenery(scene, sceneryCollision),
    deposits: normalizeDeposits(scene),
    authoredStructures,
    placements: [],
    nextPlacementSequence: 1,
    nextItemSequence: 1,
    nextItemSequenceByOwner: {
      [OWNER_IDS.PLAYER]: 1,
      [OWNER_IDS.FOUNDRY]: 1,
      [OWNER_IDS.MERIDIAN]: 1
    },
    logisticsAudit: null,
    powerByOwner
  };
  let initializedWorld = synchronizeConveyorStates({
    ...world,
    power
  });
  if (foundryData) {
    initializedWorld = createFoundryWorld(initializedWorld, foundryData, {
      timingMode: options.foundryTimingMode ?? foundryData.defaultTimingMode
    });
  }
  if (options.tradeData) initializedWorld = createTradeWorld(initializedWorld, options.tradeData);
  if (options.researchData) initializedWorld = createResearchWorld(initializedWorld, options.researchData);
  if (options.warningsData) initializedWorld = createWarningsWorld(initializedWorld, options.warningsData);
  if (options.finaleData) initializedWorld = createFinaleWorld(initializedWorld, options.finaleData);
  const auditedWorld = logistics ? rebaseLogisticsAudit(initializedWorld) : initializedWorld;
  const researchWorld = advanceResearchWorldTick(
    synchronizeTradeWorld(synchronizeFoundryWorld(auditedWorld)),
    auditedWorld.clock?.tick ?? 0
  );
  const warningsWorld = advanceWarningsWorldTick(researchWorld, auditedWorld.clock?.tick ?? 0);
  return advanceFinaleWorldTick(warningsWorld, auditedWorld.clock?.tick ?? 0);
}

function tilesFor(anchor, footprint) {
  const tiles = [];
  for (let y = 0; y < footprint.height; y += 1) {
    for (let x = 0; x < footprint.width; x += 1) {
      tiles.push({ x: anchor.x + x, y: anchor.y + y });
    }
  }
  return tiles;
}

function containsTile(structure, tile) {
  const footprint = structure.footprint;
  return tile.x >= footprint.x && tile.x < footprint.x + footprint.width &&
    tile.y >= footprint.y && tile.y < footprint.y + footprint.height;
}

function authoredAt(state, tile) {
  return state.authoredStructures.find((structure) => containsTile(structure, tile)) ?? null;
}

function placedAt(state, tile) {
  return state.placements.find((structure) => containsTile(structure, tile)) ?? null;
}

function itemAt(state, itemId) {
  return state.catalog.find((item) => item.id === itemId) ?? null;
}

function tileAt(items, tile) {
  return items.find((item) => item.x === tile.x && item.y === tile.y) ?? null;
}

function result(valid, reason, item, anchor, tiles, details = {}) {
  const affordability = details.affordability ?? null;
  return {
    valid,
    reason,
    item,
    anchor: anchor ? copyPoint(anchor) : null,
    tiles,
    blockedTile: details.blockedTile ? copyPoint(details.blockedTile) : null,
    blocker: details.blocker ?? null,
    deposit: details.deposit ?? null,
    cost: details.cost?.map((entry) => ({ ...entry })) ?? [],
    affordability,
    missingResources: affordability?.requirements
      .filter((entry) => entry.missing > 0)
      .map((entry) => ({ ...entry })) ?? []
  };
}

export function validatePlacement(state, itemId, anchor) {
  const item = itemAt(state, itemId);
  if (!item) return result(false, PLACEMENT_FAILURES.UNKNOWN_ITEM, null, anchor, []);
  if (finaleWorldGameplayStopped(state)) {
    return result(false, PLACEMENT_FAILURES.GAMEPLAY_STOPPED, item, anchor, []);
  }
  const buildingDefinition = state.economy.buildingTypes.find((definition) => definition.id === item.id);
  const cost = buildingDefinition.cost;
  const affordability = evaluateAffordability(state, cost);
  const placementResult = (valid, reason, tiles, details = {}) => result(
    valid,
    reason,
    item,
    anchor,
    tiles,
    { cost, affordability, ...details }
  );
  if (!anchor || !Number.isInteger(anchor.x) || !Number.isInteger(anchor.y)) {
    return placementResult(false, PLACEMENT_FAILURES.INVALID_ANCHOR, []);
  }
  if (item.id === "trade-station" && state.trade) {
    if (state.trade.status !== TRADE_STATUSES.LOADING) {
      return placementResult(false, PLACEMENT_FAILURES.TRADE_LOCKED, []);
    }
    if (state.placements.some((placement) => placement.buildingType === "trade-station")) {
      return placementResult(false, PLACEMENT_FAILURES.TRADE_STATION_EXISTS, []);
    }
  }

  const tiles = tilesFor(anchor, item.footprint);
  for (const tile of tiles) {
    if (tile.x < 0 || tile.y < 0 || tile.x >= state.map.columns || tile.y >= state.map.rows) {
      return placementResult(false, PLACEMENT_FAILURES.OUT_OF_BOUNDS, tiles, { blockedTile: tile });
    }
  }
  for (const tile of tiles) {
    if (state.map.terrainRows[tile.y][tile.x] !== "g") {
      return placementResult(false, PLACEMENT_FAILURES.WATER, tiles, { blockedTile: tile });
    }
  }
  for (const tile of tiles) {
    const territory = foundryTerritoryAtTile(state, tile);
    if (territory) {
      return placementResult(false, PLACEMENT_FAILURES.FACTION_TERRITORY, tiles, {
        blockedTile: tile,
        blocker: territory
      });
    }
  }
  for (const tile of tiles) {
    const road = tileAt(state.roads, tile);
    if (road) return placementResult(false, PLACEMENT_FAILURES.ROAD, tiles, { blockedTile: tile, blocker: road });
  }
  for (const tile of tiles) {
    const scenery = tileAt(state.scenery, tile);
    if (scenery?.blocksPlacement) {
      return placementResult(false, PLACEMENT_FAILURES.SCENERY, tiles, { blockedTile: tile, blocker: scenery });
    }
  }
  for (const tile of tiles) {
    const structure = authoredAt(state, tile);
    if (structure) {
      const reason = ownerIdOf(structure) === OWNER_IDS.PLAYER ?
        PLACEMENT_FAILURES.AUTHORED_STRUCTURE : PLACEMENT_FAILURES.FACTION_STRUCTURE;
      return placementResult(false, reason, tiles, { blockedTile: tile, blocker: structure });
    }
  }
  for (const tile of tiles) {
    const structure = placedAt(state, tile);
    if (structure) {
      return placementResult(false, PLACEMENT_FAILURES.PLACED_STRUCTURE, tiles, {
        blockedTile: tile,
        blocker: structure
      });
    }
  }

  const coveredDeposits = state.deposits.filter((deposit) =>
    tiles.some((tile) => tile.x === deposit.x && tile.y === deposit.y)
  );
  const claimableDeposits = coveredDeposits.filter((deposit) =>
    deposit.availability === DEPOSIT_AVAILABILITY.PLAYER_CLAIMABLE
  );

  let matchedDeposit = null;
  if (item.id === "extractor") {
    matchedDeposit = claimableDeposits.find((candidate) => candidate.usedBy === null) ?? null;
    if (!matchedDeposit) {
      const reason = claimableDeposits.length > 0 ? PLACEMENT_FAILURES.DEPOSIT_USED :
        coveredDeposits.length > 0 ? PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE :
          PLACEMENT_FAILURES.DEPOSIT_REQUIRED;
      return placementResult(false, reason, tiles, { deposit: coveredDeposits[0] ?? null });
    }
  }

  if (item.id !== "extractor" && coveredDeposits.length > 0) {
    const deposit = claimableDeposits[0] ?? coveredDeposits[0];
    const reason = claimableDeposits.length > 0 ?
      PLACEMENT_FAILURES.DEPOSIT_RESERVED : PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE;
    return placementResult(false, reason, tiles, { blockedTile: deposit, blocker: deposit, deposit });
  }

  if (SINGLE_LINE_BUILDING_IDS.includes(item.id) &&
      state.placements.some((placement) => placement.buildingType === item.id)) {
    return placementResult(false, PLACEMENT_FAILURES.SINGLE_LINE_BUILDING_EXISTS, tiles);
  }

  if (!affordability.affordable) {
    return placementResult(false, PLACEMENT_FAILURES.INSUFFICIENT_RESOURCES, tiles, { deposit: matchedDeposit });
  }

  return placementResult(true, null, tiles, { deposit: matchedDeposit });
}

export function confirmPlacement(state, itemId, anchor, options = {}) {
  const validation = validatePlacement(state, itemId, anchor);
  if (!validation.valid) {
    return { ok: false, state, placement: null, transaction: null, validation };
  }

  const id = paddedId("placement", state.nextPlacementSequence);
  const initializedPlacement = initializeProductionStructure({
    id,
    source: "session",
    owner: "player",
    ownerId: OWNER_IDS.PLAYER,
    itemId: validation.item.id,
    buildingType: validation.item.id,
    name: validation.item.name,
    anchor: copyPoint(validation.anchor),
    footprint: {
      x: validation.anchor.x,
      y: validation.anchor.y,
      width: validation.item.footprint.width,
      height: validation.item.footprint.height
    },
    occupiedTiles: validation.tiles.map(copyPoint),
    requiredDeposit: validation.deposit ? {
      id: validation.deposit.id,
      x: validation.deposit.x,
      y: validation.deposit.y
    } : null,
    state: "static"
  }, state.production);
  const placement = initializeLogisticsStructure(
    initializedPlacement,
    state.logistics,
    validation.item.id === "conveyor" ? options.direction ?? DEFAULT_CONVEYOR_DIRECTION : DEFAULT_CONVEYOR_DIRECTION
  );
  const deposits = validation.deposit ? state.deposits.map((deposit) =>
    deposit.id === validation.deposit.id ? { ...deposit, usedBy: id } : deposit
  ) : state.deposits;
  const deduction = deductResources(state, validation.cost, {
    type: "construction",
    referenceId: id,
    buildingType: validation.item.id
  });
  if (!deduction.ok) {
    return { ok: false, state, placement: null, transaction: null, validation };
  }
  const nextState = {
    ...state,
    ...deduction.ledger,
    deposits,
    placements: [...state.placements, placement],
    nextPlacementSequence: state.nextPlacementSequence + 1
  };
  const powerByOwner = calculatePowerByOwner(
    [...nextState.authoredStructures, ...nextState.placements],
    nextState.economy.buildingTypes
  );
  const power = playerPowerProjection(powerByOwner);
  const authoredStructures = synchronizeProductionStructures(
    nextState.authoredStructures,
    powerByOwner,
    nextState.production
  );
  const placements = synchronizeProductionStructures(nextState.placements, powerByOwner, nextState.production);
  const poweredState = synchronizeTradeWorld(synchronizeFoundryWorld(synchronizeConveyorStates({
    ...nextState,
    authoredStructures,
    placements,
    power,
    powerByOwner
  })));
  return {
    ok: true,
    state: poweredState,
    placement: poweredState.placements.find((entry) => entry.id === id),
    transaction: deduction.transaction,
    validation
  };
}

export function resetSessionPlacements(state) {
  const resetLedger = resetResourceLedger(state);
  const initializedAuthoredStructures = state.authoredStructures
    .filter((structure) => structure.source !== "faction-expansion")
    .map((structure) => initializeProductionStructure(structure, state.production))
    .map((structure) => initializeLogisticsStructure(
      structure,
      state.logistics,
      structure.direction ?? DEFAULT_CONVEYOR_DIRECTION
    ));
  const powerByOwner = calculatePowerByOwner(initializedAuthoredStructures, state.economy.buildingTypes);
  const power = playerPowerProjection(powerByOwner);
  const authoredStructures = synchronizeProductionStructures(
    initializedAuthoredStructures,
    powerByOwner,
    state.production
  );
  const resetState = {
    ...state,
    ...resetLedger,
    clock: resetSimulationClock(state.clock),
    deposits: state.deposits.map((deposit) => ({ ...deposit, usedBy: null })),
    authoredStructures,
    placements: [],
    nextPlacementSequence: 1,
    nextItemSequence: 1,
    nextItemSequenceByOwner: {
      [OWNER_IDS.PLAYER]: 1,
      [OWNER_IDS.FOUNDRY]: 1,
      [OWNER_IDS.MERIDIAN]: 1
    },
    logisticsAudit: null,
    powerByOwner
  };
  let synchronized = synchronizeConveyorStates({
    ...resetState,
    power
  });
  if (state.foundry) synchronized = resetFoundryWorld(synchronized);
  if (state.trade) synchronized = resetTradeWorld(synchronized);
  if (state.research) synchronized = resetResearchWorld(synchronized);
  if (state.warnings) synchronized = resetWarningsWorld(synchronized);
  if (state.finale) synchronized = resetFinaleWorld(synchronized);
  const auditedState = state.logistics ? rebaseLogisticsAudit(synchronized) : synchronized;
  const researchWorld = advanceResearchWorldTick(
    synchronizeTradeWorld(synchronizeFoundryWorld(auditedState)),
    auditedState.clock?.tick ?? 0
  );
  const warningsWorld = advanceWarningsWorldTick(researchWorld, auditedState.clock?.tick ?? 0);
  return advanceFinaleWorldTick(warningsWorld, auditedState.clock?.tick ?? 0);
}

function advanceOneSimulationTick(state, currentTick) {
  let nextState = advanceFinaleWorldTick(state, currentTick);
  if (finaleWorldGameplayStopped(nextState)) return nextState;
  nextState = advanceFoundryWorldTick(nextState, currentTick);
  const powerSource = nextState.powerByOwner ?? nextState.power;
  const authoredResult = advanceProductionTick(
    nextState.authoredStructures,
    powerSource,
    nextState.production
  );
  const placementResult = advanceProductionTick(
    nextState.placements,
    powerSource,
    nextState.production
  );
  nextState = {
    ...nextState,
    authoredStructures: authoredResult.structures,
    placements: placementResult.structures
  };
  nextState = recordProductionEvents(nextState, [...authoredResult.events, ...placementResult.events]);
  nextState = advanceLogisticsTick(nextState).state;
  nextState = advanceTradeWorldTick(nextState, currentTick);
  nextState = advanceResearchWorldTick(nextState, currentTick);
  nextState = advanceWarningsWorldTick(nextState, currentTick);
  nextState = synchronizeTradeWorld(synchronizeFoundryWorld(nextState));
  return advanceFinaleWorldTick(nextState, currentTick);
}

export function advanceSimulationTicks(state, tickCount) {
  if (!Number.isInteger(tickCount) || tickCount < 0) {
    throw new Error("Simulation tick count must be a non-negative integer.");
  }
  let nextState = state;
  for (let index = 0; index < tickCount; index += 1) {
    if (finaleWorldTerminal(nextState)) break;
    const currentTick = nextState.clock.tick + 1;
    nextState = advanceOneSimulationTick({
      ...nextState,
      clock: { ...nextState.clock, tick: currentTick }
    }, currentTick);
  }
  return nextState;
}

export function advanceSimulationFrame(state, realDeltaMs) {
  if (finaleWorldTerminal(state)) {
    return { state, ticks: 0, clampedDeltaMicroseconds: 0 };
  }
  const clockResult = advanceClockFrame(state.clock, realDeltaMs);
  let nextState = { ...state, clock: clockResult.clock };
  const firstTick = state.clock.tick + 1;
  let processedTicks = 0;
  for (let index = 0; index < clockResult.ticks; index += 1) {
    if (finaleWorldTerminal(nextState)) break;
    nextState = advanceOneSimulationTick(nextState, firstTick + index);
    processedTicks += 1;
  }
  if (clockResult.ticks === 0) {
    nextState = advanceFinaleWorldTick(nextState, nextState.clock.tick);
    if (!finaleWorldGameplayStopped(nextState)) {
      const powerSource = nextState.powerByOwner ?? nextState.power;
      nextState = synchronizeConveyorStates({
        ...nextState,
        authoredStructures: synchronizeProductionStructures(
          nextState.authoredStructures,
          powerSource,
          nextState.production
        ),
        placements: synchronizeProductionStructures(
          nextState.placements,
          powerSource,
          nextState.production
        )
      });
      nextState = synchronizeFoundryWorld(nextState);
      nextState = synchronizeTradeWorld(nextState);
      nextState = advanceResearchWorldTick(nextState, nextState.clock.tick);
    }
  }
  return {
    state: nextState,
    ticks: processedTicks,
    clampedDeltaMicroseconds: clockResult.clampedDeltaMicroseconds
  };
}

export function setSimulationSpeed(state, speed) {
  if (finaleWorldGameplayStopped(state)) return state;
  return { ...state, clock: setClockSpeed(state.clock, speed) };
}

export function setSimulationPaused(state, paused) {
  if (finaleWorldGameplayStopped(state)) return state;
  return { ...state, clock: setClockPaused(state.clock, paused) };
}

export function toggleSimulationPause(state) {
  if (finaleWorldGameplayStopped(state)) return state;
  return { ...state, clock: toggleClockPause(state.clock) };
}

export function findStructureAtTile(state, tile) {
  if (!tile || !Number.isInteger(tile.x) || !Number.isInteger(tile.y)) return null;
  return placedAt(state, tile) ?? authoredAt(state, tile);
}
