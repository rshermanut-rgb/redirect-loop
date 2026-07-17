import {
  createInventory,
  insertInventory,
  inventoryAvailableSpace,
  inventoryQuantity,
  inventoryTotal,
  removeInventory
} from "./inventory.js";
import { OWNER_IDS, ownerIdOf, withCanonicalOwner } from "./owners.js";
import { POWER_STATES, powerPoolForOwner } from "./power-allocation.js";

export const MACHINE_STATES = Object.freeze({
  IDLE: "IDLE",
  ONLINE: "ONLINE",
  RUNNING: "RUNNING",
  UNPOWERED: "UNPOWERED",
  BLOCKED_OUTPUT: "BLOCKED OUTPUT",
  STARVED_INPUT: "STARVED INPUT",
  EMPTY: "EMPTY",
  PARTIALLY_FILLED: "PARTIALLY FILLED",
  FULL: "FULL",
  LOGISTICS_NOT_CONNECTED: "LOGISTICS NOT CONNECTED"
});

export const PRODUCTION_EVENT_TYPES = Object.freeze({
  SOURCE_PRODUCED: "SOURCE PRODUCED",
  RECIPE_CONSUMED: "RECIPE CONSUMED",
  RECIPE_PRODUCED: "RECIPE PRODUCED"
});

const MACHINE_TYPE_IDS = Object.freeze([
  "headquarters",
  "generator",
  "extractor",
  "smelter",
  "storage",
  "conveyor",
  "trade-station"
]);

const EXPECTED_KINDS = Object.freeze({
  headquarters: "static",
  generator: "generator",
  extractor: "extractor",
  smelter: "processor",
  storage: "storage",
  conveyor: "conveyor",
  "trade-station": "cargo"
});

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} must be a positive integer.`);
}

function exactMachineTypes(machineTypes) {
  if (!Array.isArray(machineTypes) || machineTypes.length !== MACHINE_TYPE_IDS.length) {
    throw new Error("Production data must define exactly seven machine types.");
  }
  const ids = new Set(machineTypes.map((entry) => entry?.id));
  if (ids.size !== MACHINE_TYPE_IDS.length || MACHINE_TYPE_IDS.some((id) => !ids.has(id))) {
    throw new Error("Production data contains an unapproved or duplicate machine type.");
  }
}

function copyPort(port) {
  return {
    resourceId: port.resourceId,
    quantity: port.quantity,
    capacity: port.capacity
  };
}

export function normalizeProductionData(data, resourceIds) {
  if (!data?.clock) throw new Error("Placement world requires authored production data.");
  const knownResources = new Set(resourceIds);
  if (!Array.isArray(data.transferableResourceIds) ||
      data.transferableResourceIds.length !== resourceIds.length ||
      new Set(data.transferableResourceIds).size !== resourceIds.length ||
      resourceIds.some((id) => !data.transferableResourceIds.includes(id))) {
    throw new Error("Production transferable resources must match the approved resource IDs.");
  }
  exactMachineTypes(data.machineTypes);
  const machineTypes = data.machineTypes.map((definition) => {
    if (definition.kind !== EXPECTED_KINDS[definition.id]) {
      throw new Error(`Production machine kind does not match its type: ${definition.id}.`);
    }
    if (definition.id === "extractor") {
      positiveInteger(definition.cycleTicks, "Extractor cycle ticks");
      positiveInteger(definition.output?.quantity, "Extractor output quantity");
      positiveInteger(definition.output?.capacity, "Extractor output capacity");
      if (!knownResources.has(definition.output.resourceId)) throw new Error("Extractor output resource is unknown.");
      return { id: definition.id, kind: definition.kind, cycleTicks: definition.cycleTicks, output: copyPort(definition.output) };
    }
    if (definition.id === "smelter") {
      positiveInteger(definition.cycleTicks, "Smelter cycle ticks");
      for (const [label, port] of [["input", definition.input], ["output", definition.output]]) {
        positiveInteger(port?.quantity, `Smelter ${label} quantity`);
        positiveInteger(port?.capacity, `Smelter ${label} capacity`);
        if (!knownResources.has(port.resourceId)) throw new Error(`Smelter ${label} resource is unknown.`);
      }
      return {
        id: definition.id,
        kind: definition.kind,
        cycleTicks: definition.cycleTicks,
        input: copyPort(definition.input),
        output: copyPort(definition.output)
      };
    }
    if (definition.id === "storage") {
      positiveInteger(definition.totalCapacity, "Storage total capacity");
      return { id: definition.id, kind: definition.kind, totalCapacity: definition.totalCapacity };
    }
    if (definition.id === "trade-station") {
      positiveInteger(definition.cargo?.capacity, "Trade Station cargo capacity");
      if (definition.cargo.resourceId !== "metal-plates" || definition.cargo.capacity !== 4 ||
          !knownResources.has(definition.cargo.resourceId)) {
        throw new Error("Trade Station cargo must hold exactly four Metal Plates.");
      }
      return {
        id: definition.id,
        kind: definition.kind,
        cargo: {
          resourceId: definition.cargo.resourceId,
          capacity: definition.cargo.capacity
        }
      };
    }
    if (typeof definition.initialState !== "string" || definition.initialState.length === 0) {
      throw new Error(`Production machine requires an initial state: ${definition.id}.`);
    }
    return { id: definition.id, kind: definition.kind, initialState: definition.initialState };
  });
  const byId = new Map(machineTypes.map((definition) => [definition.id, definition]));
  if (byId.get("generator").initialState !== MACHINE_STATES.ONLINE ||
      byId.get("conveyor").initialState !== MACHINE_STATES.LOGISTICS_NOT_CONNECTED ||
      byId.get("headquarters").initialState !== MACHINE_STATES.IDLE) {
    throw new Error("Static machine states must use the approved prototype labels.");
  }
  return {
    clock: {
      ticksPerSecond: data.clock.ticksPerSecond,
      maxFrameDeltaMs: data.clock.maxFrameDeltaMs,
      supportedSpeeds: [...data.clock.supportedSpeeds],
      defaultSpeed: data.clock.defaultSpeed
    },
    transferableResourceIds: [...data.transferableResourceIds],
    machineTypes
  };
}

export function machineDefinition(production, buildingType) {
  return production.machineTypes.find((definition) => definition.id === buildingType) ?? null;
}

export function createMachineState(buildingType, production, owner = OWNER_IDS.PLAYER) {
  const definition = machineDefinition(production, buildingType);
  if (!definition) throw new Error(`Unknown production building type: ${buildingType}.`);
  const ownerId = ownerIdOf(owner);
  const inventories = {};
  if (definition.kind === "extractor") {
    inventories.output = createInventory({
      ownerId,
      capacity: definition.output.capacity,
      allowedResourceIds: [definition.output.resourceId]
    });
  } else if (definition.kind === "processor") {
    inventories.input = createInventory({
      ownerId,
      capacity: definition.input.capacity,
      allowedResourceIds: [definition.input.resourceId]
    });
    inventories.output = createInventory({
      ownerId,
      capacity: definition.output.capacity,
      allowedResourceIds: [definition.output.resourceId]
    });
  } else if (definition.kind === "storage") {
    inventories.contents = createInventory({
      ownerId,
      capacity: definition.totalCapacity,
      allowedResourceIds: production.transferableResourceIds
    });
  } else if (definition.kind === "cargo") {
    inventories.cargo = createInventory({
      ownerId,
      capacity: definition.cargo.capacity,
      allowedResourceIds: [definition.cargo.resourceId]
    });
  }
  return { ownerId, progressTicks: 0, cycleActive: false, inventories };
}

function powerStatus(power, structure) {
  const pool = powerPoolForOwner(power, structure);
  return pool?.assignments.find((assignment) => assignment.structureId === structure.id)?.status ?? null;
}

function operationalState(structure, power, production) {
  const definition = machineDefinition(production, structure.buildingType);
  if (!definition) return structure.operationalState ?? null;
  if (definition.kind === "static" || definition.kind === "generator" || definition.kind === "conveyor") {
    return definition.initialState;
  }
  if (definition.kind === "storage") {
    const total = inventoryTotal(structure.machineState.inventories.contents);
    return total === 0 ? MACHINE_STATES.EMPTY :
      total === definition.totalCapacity ? MACHINE_STATES.FULL : MACHINE_STATES.PARTIALLY_FILLED;
  }
  if (definition.kind === "cargo") {
    const total = inventoryTotal(structure.machineState.inventories.cargo);
    return total === 0 ? MACHINE_STATES.EMPTY :
      total === definition.cargo.capacity ? MACHINE_STATES.FULL : MACHINE_STATES.PARTIALLY_FILLED;
  }
  if (powerStatus(power, structure) !== POWER_STATES.POWERED) return MACHINE_STATES.UNPOWERED;
  if (definition.kind === "extractor") {
    return inventoryAvailableSpace(structure.machineState.inventories.output) < definition.output.quantity ?
      MACHINE_STATES.BLOCKED_OUTPUT : MACHINE_STATES.RUNNING;
  }
  const machineState = structure.machineState;
  if (machineState.cycleActive) {
    if (machineState.progressTicks >= definition.cycleTicks &&
        inventoryAvailableSpace(machineState.inventories.output) < definition.output.quantity) {
      return MACHINE_STATES.BLOCKED_OUTPUT;
    }
    return MACHINE_STATES.RUNNING;
  }
  if (inventoryAvailableSpace(machineState.inventories.output) < definition.output.quantity) {
    return MACHINE_STATES.BLOCKED_OUTPUT;
  }
  if (inventoryQuantity(machineState.inventories.input, definition.input.resourceId) < definition.input.quantity) {
    return MACHINE_STATES.STARVED_INPUT;
  }
  return MACHINE_STATES.RUNNING;
}

export function initializeProductionStructure(structure, production) {
  const ownedStructure = withCanonicalOwner(structure);
  if (!ownedStructure.buildingType || !machineDefinition(production, ownedStructure.buildingType)) {
    return ownedStructure;
  }
  const initialized = {
    ...ownedStructure,
    machineState: createMachineState(ownedStructure.buildingType, production, ownedStructure.ownerId)
  };
  const definition = machineDefinition(production, ownedStructure.buildingType);
  return {
    ...initialized,
    operationalState: definition.kind === "cargo" ? MACHINE_STATES.EMPTY :
      definition.initialState ?? MACHINE_STATES.IDLE
  };
}

export function synchronizeProductionStructures(structures, power, production) {
  return structures.map((structure) => structure.machineState ? {
    ...withCanonicalOwner(structure),
    machineState: { ...structure.machineState, ownerId: ownerIdOf(structure) },
    operationalState: operationalState(structure, power, production)
  } : structure);
}

function processExtractorTick(structure, definition, powered) {
  if (!powered || inventoryAvailableSpace(structure.machineState.inventories.output) < definition.output.quantity) {
    return structure;
  }
  const progressTicks = structure.machineState.progressTicks + 1;
  if (progressTicks < definition.cycleTicks) {
    return { ...structure, machineState: { ...structure.machineState, progressTicks } };
  }
  const inserted = insertInventory(
    structure.machineState.inventories.output,
    definition.output.resourceId,
    definition.output.quantity
  );
  if (!inserted.ok) return structure;
  return {
    ...structure,
    machineState: {
      ...structure.machineState,
      progressTicks: 0,
      inventories: { ...structure.machineState.inventories, output: inserted.inventory }
    }
  };
}

function finishProcessorCycle(structure, definition) {
  const inserted = insertInventory(
    structure.machineState.inventories.output,
    definition.output.resourceId,
    definition.output.quantity
  );
  if (!inserted.ok) return structure;
  return {
    ...structure,
    machineState: {
      ...structure.machineState,
      progressTicks: 0,
      cycleActive: false,
      inventories: { ...structure.machineState.inventories, output: inserted.inventory }
    }
  };
}

function processProcessorTick(structure, definition, powered) {
  if (!powered) return structure;
  let working = structure;
  if (!working.machineState.cycleActive) {
    if (inventoryAvailableSpace(working.machineState.inventories.output) < definition.output.quantity ||
        inventoryQuantity(working.machineState.inventories.input, definition.input.resourceId) < definition.input.quantity) {
      return working;
    }
    const removed = removeInventory(
      working.machineState.inventories.input,
      definition.input.resourceId,
      definition.input.quantity
    );
    if (!removed.ok) return working;
    working = {
      ...working,
      machineState: {
        ...working.machineState,
        cycleActive: true,
        progressTicks: 0,
        inventories: { ...working.machineState.inventories, input: removed.inventory }
      }
    };
  }

  if (working.machineState.progressTicks >= definition.cycleTicks) {
    return finishProcessorCycle(working, definition);
  }
  working = {
    ...working,
    machineState: {
      ...working.machineState,
      progressTicks: working.machineState.progressTicks + 1
    }
  };
  return working.machineState.progressTicks >= definition.cycleTicks ?
    finishProcessorCycle(working, definition) : working;
}

function processOneTick(structure, power, production) {
  if (!structure.machineState) return structure;
  const definition = machineDefinition(production, structure.buildingType);
  if (!definition) return structure;
  const powered = powerStatus(power, structure) === POWER_STATES.POWERED;
  if (definition.kind === "extractor") return processExtractorTick(structure, definition, powered);
  if (definition.kind === "processor") return processProcessorTick(structure, definition, powered);
  return structure;
}

function productionEvents(before, after, definition) {
  if (!before.machineState || !after.machineState) return [];
  const ownerId = ownerIdOf(after);
  if (definition.kind === "extractor") {
    const quantity = inventoryQuantity(after.machineState.inventories.output, definition.output.resourceId) -
      inventoryQuantity(before.machineState.inventories.output, definition.output.resourceId);
    return quantity > 0 ? [{
      type: PRODUCTION_EVENT_TYPES.SOURCE_PRODUCED,
      ownerId,
      structureId: after.id,
      resourceId: definition.output.resourceId,
      quantity
    }] : [];
  }
  if (definition.kind !== "processor") return [];
  const events = [];
  const consumed = inventoryQuantity(before.machineState.inventories.input, definition.input.resourceId) -
    inventoryQuantity(after.machineState.inventories.input, definition.input.resourceId);
  const produced = inventoryQuantity(after.machineState.inventories.output, definition.output.resourceId) -
    inventoryQuantity(before.machineState.inventories.output, definition.output.resourceId);
  if (consumed > 0) events.push({
    type: PRODUCTION_EVENT_TYPES.RECIPE_CONSUMED,
    ownerId,
    structureId: after.id,
    resourceId: definition.input.resourceId,
    quantity: consumed
  });
  if (produced > 0) events.push({
    type: PRODUCTION_EVENT_TYPES.RECIPE_PRODUCED,
    ownerId,
    structureId: after.id,
    resourceId: definition.output.resourceId,
    quantity: produced
  });
  return events;
}

export function advanceProductionTick(structures, power, production) {
  const events = [];
  const nextStructures = structures.map((structure) => {
    const next = processOneTick(structure, power, production);
    if (structure.machineState) {
      const definition = machineDefinition(production, structure.buildingType);
      if (definition) events.push(...productionEvents(structure, next, definition));
    }
    return next;
  });
  events.sort((first, second) => first.structureId < second.structureId ? -1 :
    first.structureId > second.structureId ? 1 : first.type.localeCompare(second.type));
  return {
    structures: synchronizeProductionStructures(nextStructures, power, production),
    events
  };
}

export function advanceProductionTicks(structures, power, production, tickCount) {
  if (!Number.isInteger(tickCount) || tickCount < 0) {
    throw new Error("Production tick count must be a non-negative integer.");
  }
  let nextStructures = structures;
  for (let tick = 0; tick < tickCount; tick += 1) {
    nextStructures = advanceProductionTick(nextStructures, power, production).structures;
  }
  return synchronizeProductionStructures(nextStructures, power, production);
}
