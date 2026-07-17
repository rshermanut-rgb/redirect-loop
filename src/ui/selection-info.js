import { describeConveyorTarget } from "../simulation/logistics.js";
import { RESEARCH_STATUSES } from "../simulation/research.js";
import { TRADE_STATUSES } from "../simulation/trade.js";

function threeDigits(value) {
  return String(value).padStart(3, "0");
}

function twoDigits(value) {
  return String(value).padStart(2, "0");
}

function inventoryQuantity(inventory, resourceId) {
  return inventory?.entries?.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

function inventoryTotal(inventory) {
  return inventory?.entries?.reduce((total, entry) => total + entry.quantity, 0) ?? 0;
}

function machineDefinition(placementWorld, buildingType) {
  return placementWorld?.production?.machineTypes?.find((entry) => entry.id === buildingType) ?? null;
}

function ownerId(building) {
  return String(building?.ownerId ?? building?.owner ?? "").toUpperCase();
}

export function formatResearchSelectionInfo(building, placementWorld) {
  if (ownerId(building) !== "MERIDIAN") return null;
  const status = placementWorld?.research?.status ?? RESEARCH_STATUSES.MONITORING;
  return [
    "RESEARCH DIRECTORATE | SENSOR",
    `STATUS ${status.replaceAll("_", " ")}`,
    status === RESEARCH_STATUSES.UNUSUAL_READING ?
      "NOISY RETURN | SOURCE UNKNOWN" : "HIGH ATMOSPHERE | SWEEP ACTIVE"
  ];
}

function foundryState(placementWorld) {
  return placementWorld?.factions?.FOUNDRY ?? placementWorld?.factions?.foundry ??
    placementWorld?.foundry ?? placementWorld?.foundryState ?? null;
}

function phaseNumber(placementWorld) {
  const faction = foundryState(placementWorld);
  const raw = faction?.currentPhase ?? faction?.phase ?? faction?.phaseId ??
    placementWorld?.foundryPhase ?? 0;
  if (Number.isInteger(raw)) return Math.max(0, Math.min(4, raw));
  const text = String(raw ?? "").toUpperCase();
  const digit = text.match(/[0-4]/)?.[0];
  if (digit) return Number(digit);
  if (/TRADE/.test(text)) return 4;
  if (/STORAGE|ANNEX/.test(text)) return 3;
  if (/PROCESS/.test(text)) return 2;
  if (/EXTRACT/.test(text)) return 1;
  return 0;
}

function foundryPowerPool(placementWorld) {
  const faction = foundryState(placementWorld);
  return placementWorld?.powerByOwner?.FOUNDRY ?? placementWorld?.powerByOwner?.foundry ??
    placementWorld?.powerPools?.FOUNDRY ?? placementWorld?.powerPools?.foundry ??
    placementWorld?.power?.byOwner?.FOUNDRY ?? placementWorld?.power?.pools?.FOUNDRY ??
    faction?.power ?? faction?.powerPool ?? null;
}

function conveyorTargetLabel(building, placementWorld) {
  if (!placementWorld?.logistics || !building.direction) return "NONE";
  return describeConveyorTarget(
    placementWorld,
    building,
    building.machineState?.item?.resourceId ?? null
  ).type;
}

function conveyorMovementTicks(placementWorld) {
  const value = placementWorld?.logistics?.movementTicksPerTile;
  return Number.isInteger(value) && value > 0 ? value : 10;
}

function conveyorItemLabel(machineState) {
  if (machineState?.item?.resourceId === "iron-ore") return "ORE";
  if (machineState?.item?.resourceId === "metal-plates") return "PLATE";
  return "EMPTY";
}

export function formatCycleProgress(progressTicks, cycleTicks, segments = 8) {
  if (!Number.isInteger(cycleTicks) || cycleTicks <= 0) return "";
  const safeProgress = Math.max(0, Math.min(cycleTicks, Number.isInteger(progressTicks) ? progressTicks : 0));
  const filled = Math.floor(safeProgress * segments / cycleTicks);
  return `[${"=".repeat(filled)}${"-".repeat(segments - filled)}]`;
}

function powerAssignment(building, placementWorld) {
  const owner = ownerId(building);
  const pool = owner === "FOUNDRY" ? foundryPowerPool(placementWorld) : placementWorld?.power;
  return pool?.assignments?.find((entry) => entry.structureId === building.id) ??
    placementWorld?.power?.assignments?.find((entry) => entry.structureId === building.id) ?? null;
}

function machineLines(building, placementWorld) {
  const assignment = powerAssignment(building, placementWorld);
  const definition = machineDefinition(placementWorld, building.buildingType);
  const machineState = building.machineState;
  if (!definition || !machineState) return null;
  const title = `${building.name.toUpperCase()} | ID ${building.id}`;

  if (building.buildingType === "generator") {
    return [title, `ONLINE | SUPPLY ${threeDigits(assignment?.supply ?? 0)}`, "NO FUEL CONSUMPTION"];
  }
  if (building.buildingType === "conveyor") {
    const progress = formatCycleProgress(
      machineState.movementProgressTicks,
      conveyorMovementTicks(placementWorld)
    );
    return [
      title,
      `${building.direction ?? "EAST"} | ${conveyorItemLabel(machineState)} | ${progress}`,
      `${building.operationalState} | TO ${conveyorTargetLabel(building, placementWorld)}`
    ];
  }
  if (building.buildingType === "storage") {
    const contents = machineState.inventories.contents;
    const total = inventoryTotal(contents);
    const labels = { biomass: "BIO", "iron-ore": "ORE", "metal-plates": "PLT", circuits: "CIR" };
    const listedContents = contents.entries
      .filter((entry) => entry.quantity > 0)
      .map((entry) => `${labels[entry.resourceId] ?? entry.resourceId.toUpperCase()} ${twoDigits(entry.quantity)}`);
    return [
      title,
      `${building.operationalState} | TOTAL ${twoDigits(total)}/${twoDigits(contents.capacity)}`,
      listedContents.length ? listedContents.join(" | ") : "CONTENTS EMPTY"
    ];
  }
  if (building.buildingType === "trade-station") {
    const cargo = machineState.inventories.cargo;
    const quantity = inventoryQuantity(cargo, "metal-plates");
    const trade = placementWorld.trade;
    const status = trade?.status ?? TRADE_STATUSES.LOCKED;
    const thirdLine = status === TRADE_STATUSES.IN_TRANSIT ?
      `PACKET ${twoDigits(trade.summary?.packetProgressTicks ?? 0)}/${twoDigits(trade.summary?.packetDurationTicks ?? 30)}` :
      status === TRADE_STATUSES.COMPLETED ?
        "DELIVERED | REWARD +2 CIR" :
        quantity >= (trade?.contract?.requiredCargo?.quantity ?? 4) ?
          "READY TO DISPATCH" : "INPUT WEST | PLATES ONLY";
    return [
      title,
      `${status.replaceAll("_", " ")} | CARGO ${twoDigits(quantity)}/04 PLT`,
      thirdLine
    ];
  }

  const powerState = assignment?.status ?? "UNPOWERED";
  const progress = formatCycleProgress(machineState.progressTicks, definition.cycleTicks);
  if (building.buildingType === "extractor") {
    const output = machineState.inventories.output;
    return [
      title,
      `${powerState} | ${building.operationalState} | ${progress}`,
      `OUT ORE ${twoDigits(inventoryQuantity(output, definition.output.resourceId))}/${twoDigits(output.capacity)}`
    ];
  }
  if (building.buildingType === "smelter") {
    const input = machineState.inventories.input;
    const output = machineState.inventories.output;
    return [
      title,
      `${powerState} | ${building.operationalState} | ${progress}`,
      `IN ORE ${twoDigits(inventoryQuantity(input, definition.input.resourceId))}/${twoDigits(input.capacity)}` +
        ` | OUT PLT ${twoDigits(inventoryQuantity(output, definition.output.resourceId))}/${twoDigits(output.capacity)}`
    ];
  }
  return null;
}

function sessionBuildingLines(building, placementWorld) {
  if (building?.source !== "session") return null;
  const productionLines = machineLines(building, placementWorld);
  if (productionLines) return productionLines;
  const assignment = powerAssignment(building, placementWorld);
  if (!assignment) return null;
  return [
    `${building.name.toUpperCase()} | ID ${building.id}`,
    `POWER SUP ${threeDigits(assignment.supply)} REQ ${threeDigits(assignment.demand)} | ${assignment.status}`,
    `ACTIVITY ${building.operationalState}`
  ];
}

function resourceQuantity(source, resourceId) {
  if (!source) return null;
  if (Array.isArray(source)) {
    const entry = source.find((candidate) =>
      candidate.resourceId === resourceId || candidate.id === resourceId);
    return Number.isInteger(entry?.quantity) ? entry.quantity : null;
  }
  const direct = source[resourceId];
  if (Number.isInteger(direct)) return direct;
  if (Number.isInteger(direct?.quantity)) return direct.quantity;
  return null;
}

function foundryStructures(placementWorld) {
  const faction = foundryState(placementWorld);
  const collections = [
    placementWorld?.authoredStructures,
    placementWorld?.placements,
    faction?.structures,
    faction?.activeStructures
  ].filter(Array.isArray);
  const byId = new Map();
  for (const collection of collections) {
    for (const structure of collection) {
      if (ownerId(structure) !== "FOUNDRY") continue;
      const key = structure.id ?? structure.siteId ?? `${structure.anchor?.x},${structure.anchor?.y}`;
      if (!byId.has(key)) byId.set(key, structure);
    }
  }
  return [...byId.values()];
}

function derivedFoundryQuantity(placementWorld, resourceId) {
  let quantity = 0;
  for (const structure of foundryStructures(placementWorld)) {
    for (const inventory of Object.values(structure.machineState?.inventories ?? {})) {
      quantity += inventoryQuantity(inventory, resourceId);
    }
    if (structure.machineState?.item?.resourceId === resourceId) quantity += 1;
  }
  return quantity;
}

function foundryQuantity(placementWorld, resourceId) {
  const faction = foundryState(placementWorld);
  const explicitSources = [
    faction?.resourceTotals,
    faction?.inventoryTotals,
    faction?.totals,
    faction?.stockpile?.entries,
    faction?.stockpile
  ];
  for (const source of explicitSources) {
    const value = resourceQuantity(source, resourceId);
    if (value !== null) return value;
  }
  return derivedFoundryQuantity(placementWorld, resourceId);
}

function foundryTradeReady(placementWorld) {
  const faction = foundryState(placementWorld);
  return faction?.tradeReady === true || faction?.tradeReadiness === "READY" || phaseNumber(placementWorld) >= 4;
}

function tradeLine(placementWorld) {
  const trade = placementWorld?.trade;
  if (!trade) return foundryTradeReady(placementWorld) ? "TRADE READY" : "TRADE LOCKED";
  switch (trade.status) {
    case TRADE_STATUSES.OFFER_AVAILABLE:
      return "4 PLT > 2 CIR +1 | T ACCEPT";
    case TRADE_STATUSES.LOADING:
      return "CONTRACT ACCEPTED | BUILD STATION";
    case TRADE_STATUSES.IN_TRANSIT:
      return `PACKET ${twoDigits(trade.summary?.packetProgressTicks ?? 0)}/` +
        `${twoDigits(trade.summary?.packetDurationTicks ?? 30)} | STAND 00`;
    case TRADE_STATUSES.COMPLETED:
      return `TRADE COMPLETE | STAND ${twoDigits(trade.summary?.standing ?? 1)}`;
    default:
      return "TRADE LOCKED";
  }
}

function nextFoundryObjective(placementWorld) {
  const faction = foundryState(placementWorld);
  const authored = faction?.nextObjective?.label ?? faction?.nextObjective?.id ?? faction?.nextObjective;
  if (typeof authored === "string" && authored.length > 0) {
    return authored.replaceAll("_", " ").toUpperCase();
  }
  return ["EXTRACTION", "PROCESSING", "STORAGE", "STABILIZE", "COMPLETE"][phaseNumber(placementWorld)];
}

function foundryStructureName(building) {
  if (typeof building.name === "string" && building.name.length > 0) return building.name.toUpperCase();
  const names = {
    headquarters: "CENTRAL CORE",
    generator: "POWER CORE",
    extractor: "IRON EXTRACTOR",
    smelter: "ORE PROCESSOR",
    storage: "EXPORT STORAGE",
    conveyor: "CONVEYOR"
  };
  return names[building.buildingType] ?? "EXPORT YARD";
}

function isFoundryCore(building) {
  const identity = [building.buildingType, building.role, building.asset, building.name]
    .filter(Boolean).join(" ").toLowerCase();
  return building.buildingType === "headquarters" || /central|headquarters|power.?core|compact.?foundry/.test(identity);
}

export function formatFoundrySelectionInfo(building, placementWorld) {
  if (ownerId(building) !== "FOUNDRY") return null;
  const phase = phaseNumber(placementWorld);
  if (isFoundryCore(building)) {
    const power = foundryPowerPool(placementWorld) ?? {};
    const used = power.allocatedDemand ?? power.used ?? 0;
    const capacity = power.totalSupply ?? power.capacity ?? 0;
    return [
      `FOUNDRY COMPACT | PHASE ${phase}`,
      `POWER ${twoDigits(used)}/${twoDigits(capacity)} | ORE ${twoDigits(foundryQuantity(placementWorld, "iron-ore"))}` +
        ` PLT ${twoDigits(foundryQuantity(placementWorld, "metal-plates"))}`,
      !placementWorld?.trade || placementWorld.trade.status === TRADE_STATUSES.LOCKED ?
        `NEXT ${nextFoundryObjective(placementWorld)} | TRADE LOCKED` : tradeLine(placementWorld)
    ];
  }

  const productionLines = machineLines(building, placementWorld);
  if (productionLines) {
    return [
      `FOUNDRY | ${foundryStructureName(building)}`,
      productionLines[1],
      `${productionLines[2]} | P${phase}`
    ];
  }
  return [
    `FOUNDRY | ${foundryStructureName(building)}`,
    `${building.operationalState ?? "ONLINE"} | PHASE ${phase}`,
    placementWorld?.trade && placementWorld.trade.status !== TRADE_STATUSES.LOCKED ?
      tradeLine(placementWorld) :
      /annex|export.?yard/i.test(`${building.role ?? ""} ${building.name ?? ""}`) ?
        "ANNEX ACTIVE" : `NEXT ${nextFoundryObjective(placementWorld)}`
  ];
}

export function formatSelectionInfo(info, placementWorld = null) {
  if (!info) return null;
  const researchLines = formatResearchSelectionInfo(info.building, placementWorld);
  if (researchLines) return researchLines;
  const foundryLines = formatFoundrySelectionInfo(info.building, placementWorld);
  if (foundryLines) return foundryLines;
  const buildingLines = sessionBuildingLines(info.building, placementWorld);
  if (buildingLines) return buildingLines;
  const coordinates = `${String(info.tile.x).padStart(2, "0")},${String(info.tile.y).padStart(2, "0")}`;
  const firstLine = `TILE ${coordinates}  ${info.terrain.toUpperCase()}`;
  const details = [];
  if (info.building) details.push(`OCCUPIED ${info.building.name.toUpperCase()}`);
  else details.push("OPEN");
  if (info.deposit) details.push(info.deposit.name.toUpperCase());
  return [firstLine, details.join(" / ")];
}
