export const OWNER_IDS = Object.freeze({
  PLAYER: "PLAYER",
  FOUNDRY: "FOUNDRY",
  MERIDIAN: "MERIDIAN"
});

export const FOUNDRY_EVENT_TYPES = Object.freeze({
  CORE_ONLINE: "FOUNDRY_CORE_ONLINE",
  EXTRACTION_STARTED: "FOUNDRY_EXTRACTION_STARTED",
  PROCESSING_STARTED: "FOUNDRY_PROCESSING_STARTED",
  ANNEX_COMPLETED: "FOUNDRY_ANNEX_COMPLETED",
  TRADE_READY: "FOUNDRY_TRADE_READY"
});

export const FOUNDRY_SITE_STATES = Object.freeze({
  RESERVED: "RESERVED",
  BLOCKED: "BLOCKED",
  CONSTRUCTING: "CONSTRUCTING",
  ACTIVE: "ACTIVE"
});

const REQUIRED_OWNERS = Object.freeze(Object.values(OWNER_IDS));
const REQUIRED_SITE_IDS = Object.freeze([
  "foundry-extractor",
  "foundry-ore-belt",
  "foundry-smelter",
  "foundry-plate-belt",
  "foundry-storage",
  "foundry-export-annex"
]);
const REQUIRED_REVIEW_IDS = Object.freeze([
  "phase-0-core",
  "construction-site-active",
  "phase-1-extraction",
  "phase-2-processing",
  "ore-moving",
  "phase-3-annex",
  "storage-receiving-plates",
  "phase-4-trade-ready",
  "paused-mid-construction",
  "reset-phase-0"
]);

const clone = (value) => JSON.parse(JSON.stringify(value));

function exactIds(actual, expected, label) {
  if (!Array.isArray(actual) || actual.length !== expected.length ||
      new Set(actual).size !== expected.length || expected.some((id) => !actual.includes(id))) {
    throw new Error(`${label} must contain exactly: ${expected.join(", ")}.`);
  }
}

function positiveInteger(value, label) {
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${label} must be a positive integer.`);
}

function territoryContains(territory, tile) {
  const row = [...territory.rows, ...(territory.annexRows ?? [])].find((entry) => entry.y === tile.y);
  return row?.ranges.some(([minimum, maximum]) => tile.x >= minimum && tile.x <= maximum) ?? false;
}

function siteTiles(site) {
  const tiles = [];
  for (let y = 0; y < site.footprint.height; y += 1) {
    for (let x = 0; x < site.footprint.width; x += 1) {
      tiles.push({ x: site.anchor.x + x, y: site.anchor.y + y });
    }
  }
  return tiles;
}

export function normalizeFoundryData(data) {
  exactIds(data?.ownerIds, REQUIRED_OWNERS, "Foundry owner IDs");
  if (data.faction?.ownerId !== OWNER_IDS.FOUNDRY || typeof data.faction.id !== "string") {
    throw new Error("Foundry faction metadata must use the FOUNDRY owner.");
  }
  const timingIds = data.timingModes?.map((entry) => entry.id);
  exactIds(timingIds, ["ordinary", "accelerated"], "Foundry timing modes");
  for (const timing of data.timingModes) {
    for (const key of ["phase1Tick", "phase2Tick", "phase3Tick", "phase4MinimumTick"]) {
      positiveInteger(timing[key], `${timing.id}.${key}`);
    }
    if (!(timing.phase1Tick < timing.phase2Tick && timing.phase2Tick < timing.phase3Tick &&
        timing.phase3Tick < timing.phase4MinimumTick)) {
      throw new Error(`Foundry timing phases must be strictly ordered: ${timing.id}.`);
    }
    if (timing.constructionDurationOverrideTicks !== null) {
      positiveInteger(timing.constructionDurationOverrideTicks, `${timing.id} construction override`);
    }
  }
  const ordinary = data.timingModes.find((entry) => entry.id === "ordinary");
  const accelerated = data.timingModes.find((entry) => entry.id === "accelerated");
  if ([ordinary.phase1Tick, ordinary.phase2Tick, ordinary.phase3Tick, ordinary.phase4MinimumTick].join() !== "450,1050,1800,2400" ||
      [accelerated.phase1Tick, accelerated.phase2Tick, accelerated.phase3Tick, accelerated.phase4MinimumTick].join() !== "10,60,140,240" ||
      accelerated.constructionDurationOverrideTicks !== 10) {
    throw new Error("Foundry timing values do not match the approved prototype.");
  }
  exactIds(data.phaseDefinitions?.map((entry) => entry.phase), [0, 1, 2, 3, 4], "Foundry phases");
  exactIds(data.sites?.map((entry) => entry.id), REQUIRED_SITE_IDS, "Foundry sites");
  exactIds(data.territory?.reservedSiteIds, REQUIRED_SITE_IDS, "Foundry reserved sites");
  if (data.territory.ownerId !== OWNER_IDS.FOUNDRY || !Array.isArray(data.territory.rows)) {
    throw new Error("Foundry territory requires authored FOUNDRY rows.");
  }
  for (const row of [...data.territory.rows, ...(data.territory.annexRows ?? [])]) {
    if (!Number.isInteger(row.y) || !Array.isArray(row.ranges) || row.ranges.some((range) =>
      !Array.isArray(range) || range.length !== 2 || !Number.isInteger(range[0]) ||
      !Number.isInteger(range[1]) || range[0] > range[1])) {
      throw new Error("Foundry territory ranges must use ordered integer coordinates.");
    }
  }
  for (const site of data.sites) {
    if (site.ownerId !== OWNER_IDS.FOUNDRY || ![1, 2, 3].includes(site.phase) ||
        site.prerequisitePhase !== site.phase - 1 || site.fallback !== "WAIT_FOR_CLEAR_SITE" ||
        !Number.isInteger(site.anchor?.x) || !Number.isInteger(site.anchor?.y)) {
      throw new Error(`Foundry site metadata is invalid: ${site.id}.`);
    }
    positiveInteger(site.footprint?.width, `${site.id} footprint width`);
    positiveInteger(site.footprint?.height, `${site.id} footprint height`);
    positiveInteger(site.constructionDurationTicks, `${site.id} construction duration`);
    if (!siteTiles(site).every((tile) => territoryContains(data.territory, tile))) {
      throw new Error(`Foundry site lies outside authored territory: ${site.id}.`);
    }
  }
  if (data.tradeReady?.storageSiteId !== "foundry-storage" ||
      data.tradeReady.resourceId !== "metal-plates" || data.tradeReady.requiredQuantity !== 3) {
    throw new Error("Foundry trade-ready threshold must be 3 Metal Plates in Foundry Storage.");
  }
  return clone(data);
}

function timingFor(config, timingMode) {
  const timing = config.timingModes.find((entry) => entry.id === timingMode);
  if (!timing) throw new Error(`Unknown Foundry timing mode: ${timingMode}.`);
  return timing;
}

function phaseDefinition(config, phase) {
  return config.phaseDefinitions.find((entry) => entry.phase === phase);
}

function eventId(sequence) {
  return `foundry-event-${String(sequence).padStart(3, "0")}`;
}

function structureId(sequence) {
  return `foundry-structure-${String(sequence).padStart(3, "0")}`;
}

function appendEvent(state, tick, type, siteId = null, relevantStructureId = null) {
  if (!type || state.eventLog.some((event) => event.type === type)) return state;
  const event = {
    id: eventId(state.nextEventSequence),
    tick,
    factionId: OWNER_IDS.FOUNDRY,
    type,
    structureId: relevantStructureId,
    siteId
  };
  return {
    ...state,
    eventLog: [...state.eventLog, event],
    nextEventSequence: state.nextEventSequence + 1
  };
}

function recalculatePower(state) {
  const activeSites = state.sites.filter((site) => site.status === FOUNDRY_SITE_STATES.ACTIVE);
  const totalDemand = state.config.baseEconomy.power.demand +
    activeSites.reduce((total, site) => total + site.powerDemand, 0);
  const totalSupply = state.config.baseEconomy.power.supply;
  let remaining = totalSupply;
  const assignments = activeSites
    .filter((site) => site.powerDemand > 0)
    .sort((first, second) => first.structureId.localeCompare(second.structureId))
    .map((site) => {
      const allocatedDemand = site.powerDemand <= remaining ? site.powerDemand : 0;
      remaining -= allocatedDemand;
      return {
        ownerId: OWNER_IDS.FOUNDRY,
        structureId: site.structureId,
        demand: site.powerDemand,
        allocatedDemand,
        status: allocatedDemand === site.powerDemand ? "POWERED" : "UNPOWERED"
      };
    });
  return {
    ...state,
    power: {
      ownerId: OWNER_IDS.FOUNDRY,
      totalSupply,
      totalDemand,
      allocatedDemand: totalSupply - remaining,
      remainingSupply: remaining,
      assignments
    }
  };
}

export function createFoundryState(data, options = {}) {
  const config = normalizeFoundryData(data);
  const timingMode = options.timingMode ?? config.defaultTimingMode;
  timingFor(config, timingMode);
  return {
    ownerIds: [...config.ownerIds],
    factionId: OWNER_IDS.FOUNDRY,
    timingMode,
    tick: 0,
    phase: 0,
    phaseId: phaseDefinition(config, 0).id,
    tradeReady: false,
    territory: clone(config.territory),
    stockpile: {
      ownerId: OWNER_IDS.FOUNDRY,
      capacity: config.baseEconomy.initialStockpile.capacity,
      quantities: clone(config.baseEconomy.initialStockpile.quantities)
    },
    sites: config.sites.map((site) => ({
      ...clone(site),
      status: FOUNDRY_SITE_STATES.RESERVED,
      startedTick: null,
      completesTick: null,
      completedTick: null,
      structureId: null
    })),
    structures: [],
    power: {
      ownerId: OWNER_IDS.FOUNDRY,
      totalSupply: config.baseEconomy.power.supply,
      totalDemand: config.baseEconomy.power.demand,
      allocatedDemand: 0,
      remainingSupply: config.baseEconomy.power.supply,
      assignments: []
    },
    eventLog: [],
    nextEventSequence: 1,
    nextStructureSequence: 1,
    nextItemSequence: 1,
    config
  };
}

function triggerForPhase(timing, phase) {
  return timing[`phase${phase}Tick`];
}

function beginEligibleSites(state, phase, triggerTick, currentTick, siteAvailability) {
  let nextStructureSequence = state.nextStructureSequence;
  const sites = state.sites.map((site) => {
    if (site.phase !== phase || ![FOUNDRY_SITE_STATES.RESERVED, FOUNDRY_SITE_STATES.BLOCKED].includes(site.status)) {
      return site;
    }
    if (siteAvailability[site.id] === false) return { ...site, status: FOUNDRY_SITE_STATES.BLOCKED };
    const duration = timingFor(state.config, state.timingMode).constructionDurationOverrideTicks ??
      site.constructionDurationTicks;
    const startedTick = site.status === FOUNDRY_SITE_STATES.BLOCKED ? currentTick : triggerTick;
    const next = {
      ...site,
      status: FOUNDRY_SITE_STATES.CONSTRUCTING,
      startedTick,
      completesTick: startedTick + duration,
      structureId: structureId(nextStructureSequence)
    };
    nextStructureSequence += 1;
    return next;
  });
  return { ...state, sites, nextStructureSequence };
}

function completeEligibleSites(state, tick) {
  let next = state;
  const completedStructures = [];
  const sites = next.sites.map((site) => {
    if (site.status !== FOUNDRY_SITE_STATES.CONSTRUCTING || site.completesTick > tick) return site;
    const active = { ...site, status: FOUNDRY_SITE_STATES.ACTIVE, completedTick: site.completesTick };
    completedStructures.push({
      id: site.structureId,
      ownerId: OWNER_IDS.FOUNDRY,
      siteId: site.id,
      buildingType: site.buildingType,
      anchor: clone(site.anchor),
      footprint: clone(site.footprint),
      direction: site.direction,
      activatedTick: site.completesTick
    });
    return active;
  });
  if (completedStructures.length > 0) {
    const existingIds = new Set(next.structures.map((structure) => structure.id));
    next = {
      ...next,
      sites,
      structures: [
        ...next.structures,
        ...completedStructures.filter((structure) => !existingIds.has(structure.id))
      ].sort((first, second) => first.id.localeCompare(second.id))
    };
  } else {
    next = { ...next, sites };
  }
  const annex = next.sites.find((site) => site.id === "foundry-export-annex");
  if (annex?.status === FOUNDRY_SITE_STATES.ACTIVE) {
    next = appendEvent(
      next,
      annex.completedTick,
      FOUNDRY_EVENT_TYPES.ANNEX_COMPLETED,
      annex.id,
      annex.structureId
    );
  }
  return recalculatePower(next);
}

export function advanceFoundryTick(state, input) {
  const tick = input?.tick;
  if (!Number.isInteger(tick) || tick < state.tick) {
    throw new Error("Foundry tick must be a monotonic non-negative integer.");
  }
  const storageQuantity = input.storageQuantity ?? 0;
  if (!Number.isInteger(storageQuantity) || storageQuantity < 0) {
    throw new Error("Foundry Storage quantity must be a non-negative integer.");
  }
  const siteAvailability = input.siteAvailability ?? {};
  const timing = timingFor(state.config, state.timingMode);
  let next = clone(state);
  if (tick > 0) next = appendEvent(next, 1, FOUNDRY_EVENT_TYPES.CORE_ONLINE);
  for (const phase of [1, 2, 3]) {
    const triggerTick = triggerForPhase(timing, phase);
    if (tick >= triggerTick) {
      if (next.phase < phase) {
        next.phase = phase;
        next.phaseId = phaseDefinition(next.config, phase).id;
        next = appendEvent(next, triggerTick, phaseDefinition(next.config, phase).eventType);
      }
      next = beginEligibleSites(next, phase, triggerTick, tick, siteAvailability);
    }
  }
  next = completeEligibleSites(next, tick);
  const storage = next.sites.find((site) => site.id === next.config.tradeReady.storageSiteId);
  if (!next.tradeReady && next.phase >= 3 && storage?.status === FOUNDRY_SITE_STATES.ACTIVE &&
      tick >= timing.phase4MinimumTick && storageQuantity >= next.config.tradeReady.requiredQuantity) {
    next.phase = 4;
    next.phaseId = phaseDefinition(next.config, 4).id;
    next.tradeReady = true;
    next = appendEvent(next, tick, FOUNDRY_EVENT_TYPES.TRADE_READY, storage.id, storage.structureId);
  }
  next.tick = tick;
  return next;
}

export function resetFoundryState(state) {
  return createFoundryState(state.config, { timingMode: state.timingMode });
}

export function foundryTerritoryAt(stateOrData, tile) {
  const territory = stateOrData.territory ?? normalizeFoundryData(stateOrData).territory;
  return territoryContains(territory, tile) ? {
    territoryId: territory.id,
    ownerId: OWNER_IDS.FOUNDRY,
    message: territory.placementMessage
  } : null;
}

export function foundrySiteProgress(site, tick) {
  if (site.status === FOUNDRY_SITE_STATES.ACTIVE) return { elapsedTicks: site.completesTick - site.startedTick, totalTicks: site.completesTick - site.startedTick };
  if (site.status !== FOUNDRY_SITE_STATES.CONSTRUCTING) return { elapsedTicks: 0, totalTicks: 0 };
  const totalTicks = site.completesTick - site.startedTick;
  return { elapsedTicks: Math.max(0, Math.min(totalTicks, tick - site.startedTick)), totalTicks };
}

export function applyFoundryReviewCase(foundryData, reviewData, caseId = null) {
  const cases = reviewData?.scenarios ?? reviewData?.cases;
  exactIds(cases?.map((entry) => entry.id), REQUIRED_REVIEW_IDS, "Foundry review cases");
  const requestedId = caseId ?? reviewData.defaultScenarioId ?? reviewData.defaultCaseId;
  const reviewCase = cases.find((entry) => entry.id === requestedId);
  if (!reviewCase) throw new Error(`Unknown Foundry review case: ${requestedId}.`);
  let state = createFoundryState(foundryData, { timingMode: reviewCase.timingMode });
  state = advanceFoundryTick(state, {
    tick: reviewCase.targetTick,
    storageQuantity: reviewCase.storageQuantity
  });
  return {
    ...state,
    review: {
      active: true,
      caseId: reviewCase.id,
      paused: reviewCase.paused,
      simulationSeed: clone(reviewCase.simulationSeed ?? null)
    }
  };
}
