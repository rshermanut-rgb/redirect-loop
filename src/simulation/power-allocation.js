import { OWNER_IDS, OWNER_ID_ORDER, normalizeOwnerId, ownerIdOf } from "./owners.js";

export const POWER_STATES = Object.freeze({
  POWERED: "POWERED",
  UNPOWERED: "UNPOWERED",
  NOT_REQUIRED: "NOT REQUIRED"
});

function stableIdOrder(first, second) {
  if (first.id < second.id) return -1;
  if (first.id > second.id) return 1;
  return 0;
}

function validPowerValue(value) {
  return Number.isInteger(value) && value >= 0;
}

function powerDefinitionFor(structure, definitionById, ownerId) {
  const definition = definitionById.get(structure.buildingType) ?? null;
  const explicitPower = structure.power ?? null;
  const supply = explicitPower?.supply ?? structure.powerSupply ?? definition?.power?.supply;
  const demand = explicitPower?.demand ?? structure.powerDemand ?? definition?.power?.demand;
  if (validPowerValue(supply) && validPowerValue(demand)) {
    return { supply, demand };
  }
  if (ownerId === OWNER_IDS.PLAYER) {
    throw new Error(`Player structure has no power definition: ${structure.buildingType ?? structure.id}.`);
  }
  // Authored faction landmarks and the export annex are legitimate zero-power
  // structures even though they are not part of the player construction catalog.
  if (supply === undefined && demand === undefined) return { supply: 0, demand: 0 };
  throw new Error(`Structure has invalid power values: ${structure.id}.`);
}

function calculateOwnerPool(structures, definitionById, owner) {
  const ownerId = normalizeOwnerId(owner);
  const participants = structures
    .filter((structure) => ownerIdOf(structure) === ownerId)
    .map((structure) => ({
      structure,
      power: powerDefinitionFor(structure, definitionById, ownerId)
    }))
    .sort((first, second) => stableIdOrder(first.structure, second.structure));

  const totalSupply = participants.reduce((total, entry) => total + entry.power.supply, 0);
  const totalDemand = participants.reduce((total, entry) => total + entry.power.demand, 0);
  let remainingSupply = totalSupply;
  const assignments = participants.map(({ structure, power }) => {
    const allocatedDemand = power.demand > 0 && power.demand <= remainingSupply ? power.demand : 0;
    if (allocatedDemand > 0) remainingSupply -= allocatedDemand;
    return {
      ownerId,
      structureId: structure.id,
      buildingType: structure.buildingType,
      supply: power.supply,
      demand: power.demand,
      allocatedDemand,
      status: power.demand === 0 ? POWER_STATES.NOT_REQUIRED :
        allocatedDemand === power.demand ? POWER_STATES.POWERED : POWER_STATES.UNPOWERED
    };
  });

  return {
    ownerId,
    totalSupply,
    totalDemand,
    allocatedDemand: totalSupply - remainingSupply,
    remainingSupply,
    assignments
  };
}

export function calculatePowerByOwner(structures, buildingTypes) {
  const definitionById = new Map(buildingTypes.map((definition) => [definition.id, definition]));
  return Object.fromEntries(OWNER_ID_ORDER.map((ownerId) => [
    ownerId,
    calculateOwnerPool(structures, definitionById, ownerId)
  ]));
}

export function playerPowerProjection(powerByOwner) {
  const playerPool = powerPoolForOwner(powerByOwner, OWNER_IDS.PLAYER);
  if (!playerPool) throw new Error("Player power projection requires a PLAYER power pool.");
  return {
    totalSupply: playerPool.totalSupply,
    totalDemand: playerPool.totalDemand,
    allocatedDemand: playerPool.allocatedDemand,
    remainingSupply: playerPool.remainingSupply,
    assignments: playerPool.assignments.map(({ ownerId: _ownerId, ...assignment }) => assignment)
  };
}

export function calculatePowerState(structures, buildingTypes) {
  return playerPowerProjection(calculatePowerByOwner(structures, buildingTypes));
}

export function powerPoolForOwner(powerSource, owner) {
  if (!powerSource) return null;
  const ownerId = ownerIdOf(owner);
  if (powerSource.assignments) {
    const poolOwner = powerSource.ownerId ? normalizeOwnerId(powerSource.ownerId) : OWNER_IDS.PLAYER;
    return poolOwner === ownerId ? powerSource : null;
  }
  return powerSource[ownerId] ?? powerSource.powerByOwner?.[ownerId] ?? powerSource.byOwner?.[ownerId] ?? null;
}
