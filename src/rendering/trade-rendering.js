import { TRADE_STATUSES } from "../simulation/trade.js";
import { activeTradeStation } from "../simulation/trade-world.js";
import { worldTileToScreen } from "../view/camera.js";

const STATION_FRAME_WIDTH = 32;
const STATION_FRAME_HEIGHT = 32;
const PACKET_FRAME_SIZE = 8;

function cargoQuantity(station) {
  return station?.machineState?.inventories?.cargo?.entries
    ?.find((entry) => entry.resourceId === "metal-plates")?.quantity ?? 0;
}

export function tradeStationFrame(world, station) {
  const status = world?.trade?.status ?? TRADE_STATUSES.LOCKED;
  if (status === TRADE_STATUSES.COMPLETED) return 4;
  if (status === TRADE_STATUSES.IN_TRANSIT) return 3;
  if (status === TRADE_STATUSES.LOADING) {
    const quantity = cargoQuantity(station);
    if (quantity >= (world.trade?.contract?.requiredCargo?.quantity ?? 4)) return 3;
    return quantity > 0 ? 2 : 1;
  }
  return status === TRADE_STATUSES.OFFER_AVAILABLE ? 1 : 0;
}

export function drawTradeStation(context, assets, position, station, world) {
  if (!assets.tradeStation) return false;
  const frame = tradeStationFrame(world, station);
  context.drawImage(
    assets.tradeStation,
    frame * STATION_FRAME_WIDTH,
    0,
    STATION_FRAME_WIDTH,
    STATION_FRAME_HEIGHT,
    Math.trunc(position.x),
    Math.trunc(position.y),
    STATION_FRAME_WIDTH,
    STATION_FRAME_HEIGHT
  );
  return true;
}

function foundryPacketTarget(world) {
  const structures = [...(world?.authoredStructures ?? []), ...(world?.placements ?? [])];
  return structures.find((entry) => entry.siteId === "foundry-export-annex")?.anchor ??
    { x: 30, y: 13 };
}

export function tradePacketScreenState(scene, viewState, world) {
  if (world?.trade?.status !== TRADE_STATUSES.IN_TRANSIT) return null;
  const station = activeTradeStation(world);
  if (!station) return null;
  const duration = world.trade.summary?.packetDurationTicks ?? world.trade.contract.packetDurationTicks;
  const progress = world.trade.summary?.packetProgressTicks ?? 0;
  if (!Number.isInteger(duration) || duration <= 0) return null;
  const source = worldTileToScreen({
    x: station.anchor.x + 1,
    y: station.anchor.y + 1
  }, viewState.camera, scene.viewport);
  const targetAnchor = foundryPacketTarget(world);
  const target = worldTileToScreen({
    x: targetAnchor.x + 1,
    y: targetAnchor.y + 1
  }, viewState.camera, scene.viewport);
  const ratio = Math.max(0, Math.min(1, progress / duration));
  return {
    x: Math.round(source.x + (target.x - source.x) * ratio - PACKET_FRAME_SIZE / 2),
    y: Math.round(source.y + (target.y - source.y) * ratio - PACKET_FRAME_SIZE / 2),
    frame: Math.min(3, Math.floor(ratio * 4)),
    progressTicks: progress,
    durationTicks: duration
  };
}

export function drawTradePacket(context, assets, scene, viewState, world) {
  const packet = tradePacketScreenState(scene, viewState, world);
  if (!packet || !assets.tradePacket) return false;
  context.drawImage(
    assets.tradePacket,
    packet.frame * PACKET_FRAME_SIZE,
    0,
    PACKET_FRAME_SIZE,
    PACKET_FRAME_SIZE,
    packet.x,
    packet.y,
    PACKET_FRAME_SIZE,
    PACKET_FRAME_SIZE
  );
  return true;
}
