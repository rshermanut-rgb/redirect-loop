import {
  advanceSimulationTicks,
  confirmPlacement,
  resetSessionPlacements,
  setSimulationPaused
} from "./building-placement.js";
import { insertInventory } from "./inventory.js";
import { rebaseLogisticsAudit } from "./logistics.js";
import { OWNER_IDS } from "./owners.js";
import { synchronizeProductionStructures } from "./production.js";
import { acceptTradeWorldContract, synchronizeTradeWorld } from "./trade-world.js";

const FIXTURE = Object.freeze({
  storage: { x: 15, y: 12 },
  conveyors: [{ x: 17, y: 13 }, { x: 18, y: 13 }, { x: 19, y: 13 }],
  station: { x: 20, y: 12 }
});

function scenarioById(catalog, scenarioId) {
  const requestedId = scenarioId ?? catalog?.defaultScenarioId;
  const scenario = catalog?.scenarios?.find((entry) => entry.id === requestedId) ?? null;
  if (!scenario) throw new Error(`Unknown Trade review scenario: ${requestedId}.`);
  return scenario;
}

function place(world, itemId, anchor, options = {}) {
  const result = confirmPlacement(world, itemId, anchor, options);
  if (!result.ok) {
    throw new Error(`Trade review could not place ${itemId}: ${result.validation.reason}.`);
  }
  return result.state;
}

function placeTradeFixture(world) {
  let placed = place(world, "storage", FIXTURE.storage);
  for (const anchor of FIXTURE.conveyors) {
    placed = place(placed, "conveyor", anchor, { direction: "EAST" });
  }
  return place(placed, "trade-station", FIXTURE.station);
}

function updatePlacement(world, buildingType, updater, placementId = null) {
  const target = placementId ?
    world.placements.find((entry) => entry.id === placementId && entry.buildingType === buildingType) :
    world.placements.find((entry) => entry.buildingType === buildingType);
  if (!target) throw new Error(`Trade review fixture is missing ${buildingType}.`);
  const placements = world.placements.map((entry) => entry.id === target.id ? updater(entry) : entry);
  return {
    ...world,
    placements: synchronizeProductionStructures(
      placements,
      world.powerByOwner ?? world.power,
      world.production
    )
  };
}

function seedInventory(world, buildingType, inventoryId, resourceId, quantity) {
  if (!Number.isInteger(quantity) || quantity <= 0) return world;
  return updatePlacement(world, buildingType, (structure) => {
    const source = structure.machineState.inventories[inventoryId];
    const inserted = insertInventory(source, resourceId, quantity);
    if (!inserted.ok) throw new Error(`Trade review ${buildingType} inventory seed exceeded capacity.`);
    return {
      ...structure,
      machineState: {
        ...structure.machineState,
        inventories: {
          ...structure.machineState.inventories,
          [inventoryId]: inserted.inventory
        }
      }
    };
  });
}

function seedConveyorItem(world, seed, scenarioId) {
  if (!seed) return world;
  const conveyor = world.placements
    .filter((entry) => entry.buildingType === "conveyor")
    .at(-1);
  if (!conveyor) throw new Error("Trade review Conveyor seed requires the physical fixture.");
  const item = {
    id: `trade-review-item-${scenarioId}`,
    ownerId: OWNER_IDS.PLAYER,
    resourceId: seed.resourceId,
    currentConveyorId: conveyor.id,
    sourceLocation: { type: "REVIEW_SEED", sourceId: conveyor.id },
    previousTile: { x: conveyor.anchor.x - 1, y: conveyor.anchor.y },
    movementProgressTicks: seed.progressTicks
  };
  return updatePlacement(world, "conveyor", (structure) => ({
    ...structure,
    machineState: {
      ...structure.machineState,
      item,
      movementProgressTicks: seed.progressTicks
    }
  }), conveyor.id);
}

function seedTradeFixture(world, scenario) {
  let seeded = placeTradeFixture(world);
  seeded = seedInventory(seeded, "storage", "contents", "metal-plates", scenario.storagePlates);
  const dispatchCargo = scenario.packetProgressTicks > 0 ? 4 : scenario.stationCargo;
  seeded = seedInventory(seeded, "trade-station", "cargo", "metal-plates", dispatchCargo);
  seeded = seedConveyorItem(seeded, scenario.conveyorItem, scenario.id);
  return synchronizeTradeWorld(rebaseLogisticsAudit(seeded));
}

export function createTradeReviewWorld(baseWorld, catalog, scenarioId = null) {
  const scenario = scenarioById(catalog, scenarioId);
  let world = resetSessionPlacements({
    ...baseWorld,
    foundry: baseWorld.foundry ? { ...baseWorld.foundry, timingMode: "accelerated" } : baseWorld.foundry
  });

  if (scenario.foundryReady) {
    world = advanceSimulationTicks(world, 240);
    if (world.trade?.status !== "OFFER_AVAILABLE") {
      throw new Error("Trade review expected the real Foundry Trade Ready signal by accelerated tick 240.");
    }
  }

  if (scenario.accepted) {
    const accepted = acceptTradeWorldContract(world);
    if (!accepted.ok) throw new Error(`Trade review could not accept the contract: ${accepted.reason}.`);
    world = seedTradeFixture(accepted.world, scenario);
  }

  if (scenario.packetProgressTicks > 0) {
    world = advanceSimulationTicks(world, 1 + scenario.packetProgressTicks);
  }

  if (scenario.reset) world = resetSessionPlacements(world);
  world = setSimulationPaused(world, scenario.paused === true);
  return synchronizeTradeWorld({
    ...world,
    trade: world.trade ? {
      ...world.trade,
      review: { active: true, scenarioId: scenario.id }
    } : world.trade
  });
}

export function resetTradeReviewWorld(world, catalog) {
  const scenarioId = world.trade?.review?.scenarioId ?? catalog.defaultScenarioId;
  return createTradeReviewWorld(resetSessionPlacements(world), catalog, scenarioId);
}
