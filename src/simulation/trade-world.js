import { inventoryQuantity, removeInventory } from "./inventory.js";
import { recordLogisticsExternalRemoval } from "./logistics.js";
import { OWNER_IDS, ownerIdOf } from "./owners.js";
import { synchronizeProductionStructures } from "./production.js";
import {
  TRADE_STATUSES,
  acceptTradeContract,
  advanceTradeContract,
  createTradeState,
  resetTradeState,
  synchronizeTradeOffer
} from "./trade.js";

function allFoundryEvents(world) {
  const log = world.foundry?.eventLog;
  return Array.isArray(log) ? log : Array.isArray(log?.entries) ? log.entries : [];
}

function playerTradeStations(world) {
  return world.placements
    .filter((structure) => structure.buildingType === "trade-station" &&
      ownerIdOf(structure) === OWNER_IDS.PLAYER)
    .sort((first, second) => String(first.id).localeCompare(String(second.id)));
}

export function activeTradeStation(world) {
  return playerTradeStations(world)[0] ?? null;
}

function stationCargoSnapshot(station) {
  const cargo = station?.machineState?.inventories?.cargo;
  if (!station || !cargo) return null;
  return {
    stationId: station.id,
    ownerId: ownerIdOf(station),
    resourceId: "metal-plates",
    quantity: inventoryQuantity(cargo, "metal-plates")
  };
}

function ledgerView(world) {
  return {
    initialResources: world.initialResources,
    resources: world.resources,
    transactions: world.transactions,
    nextTransactionSequence: world.nextTransactionSequence
  };
}

function mergeLedger(world, ledger) {
  if (!ledger) return world;
  return {
    ...world,
    initialResources: ledger.initialResources,
    resources: ledger.resources,
    transactions: ledger.transactions,
    nextTransactionSequence: ledger.nextTransactionSequence
  };
}

function replaceStationCargo(world, stationId, inventory) {
  const placements = world.placements.map((structure) => structure.id === stationId ? {
    ...structure,
    machineState: {
      ...structure.machineState,
      inventories: {
        ...structure.machineState.inventories,
        cargo: inventory
      }
    }
  } : structure);
  return {
    ...world,
    placements: synchronizeProductionStructures(
      placements,
      world.powerByOwner ?? world.power,
      world.production
    )
  };
}

function applyRemovalIntent(world, intent) {
  const station = playerTradeStations(world).find((candidate) => candidate.id === intent.stationId) ?? null;
  const cargo = station?.machineState?.inventories?.cargo;
  if (!station || !cargo || ownerIdOf(station) !== intent.ownerId) {
    return {
      world,
      result: {
        ok: false,
        intentId: intent.id,
        stationId: intent.stationId,
        ownerId: intent.ownerId,
        resourceId: intent.resourceId,
        removedQuantity: 0
      }
    };
  }
  const removal = removeInventory(cargo, intent.resourceId, intent.quantity);
  if (!removal.ok) {
    return {
      world,
      result: {
        ok: false,
        intentId: intent.id,
        stationId: intent.stationId,
        ownerId: intent.ownerId,
        resourceId: intent.resourceId,
        removedQuantity: 0
      }
    };
  }
  let nextWorld = replaceStationCargo(world, station.id, removal.inventory);
  nextWorld = recordLogisticsExternalRemoval(nextWorld, {
    ownerId: intent.ownerId,
    resourceId: intent.resourceId,
    quantity: intent.quantity
  });
  return {
    world: nextWorld,
    result: {
      ok: true,
      intentId: intent.id,
      stationId: intent.stationId,
      ownerId: intent.ownerId,
      resourceId: intent.resourceId,
      removedQuantity: intent.quantity
    }
  };
}

function tradeSummary(world) {
  const station = activeTradeStation(world);
  const cargo = stationCargoSnapshot(station);
  const trade = world.trade;
  const packetProgressTicks = trade.status === TRADE_STATUSES.IN_TRANSIT ?
    Math.max(0, Math.min(
      trade.contract.packetDurationTicks,
      (world.clock?.tick ?? trade.dispatchedTick) - trade.dispatchedTick
    )) : trade.status === TRADE_STATUSES.COMPLETED ? trade.contract.packetDurationTicks : 0;
  return {
    contractId: trade.contract.id,
    status: trade.status,
    stationId: station?.id ?? null,
    cargoQuantity: cargo?.quantity ?? 0,
    cargoRequired: trade.contract.requiredCargo.quantity,
    rewardQuantity: trade.contract.reward.quantity,
    standing: trade.standingByFaction[trade.contract.factionId],
    packetProgressTicks,
    packetDurationTicks: trade.contract.packetDurationTicks
  };
}

export function synchronizeTradeWorld(world) {
  if (!world.trade) return world;
  const offered = synchronizeTradeOffer(
    world.trade,
    allFoundryEvents(world),
    world.clock?.tick ?? 0
  );
  const nextWorld = offered.changed ? { ...world, trade: offered.state } : world;
  return {
    ...nextWorld,
    trade: {
      ...nextWorld.trade,
      summary: tradeSummary(nextWorld)
    }
  };
}

export function createTradeWorld(world, tradeData) {
  if (!tradeData) return world;
  return synchronizeTradeWorld({ ...world, trade: createTradeState(tradeData) });
}

export function acceptTradeWorldContract(world) {
  if (!world.trade) {
    return { ok: false, changed: false, reason: "TRADE SYSTEM UNAVAILABLE", world, event: null };
  }
  const result = acceptTradeContract(world.trade, { tick: world.clock?.tick ?? 0 });
  const nextWorld = result.changed ? synchronizeTradeWorld({ ...world, trade: result.state }) : world;
  return { ...result, world: nextWorld };
}

export function advanceTradeWorldTick(world, tick) {
  if (!world.trade) return world;
  let nextWorld = synchronizeTradeWorld(world);
  let advanced = advanceTradeContract(nextWorld.trade, tick, {
    ledger: ledgerView(nextWorld),
    stationCargo: stationCargoSnapshot(activeTradeStation(nextWorld))
  });
  nextWorld = { ...mergeLedger(nextWorld, advanced.ledger), trade: advanced.state };

  if (advanced.removalIntent) {
    const applied = applyRemovalIntent(nextWorld, advanced.removalIntent);
    nextWorld = applied.world;
    advanced = advanceTradeContract(nextWorld.trade, tick, {
      ledger: ledgerView(nextWorld),
      removalResult: applied.result
    });
    nextWorld = { ...mergeLedger(nextWorld, advanced.ledger), trade: advanced.state };
  }

  return synchronizeTradeWorld(nextWorld);
}

export function resetTradeWorld(world) {
  if (!world.trade) return world;
  return synchronizeTradeWorld({ ...world, trade: resetTradeState(world.trade) });
}

export function tradePacketProgress(world) {
  return world.trade?.summary?.packetProgressTicks ?? 0;
}

export function tradeStationPlacementAvailable(world) {
  if (!world.trade) return true;
  return world.trade.status === TRADE_STATUSES.LOADING &&
    playerTradeStations(world).length === 0;
}
