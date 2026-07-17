export const OBJECTIVE_STAGES = Object.freeze([
  Object.freeze({ id: "BUILD_POWER", text: "BUILD A BIOMASS GENERATOR" }),
  Object.freeze({ id: "PLACE_EXTRACTOR", text: "PLACE AN EXTRACTOR ON THE IRON DEPOSIT" }),
  Object.freeze({ id: "CONNECT_SMELTER", text: "CONNECT THE EXTRACTOR TO A SMELTER" }),
  Object.freeze({ id: "ROUTE_STORAGE", text: "ROUTE METAL PLATES TO STORAGE" }),
  Object.freeze({ id: "MONITOR_FOUNDRY", text: "MONITOR FOUNDRY TRANSMISSIONS" }),
  Object.freeze({ id: "ACCEPT_FOUNDRY", text: "SELECT FOUNDRY / PRESS T TO ACCEPT" }),
  Object.freeze({ id: "COMPLETE_FOUNDRY", text: "ROUTE 4 PLATES TO THE TRADE STATION" }),
  Object.freeze({ id: "RESPOND_MERIDIAN", text: "RESPOND TO MERIDIAN" }),
  Object.freeze({ id: "SENSOR_ACTIVE", text: "SENSOR ARRAY ACTIVE" }),
  Object.freeze({ id: "CONTINUE", text: "CONTINUE OPERATIONS" })
]);

export function createObjectiveState({ hidden = false } = {}) {
  return { highestIndex: 0, hidden: hidden === true };
}

function hasPlayerPlacement(world, buildingType) {
  return world?.placements?.some((entry) => entry.buildingType === buildingType) === true;
}

function inventoryQuantity(inventory, resourceId) {
  return inventory?.entries?.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

function smelterHasReceivedOre(world) {
  return world?.placements?.some((entry) => entry.buildingType === "smelter" && (
    inventoryQuantity(entry.machineState?.inventories?.input, "iron-ore") > 0 ||
    inventoryQuantity(entry.machineState?.inventories?.output, "metal-plates") > 0 ||
    (entry.machineState?.completedCycles ?? entry.machineState?.cyclesCompleted ?? 0) > 0
  )) === true;
}

function storageHasPlates(world) {
  return world?.placements?.some((entry) => entry.buildingType === "storage" &&
    inventoryQuantity(entry.machineState?.inventories?.contents, "metal-plates") > 0) === true;
}

export function deriveObjectiveIndex(world) {
  if (!hasPlayerPlacement(world, "generator")) return 0;
  if (!hasPlayerPlacement(world, "extractor")) return 1;
  if (!smelterHasReceivedOre(world)) return 2;
  if (!storageHasPlates(world)) return 3;

  const tradeStatus = world?.trade?.status ?? "LOCKED";
  if (tradeStatus === "LOCKED") return 4;
  if (tradeStatus === "OFFER_AVAILABLE") return 5;
  if (tradeStatus === "ACCEPTED/LOADING" || tradeStatus === "IN_TRANSIT") return 6;
  if (tradeStatus !== "COMPLETED") return 6;

  const researchStatus = world?.research?.status ?? "MONITORING";
  if (researchStatus !== "UNUSUAL_READING") return 7;
  if (!world?.warnings || world.warnings.status === "CALM") return 8;
  return 9;
}

export function updateObjectiveState(state, world) {
  const nextIndex = Math.max(state.highestIndex, deriveObjectiveIndex(world));
  return nextIndex === state.highestIndex ? state : { ...state, highestIndex: nextIndex };
}

export function toggleObjectiveVisibility(state) {
  return { ...state, hidden: !state.hidden };
}

export function currentObjective(state) {
  return state.hidden ? null : OBJECTIVE_STAGES[state.highestIndex] ?? OBJECTIVE_STAGES.at(-1);
}

