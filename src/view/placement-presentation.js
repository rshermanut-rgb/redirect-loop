import {
  PLACEMENT_FAILURES,
  SINGLE_LINE_BUILDING_IDS,
  validatePlacement
} from "../simulation/building-placement.js";
import { evaluateAffordability } from "../simulation/resource-ledger.js";

const OCCUPIED_REASONS = new Set([
  PLACEMENT_FAILURES.AUTHORED_STRUCTURE,
  PLACEMENT_FAILURES.FACTION_STRUCTURE,
  PLACEMENT_FAILURES.FACTION_TERRITORY,
  PLACEMENT_FAILURES.PLACED_STRUCTURE
]);

const STATUS_BY_REASON = Object.freeze({
  [PLACEMENT_FAILURES.UNKNOWN_ITEM]: "INVALID ITEM",
  [PLACEMENT_FAILURES.INVALID_ANCHOR]: "INVALID TILE",
  [PLACEMENT_FAILURES.OUT_OF_BOUNDS]: "INVALID OUT OF BOUNDS",
  [PLACEMENT_FAILURES.WATER]: "INVALID WATER",
  [PLACEMENT_FAILURES.ROAD]: "INVALID ROAD",
  [PLACEMENT_FAILURES.SCENERY]: "INVALID SCENERY",
  [PLACEMENT_FAILURES.AUTHORED_STRUCTURE]: "INVALID OCCUPIED",
  [PLACEMENT_FAILURES.FACTION_STRUCTURE]: "INVALID OCCUPIED",
  [PLACEMENT_FAILURES.FACTION_TERRITORY]: "FACTION TERRITORY — FOUNDRY",
  [PLACEMENT_FAILURES.PLACED_STRUCTURE]: "INVALID OCCUPIED",
  [PLACEMENT_FAILURES.DEPOSIT_REQUIRED]: "REQUIRES IRON DEPOSIT",
  [PLACEMENT_FAILURES.DEPOSIT_USED]: "IRON DEPOSIT OCCUPIED",
  [PLACEMENT_FAILURES.DEPOSIT_RESERVED]: "IRON DEPOSIT RESERVED",
  [PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE]: "IRON DEPOSIT UNAVAILABLE",
  [PLACEMENT_FAILURES.TRADE_LOCKED]: "TRADE CHANNEL LOCKED",
  [PLACEMENT_FAILURES.TRADE_STATION_EXISTS]: "ONE TRADE STATION ONLY",
  [PLACEMENT_FAILURES.SINGLE_LINE_BUILDING_EXISTS]: "ONE PROTOTYPE LINE ONLY"
});

function displayResourceId(resourceId) {
  return String(resourceId ?? "RESOURCE").replaceAll("-", " ").toUpperCase();
}

function findItem(catalog, itemId) {
  return catalog.items.find((item) => item.id === itemId) ?? null;
}

export function placementStatus(validation) {
  if (!validation) return "MOVE CURSOR TO MAP";
  if (validation.valid) {
    return validation.item.id === "extractor" ?
      "IRON DEPOSIT - COST AVAILABLE" : "VALID - COST AVAILABLE";
  }
  if (validation.reason === PLACEMENT_FAILURES.INSUFFICIENT_RESOURCES) {
    const shortage = validation.missingResources?.[0];
    return shortage ? "INSUFFICIENT " + displayResourceId(shortage.resourceId) : "INSUFFICIENT RESOURCES";
  }
  return STATUS_BY_REASON[validation.reason] ?? "INVALID PLACEMENT";
}

function economyForItems(world, catalog) {
  if (!world?.economy?.buildingTypes || !world?.resources) return [];
  const definitionById = new Map(world.economy.buildingTypes.map((definition) => [definition.id, definition]));
  return catalog.items.map((item) => {
    const definition = definitionById.get(item.id);
    if (!definition) return { itemId: item.id, cost: [], affordable: false, available: false, requirements: [] };
    const affordability = evaluateAffordability(world, definition.cost);
    const tradeAvailable = item.id !== "trade-station" || !world.trade || (
      world.trade.status === "ACCEPTED/LOADING" &&
      !world.placements.some((placement) => placement.buildingType === "trade-station")
    );
    const lineAvailable = !SINGLE_LINE_BUILDING_IDS.includes(item.id) ||
      !world.placements.some((placement) => placement.buildingType === item.id);
    return {
      itemId: item.id,
      cost: definition.cost,
      power: definition.power,
      affordable: affordability.affordable,
      ...((item.id === "trade-station" || SINGLE_LINE_BUILDING_IDS.includes(item.id)) ?
        { available: tradeAvailable && lineAvailable } : {}),
      requirements: affordability.requirements
    };
  });
}

function visualForValidation(item, validation) {
  const conveyor = item.id === "conveyor";
  if (validation.valid) {
    return {
      ghostFrame: 1,
      overlayAssets: [conveyor ? "footprintConveyorValid" : "footprintBuildingValid"],
      cursorFrame: conveyor ? 2 : 0
    };
  }
  if (conveyor) {
    return { ghostFrame: 2, overlayAssets: ["footprintConveyorInvalid"], cursorFrame: 1 };
  }
  const overlayAssets = [];
  if (OCCUPIED_REASONS.has(validation.reason)) overlayAssets.push("footprintOccupied");
  if ([
    PLACEMENT_FAILURES.DEPOSIT_REQUIRED,
    PLACEMENT_FAILURES.DEPOSIT_USED,
    PLACEMENT_FAILURES.DEPOSIT_RESERVED,
    PLACEMENT_FAILURES.DEPOSIT_UNAVAILABLE
  ].includes(validation.reason)) {
    overlayAssets.push("footprintDepositRequired");
  }
  overlayAssets.push("footprintBuildingInvalid");
  return { ghostFrame: 2, overlayAssets, cursorFrame: 1 };
}

function feedbackPreview(feedback, catalog) {
  if (!feedback?.tile) return null;
  if (feedback.kind === "cancel") {
    return { tile: feedback.tile, cursorFrame: 3 };
  }
  const item = findItem(catalog, feedback.itemId);
  if (!item) return null;
  const validation = {
    valid: feedback.kind === "success",
    reason: feedback.reason,
    item
  };
  return {
    itemId: item.id,
    tile: feedback.tile,
    ...(item.id === "conveyor" ? { direction: feedback.direction ?? "EAST" } : {}),
    ...visualForValidation(item, validation)
  };
}

export function createPlacementPresentation({
  interaction,
  world,
  viewState,
  catalog,
  feedbackVisible = true
}) {
  const itemEconomy = economyForItems(world, catalog);
  const item = findItem(catalog, interaction.selectedItemId);
  const validation = item && viewState.hoveredTile ?
    validatePlacement(world, item.id, viewState.hoveredTile) : null;
  const regularPreview = item && validation ? {
    itemId: item.id,
    tile: viewState.hoveredTile,
    ...(item.id === "conveyor" ? { direction: interaction.conveyorDirection ?? "EAST" } : {}),
    ...visualForValidation(item, validation)
  } : null;
  const activeFeedbackPreview = feedbackVisible ? feedbackPreview(interaction.feedback, catalog) : null;
  const instruction = interaction.feedback?.status ?? (item ? placementStatus(validation) : "1-6 SELECT  B CLOSE");
  return {
    lockDetailsToSelection: true,
    menuOpen: interaction.menuOpen,
    selectedItemId: interaction.selectedItemId,
    conveyorDirection: interaction.conveyorDirection ?? "EAST",
    hoveredItemId: interaction.hoveredItemId,
    unavailableItemIds: itemEconomy
      .filter((entry) => !entry.affordable || entry.available === false)
      .map((entry) => entry.itemId),
    itemEconomy,
    resourceDefinitions: world?.economy?.resources ?? [],
    instruction,
    validation,
    preview: interaction.feedback ? activeFeedbackPreview : regularPreview,
    feedback: interaction.feedback
  };
}
