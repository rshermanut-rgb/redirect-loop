import { confirmPlacement, resetSessionPlacements } from "./building-placement.js";
import { insertInventory } from "./inventory.js";
import {
  conveyorDirectionOffset,
  rebaseLogisticsAudit,
  synchronizeConveyorStates
} from "./logistics.js";
import { machineDefinition, synchronizeProductionStructures } from "./production.js";

const REVIEW_SCENARIO_IDS = Object.freeze([
  "straight-eastbound",
  "northbound-line",
  "corner-path",
  "extractor-output",
  "conveyor-to-smelter",
  "smelter-to-storage",
  "blocked-destination",
  "full-smelter-input",
  "full-storage",
  "invalid-resource-smelter",
  "two-sources-one-destination",
  "complete-chain"
]);

function scenarioFor(reviewData, scenarioId) {
  const ids = reviewData?.scenarios?.map((scenario) => scenario.id) ?? [];
  if (ids.length !== REVIEW_SCENARIO_IDS.length || new Set(ids).size !== REVIEW_SCENARIO_IDS.length ||
      REVIEW_SCENARIO_IDS.some((id) => !ids.includes(id))) {
    throw new Error("Logistics review data must contain the exact approved scenarios.");
  }
  const requestedId = scenarioId ?? reviewData.defaultScenarioId;
  const scenario = reviewData.scenarios.find((entry) => entry.id === requestedId);
  if (!scenario) throw new Error(`Unknown logistics review scenario: ${requestedId}.`);
  return scenario;
}

function seedInventory(inventory, quantities, label) {
  let seeded = inventory;
  for (const [resourceId, quantity] of Object.entries(quantities)) {
    if (quantity === 0) continue;
    const inserted = insertInventory(seeded, resourceId, quantity);
    if (!inserted.ok) throw new Error(`Invalid logistics review inventory seed: ${label}.`);
    seeded = inserted.inventory;
  }
  return seeded;
}

function seedMachine(placement, seed, production) {
  const definition = machineDefinition(production, placement.buildingType);
  const progressTicks = seed.progressTicks ?? placement.machineState.progressTicks;
  const cycleActive = seed.cycleActive ?? placement.machineState.cycleActive;
  if (!Number.isInteger(progressTicks) || progressTicks < 0 ||
      (definition.cycleTicks !== undefined && progressTicks > definition.cycleTicks) ||
      typeof cycleActive !== "boolean") {
    throw new Error(`Invalid logistics review progress seed: ${placement.id}.`);
  }
  const inventories = { ...placement.machineState.inventories };
  for (const [inventoryId, quantities] of Object.entries(seed.inventories ?? {})) {
    if (!inventories[inventoryId]) throw new Error(`Unknown logistics review inventory: ${inventoryId}.`);
    inventories[inventoryId] = seedInventory(inventories[inventoryId], quantities, `${placement.id}.${inventoryId}`);
  }
  return { ...placement, machineState: { progressTicks, cycleActive, inventories } };
}

function seedConveyor(placement, seed, state, scenarioId) {
  const itemSeed = seed.item;
  if (!state.logistics.supportedResourceIds.includes(itemSeed.resourceId) ||
      !Number.isInteger(itemSeed.movementProgressTicks) || itemSeed.movementProgressTicks < 0 ||
      itemSeed.movementProgressTicks > state.logistics.movementTicksPerTile) {
    throw new Error(`Invalid logistics review Conveyor item seed: ${placement.id}.`);
  }
  const offset = conveyorDirectionOffset(placement.direction);
  const previousTile = itemSeed.previousTile ?? {
    x: placement.anchor.x - offset.x,
    y: placement.anchor.y - offset.y
  };
  const item = {
    id: `item-${String(state.nextItemSequence).padStart(6, "0")}`,
    resourceId: itemSeed.resourceId,
    currentConveyorId: placement.id,
    sourceLocation: { type: "REVIEW", sourceId: scenarioId },
    previousTile: { x: previousTile.x, y: previousTile.y },
    movementProgressTicks: itemSeed.movementProgressTicks
  };
  return {
    placement: {
      ...placement,
      machineState: {
        ...placement.machineState,
        item,
        movementProgressTicks: itemSeed.movementProgressTicks
      }
    },
    nextItemSequence: state.nextItemSequence + 1
  };
}

function seedPlacement(placement, seed, state, scenarioId) {
  if (!seed) return { placement, nextItemSequence: state.nextItemSequence };
  if (placement.buildingType === "conveyor") {
    if (!seed.item) throw new Error(`Logistics review Conveyor seed requires an item: ${placement.id}.`);
    return seedConveyor(placement, seed, state, scenarioId);
  }
  return {
    placement: seedMachine(placement, seed, state.production),
    nextItemSequence: state.nextItemSequence
  };
}

export function createLogisticsReviewWorld(baseWorld, reviewData, scenarioId = null) {
  if (!baseWorld.logistics) throw new Error("Logistics review requires an initialized logistics world.");
  const scenario = scenarioFor(reviewData, scenarioId);
  let state = resetSessionPlacements(baseWorld);
  for (const request of scenario.placements) {
    const confirmed = confirmPlacement(
      state,
      request.itemId,
      request.anchor,
      request.itemId === "conveyor" ? { direction: request.direction } : {}
    );
    if (!confirmed.ok) {
      throw new Error(`Logistics review placement failed: ${scenario.id}.${request.itemId}.${confirmed.validation.reason}.`);
    }
    const placementId = confirmed.placement.id;
    const seeded = seedPlacement(confirmed.placement, request.seed, confirmed.state, scenario.id);
    const placements = confirmed.state.placements.map((placement) =>
      placement.id === placementId ? seeded.placement : placement
    );
    state = {
      ...confirmed.state,
      placements,
      nextItemSequence: seeded.nextItemSequence
    };
  }
  state = {
    ...state,
    placements: synchronizeProductionStructures(state.placements, state.power, state.production),
    logisticsReview: { active: true, scenarioId: scenario.id }
  };
  return rebaseLogisticsAudit(synchronizeConveyorStates(state));
}

export function resetLogisticsReviewWorld(state, reviewData) {
  if (!state.logisticsReview?.active) throw new Error("Logistics review reset requires an active review world.");
  return createLogisticsReviewWorld(state, reviewData, state.logisticsReview.scenarioId);
}
