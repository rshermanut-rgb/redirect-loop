import {
  FOUNDRY_SITE_STATES,
  advanceFoundryTick,
  createFoundryState
} from "./foundry.js";
import { createInventory, inventoryQuantity } from "./inventory.js";
import {
  DEFAULT_CONVEYOR_DIRECTION,
  auditLogisticsConservation,
  initializeLogisticsStructure
} from "./logistics.js";
import { OWNER_IDS, ownerIdOf } from "./owners.js";
import {
  calculatePowerByOwner,
  playerPowerProjection
} from "./power-allocation.js";
import { initializeProductionStructure } from "./production.js";

const FOUNDRY_SOURCE = "faction-expansion";

function copyPoint(point) {
  return { x: point.x, y: point.y };
}

function footprintTiles(anchor, footprint) {
  const tiles = [];
  for (let y = 0; y < footprint.height; y += 1) {
    for (let x = 0; x < footprint.width; x += 1) {
      tiles.push({ x: anchor.x + x, y: anchor.y + y });
    }
  }
  return tiles;
}

function tilesFromRows(rows = []) {
  const tiles = [];
  for (const row of rows) {
    for (const [minimum, maximum] of row.ranges) {
      for (let x = minimum; x <= maximum; x += 1) tiles.push({ x, y: row.y });
    }
  }
  return tiles;
}

function uniqueTiles(tiles) {
  const byCoordinate = new Map();
  for (const tile of tiles) byCoordinate.set(`${tile.x},${tile.y}`, copyPoint(tile));
  return [...byCoordinate.values()].sort((first, second) => first.y - second.y || first.x - second.x);
}

function structureContainsTile(structure, tile) {
  const footprint = structure.footprint;
  return Boolean(footprint) && tile.x >= footprint.x && tile.x < footprint.x + footprint.width &&
    tile.y >= footprint.y && tile.y < footprint.y + footprint.height;
}

function foundryOwned(structure) {
  try {
    return ownerIdOf(structure) === OWNER_IDS.FOUNDRY;
  } catch {
    return false;
  }
}

function initialStockpileInventory(config) {
  const quantities = config.baseEconomy.initialStockpile.quantities;
  return createInventory({
    ownerId: OWNER_IDS.FOUNDRY,
    capacity: config.baseEconomy.initialStockpile.capacity,
    allowedResourceIds: ["iron-ore", "metal-plates"],
    entries: [
      { resourceId: "iron-ore", quantity: quantities["iron-ore"] ?? 0 },
      { resourceId: "metal-plates", quantity: quantities["metal-plates"] ?? 0 }
    ]
  });
}

function initializeBaseStructure(structure, binding, world, config) {
  const poweredStructure = {
    ...structure,
    ownerId: OWNER_IDS.FOUNDRY,
    buildingType: binding.buildingType,
    role: binding.role,
    power: {
      supply: binding.role === "POWER" ? config.baseEconomy.power.supply : 0,
      demand: 0
    }
  };
  let initialized = initializeProductionStructure(poweredStructure, world.production);
  initialized = initializeLogisticsStructure(
    initialized,
    world.logistics,
    initialized.direction ?? DEFAULT_CONVEYOR_DIRECTION
  );
  if (binding.role !== "CORE") return initialized;
  return {
    ...initialized,
    machineState: {
      ...initialized.machineState,
      inventories: {
        ...(initialized.machineState?.inventories ?? {}),
        stockpile: initialStockpileInventory(config)
      }
    }
  };
}

function initializeFoundryBase(world, config) {
  const bindingByName = new Map(config.baseEconomy.structureBindings.map((binding) => [binding.name, binding]));
  return world.authoredStructures.map((structure) => {
    const binding = bindingByName.get(structure.name);
    return binding ? initializeBaseStructure(structure, binding, world, config) : structure;
  });
}

function dynamicStructureName(site) {
  return {
    extractor: "Foundry Iron Extractor",
    smelter: "Foundry Plate Processor",
    storage: "Foundry Export Storage",
    conveyor: "Foundry Conveyor",
    annex: "Foundry Export Yard Annex"
  }[site.buildingType] ?? "Foundry Structure";
}

function initializeExpansionStructure(descriptor, site, world) {
  const footprint = {
    x: descriptor.anchor.x,
    y: descriptor.anchor.y,
    width: descriptor.footprint.width,
    height: descriptor.footprint.height
  };
  let structure = {
    ...descriptor,
    source: FOUNDRY_SOURCE,
    owner: "foundry",
    ownerId: OWNER_IDS.FOUNDRY,
    itemId: descriptor.buildingType === "conveyor" ? "conveyor" : null,
    name: dynamicStructureName(site),
    role: descriptor.buildingType === "annex" ? "EXPORT_YARD_ANNEX" : null,
    anchor: copyPoint(descriptor.anchor),
    footprint,
    occupiedTiles: footprintTiles(descriptor.anchor, descriptor.footprint),
    power: { supply: 0, demand: site.powerDemand }
  };
  structure = initializeProductionStructure(structure, world.production);
  return initializeLogisticsStructure(
    structure,
    world.logistics,
    structure.direction ?? DEFAULT_CONVEYOR_DIRECTION
  );
}

function allStructures(world) {
  return [...world.authoredStructures, ...world.placements];
}

function withPowerPools(world) {
  const powerByOwner = calculatePowerByOwner(allStructures(world), world.economy.buildingTypes);
  return {
    ...world,
    powerByOwner,
    power: playerPowerProjection(powerByOwner),
    foundry: world.foundry ? { ...world.foundry, power: powerByOwner.FOUNDRY } : world.foundry
  };
}

function siteIsClear(world, site) {
  const tiles = footprintTiles(site.anchor, site.footprint);
  const blockers = allStructures(world).filter((structure) =>
    structure.siteId !== site.id && tiles.some((tile) => structureContainsTile(structure, tile))
  );
  return blockers.length === 0;
}

function storagePlateQuantity(world) {
  const storage = allStructures(world).find((structure) =>
    foundryOwned(structure) && structure.siteId === "foundry-storage"
  );
  return inventoryQuantity(storage?.machineState?.inventories?.contents ?? { entries: [] }, "metal-plates");
}

function foundryResourceTotals(world) {
  const totals = { "iron-ore": 0, "metal-plates": 0 };
  for (const structure of allStructures(world)) {
    if (!foundryOwned(structure)) continue;
    for (const inventory of Object.values(structure.machineState?.inventories ?? {})) {
      for (const resourceId of Object.keys(totals)) totals[resourceId] += inventoryQuantity(inventory, resourceId);
    }
    const item = structure.machineState?.item;
    if (item && Object.hasOwn(totals, item.resourceId)) totals[item.resourceId] += 1;
  }
  return totals;
}

function foundryItems(world) {
  return allStructures(world).flatMap((structure) => {
    if (!foundryOwned(structure) || !structure.machineState?.item) return [];
    return [{ ...structure.machineState.item, ownerId: OWNER_IDS.FOUNDRY }];
  });
}

function phaseObjective(foundry) {
  return foundry.config.phaseDefinitions.find((definition) => definition.phase === foundry.phase)?.nextObjective ?? "";
}

function claimedTerritory(foundry) {
  const baseTiles = tilesFromRows(foundry.config.territory.rows);
  const annexTiles = tilesFromRows(foundry.config.territory.annexRows ?? []);
  const annex = foundry.sites.find((site) => site.id === "foundry-export-annex");
  const annexClaimed = annex?.status === FOUNDRY_SITE_STATES.ACTIVE;
  return {
    ...foundry.territory,
    claimedTiles: uniqueTiles([...baseTiles, ...(annexClaimed ? annexTiles : [])]),
    reservedTiles: uniqueTiles([...baseTiles, ...annexTiles]),
    annexTiles,
    annexClaimed
  };
}

export function synchronizeFoundryWorld(world) {
  if (!world.foundry) return world;
  const powered = withPowerPools(world);
  const runtimeStructures = powered.authoredStructures.filter((structure) =>
    structure.source === FOUNDRY_SOURCE
  );
  const resourceTotals = foundryResourceTotals(powered);
  const storedPlates = storagePlateQuantity(powered);
  const conservation = powered.logisticsAuditByOwner ?
    auditLogisticsConservation(powered, OWNER_IDS.FOUNDRY) : null;
  return {
    ...powered,
    foundry: {
      ...powered.foundry,
      structures: runtimeStructures,
      territory: claimedTerritory(powered.foundry),
      items: foundryItems(powered),
      conservation,
      resourceTotals,
      nextObjective: phaseObjective(powered.foundry),
      summary: { storedPlates, resourceTotals }
    }
  };
}

export function createFoundryWorld(world, data, options = {}) {
  const foundry = createFoundryState(data, options);
  const authoredStructures = initializeFoundryBase(world, foundry.config);
  return synchronizeFoundryWorld({ ...world, authoredStructures, foundry });
}

export function advanceFoundryWorldTick(world, tick) {
  if (!world.foundry) return world;
  const siteAvailability = Object.fromEntries(world.foundry.sites.map((site) => [site.id, siteIsClear(world, site)]));
  const foundry = advanceFoundryTick(world.foundry, {
    tick,
    storageQuantity: storagePlateQuantity(world),
    siteAvailability
  });
  const existingSiteIds = new Set(world.authoredStructures.map((structure) => structure.siteId).filter(Boolean));
  const newStructures = foundry.structures
    .filter((descriptor) => !existingSiteIds.has(descriptor.siteId))
    .map((descriptor) => {
      const site = foundry.sites.find((candidate) => candidate.id === descriptor.siteId);
      return initializeExpansionStructure(descriptor, site, world);
    });
  return synchronizeFoundryWorld({
    ...world,
    foundry,
    authoredStructures: [...world.authoredStructures, ...newStructures]
  });
}

export function resetFoundryWorld(world) {
  if (!world.foundry) return world;
  const baseWorld = {
    ...world,
    authoredStructures: world.authoredStructures.filter((structure) => structure.source !== FOUNDRY_SOURCE)
  };
  return createFoundryWorld(baseWorld, world.foundry.config, { timingMode: world.foundry.timingMode });
}

export function foundryTerritoryAtTile(world, tile) {
  if (!world.foundry || !tile) return null;
  const reserved = world.foundry.territory.reservedTiles ?? [];
  return reserved.some((candidate) => candidate.x === tile.x && candidate.y === tile.y) ? {
    ownerId: OWNER_IDS.FOUNDRY,
    territoryId: world.foundry.territory.id,
    message: world.foundry.territory.placementMessage
  } : null;
}

export function foundryExpansionSource() {
  return FOUNDRY_SOURCE;
}
