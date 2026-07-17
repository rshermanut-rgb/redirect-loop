import {
  advanceSimulationTicks,
  resetSessionPlacements,
  setSimulationPaused
} from "./building-placement.js";
import { insertInventory, inventoryQuantity } from "./inventory.js";
import { rebaseLogisticsAudit } from "./logistics.js";
import { OWNER_IDS, ownerIdOf } from "./owners.js";
import {
  advanceFoundryWorldTick,
  synchronizeFoundryWorld
} from "./foundry-world.js";

function scenarioById(catalog, scenarioId) {
  const scenarios = catalog?.scenarios ?? catalog?.cases ?? [];
  const requestedId = scenarioId ?? catalog?.defaultScenarioId ?? catalog?.defaultCaseId;
  const scenario = scenarios.find((entry) => entry.id === requestedId) ?? null;
  if (!scenario) throw new Error(`Unknown Foundry review scenario: ${requestedId}.`);
  return scenario;
}

function isFoundryStructure(structure) {
  try {
    return ownerIdOf(structure) === OWNER_IDS.FOUNDRY;
  } catch {
    return false;
  }
}

function replaceAuthoredStructure(world, structureId, updater) {
  return {
    ...world,
    authoredStructures: world.authoredStructures.map((structure) =>
      structure.id === structureId ? updater(structure) : structure
    )
  };
}

function seedStorageMinimum(world, minimumQuantity) {
  if (!Number.isInteger(minimumQuantity) || minimumQuantity <= 0) return world;
  const storage = world.authoredStructures.find((structure) =>
    isFoundryStructure(structure) && structure.siteId === "foundry-storage"
  );
  const inventory = storage?.machineState?.inventories?.contents;
  if (!inventory) return world;
  const current = inventoryQuantity(inventory, "metal-plates");
  if (current >= minimumQuantity) return world;
  const inserted = insertInventory(inventory, "metal-plates", minimumQuantity - current);
  if (!inserted.ok) throw new Error("Foundry review Storage seed exceeded its real inventory capacity.");
  return replaceAuthoredStructure(world, storage.id, (structure) => ({
    ...structure,
    machineState: {
      ...structure.machineState,
      inventories: { ...structure.machineState.inventories, contents: inserted.inventory }
    }
  }));
}

function seedMovingItem(world, seed, scenarioId) {
  if (!seed?.siteId || !seed.resourceId) return world;
  const conveyor = world.authoredStructures.find((structure) =>
    isFoundryStructure(structure) && structure.siteId === seed.siteId && structure.buildingType === "conveyor"
  );
  if (!conveyor || conveyor.machineState?.item) return world;
  const item = {
    id: `foundry-review-item-${scenarioId}`,
    ownerId: OWNER_IDS.FOUNDRY,
    resourceId: seed.resourceId,
    currentConveyorId: conveyor.id,
    sourceLocation: { type: "REVIEW_SEED", sourceId: conveyor.id },
    previousTile: { x: conveyor.anchor.x - 1, y: conveyor.anchor.y },
    movementProgressTicks: seed.movementProgressTicks ?? 0
  };
  return replaceAuthoredStructure(world, conveyor.id, (structure) => ({
    ...structure,
    machineState: {
      ...structure.machineState,
      item,
      movementProgressTicks: item.movementProgressTicks
    }
  }));
}

function applyScenarioSeeds(world, scenario) {
  let seeded = seedStorageMinimum(world, scenario.storageQuantity ?? 0);
  seeded = seedMovingItem(seeded, scenario.simulationSeed, scenario.id);
  if (scenario.id === "phase-4-trade-ready" && !seeded.foundry.tradeReady) {
    seeded = advanceFoundryWorldTick(seeded, seeded.clock.tick);
  }
  seeded = synchronizeFoundryWorld(seeded);
  const audited = seeded.logistics ? rebaseLogisticsAudit(seeded) : seeded;
  return synchronizeFoundryWorld(audited);
}

export function createFoundryReviewWorld(baseWorld, catalog, scenarioId = null) {
  const scenario = scenarioById(catalog, scenarioId);
  const timingMode = scenario.timingMode ?? "ordinary";
  let world = resetSessionPlacements({
    ...baseWorld,
    foundry: { ...baseWorld.foundry, timingMode }
  });
  world = advanceSimulationTicks(world, scenario.targetTick);
  world = applyScenarioSeeds(world, scenario);
  world = setSimulationPaused(world, scenario.paused === true);
  return {
    ...world,
    foundry: {
      ...world.foundry,
      review: { active: true, scenarioId: scenario.id }
    }
  };
}

export function resetFoundryReviewWorld(world, catalog) {
  const scenarioId = world.foundry?.review?.scenarioId ?? catalog.defaultScenarioId;
  return createFoundryReviewWorld(resetSessionPlacements(world), catalog, scenarioId);
}
