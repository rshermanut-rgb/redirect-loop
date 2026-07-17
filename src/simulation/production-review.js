import { confirmPlacement, resetSessionPlacements } from "./building-placement.js";
import { insertInventory } from "./inventory.js";
import { rebaseLogisticsAudit } from "./logistics.js";
import { machineDefinition, synchronizeProductionStructures } from "./production.js";

function scenarioFor(reviewData, scenarioId) {
  const requestedId = scenarioId ?? reviewData.defaultScenarioId;
  const scenario = reviewData.scenarios.find((entry) => entry.id === requestedId);
  if (!scenario) throw new Error(`Unknown production review scenario: ${requestedId}.`);
  return scenario;
}

function seedInventory(inventory, quantities, label) {
  let seeded = inventory;
  for (const [resourceId, quantity] of Object.entries(quantities)) {
    if (quantity === 0) continue;
    const inserted = insertInventory(seeded, resourceId, quantity);
    if (!inserted.ok) throw new Error(`Invalid production review inventory seed: ${label}.`);
    seeded = inserted.inventory;
  }
  return seeded;
}

function seedPlacement(placement, seed, production) {
  if (!seed) return placement;
  const definition = machineDefinition(production, placement.buildingType);
  const progressTicks = seed.progressTicks ?? placement.machineState.progressTicks;
  const cycleActive = seed.cycleActive ?? placement.machineState.cycleActive;
  if (!Number.isInteger(progressTicks) || progressTicks < 0 ||
      (definition.cycleTicks !== undefined && progressTicks > definition.cycleTicks) ||
      typeof cycleActive !== "boolean") {
    throw new Error(`Invalid production review progress seed: ${placement.id}.`);
  }
  const inventories = { ...placement.machineState.inventories };
  for (const [inventoryId, quantities] of Object.entries(seed.inventories ?? {})) {
    if (!inventories[inventoryId]) throw new Error(`Unknown production review inventory: ${inventoryId}.`);
    inventories[inventoryId] = seedInventory(inventories[inventoryId], quantities, `${placement.id}.${inventoryId}`);
  }
  return {
    ...placement,
    machineState: { progressTicks, cycleActive, inventories }
  };
}

export function createProductionReviewWorld(baseWorld, reviewData, scenarioId = null) {
  const scenario = scenarioFor(reviewData, scenarioId);
  let state = resetSessionPlacements(baseWorld);
  for (const request of scenario.placements) {
    const confirmed = confirmPlacement(state, request.itemId, request.anchor);
    if (!confirmed.ok) {
      throw new Error(`Production review placement failed: ${scenario.id}.${request.itemId}.${confirmed.validation.reason}.`);
    }
    const placementId = confirmed.placement.id;
    const placements = confirmed.state.placements.map((placement) => placement.id === placementId ?
      seedPlacement(placement, request.seed, confirmed.state.production) : placement);
    state = {
      ...confirmed.state,
      placements: synchronizeProductionStructures(placements, confirmed.state.power, confirmed.state.production)
    };
  }
  const reviewState = { ...state, productionReview: { active: true, scenarioId: scenario.id } };
  return reviewState.logistics ? rebaseLogisticsAudit(reviewState) : reviewState;
}

export function resetProductionReviewWorld(state, reviewData) {
  if (!state.productionReview?.active) throw new Error("Production review reset requires an active review world.");
  return createProductionReviewWorld(state, reviewData, state.productionReview.scenarioId);
}
