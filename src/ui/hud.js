import { inspectTile } from "../world/hit-testing.js";
import { formatSelectionInfo } from "./selection-info.js";
import { drawBitmapText } from "./bitmap-text.js";
import { drawBuildMenu } from "./build-menu.js";
import { formatSimulationElapsed, simulationControlLabels } from "./simulation-controls.js";
import { warningBadgeFrame } from "../rendering/warning-rendering.js";

function threeDigits(value) {
  return String(value).padStart(3, "0");
}

export function createResourceHudReadout(placementWorld) {
  if (!placementWorld?.economy?.resources) return { resources: [], power: null };
  const quantityById = new Map(placementWorld.resources.map((entry) => [entry.id, entry.quantity]));
  return {
    resources: placementWorld.economy.resources.map((resource) => ({
      id: resource.id,
      label: resource.hudLabel,
      iconAsset: resource.iconAsset,
      value: threeDigits(quantityById.get(resource.id) ?? 0)
    })),
    power: {
      label: "POWER",
      iconAsset: "power",
      value: `${placementWorld.power.allocatedDemand}/${placementWorld.power.totalSupply}`
    }
  };
}

function drawResources(context, assets, placementWorld, objective = null) {
  const readout = createResourceHudReadout(placementWorld);
  if (objective?.text) {
    drawBitmapText(context, assets, `OBJECTIVE: ${objective.text}`, 24, 216);
  }
  readout.resources.forEach((resource, index) => {
    const x = 24 + index * 68;
    if (!objective?.text) drawBitmapText(context, assets, resource.label, x, 216);
    context.drawImage(assets[resource.iconAsset], x, 232);
    drawBitmapText(context, assets, resource.value, x + 15, 233);
  });
  if (!readout.power) return;
  const powerX = 296;
  if (!objective?.text) drawBitmapText(context, assets, readout.power.label, powerX, 216);
  context.drawImage(assets[readout.power.iconAsset], powerX, 232);
  drawBitmapText(context, assets, readout.power.value, powerX + 15, 233);
}

function drawSelection(context, assets, scene, viewState, placementWorld) {
  const info = inspectTile(scene, viewState.selectedTile, placementWorld);
  const lines = formatSelectionInfo(info, placementWorld);
  if (!lines) return false;
  lines.forEach((line, index) => drawBitmapText(context, assets, line, 24, 216 + index * 13));
  const selectedOwner = String(info?.building?.ownerId ?? info?.building?.owner ?? "").toUpperCase();
  if (placementWorld?.trade && (selectedOwner === "FOUNDRY" || info?.building?.buildingType === "trade-station")) {
    context.drawImage(assets.standing, 334, 232);
    drawBitmapText(context, assets, String(placementWorld.trade.summary?.standing ?? 0).padStart(2, "0"), 348, 233);
  }
  return true;
}

const FOUNDRY_NOTIFICATION_TEXT = Object.freeze({
  FOUNDRY_CORE_ONLINE: "FOUNDRY CORE ONLINE",
  FOUNDRY_EXTRACTION_STARTED: "FOUNDRY EXPANSION DETECTED",
  FOUNDRY_PROCESSING_STARTED: "PROCESSING LINE ONLINE",
  FOUNDRY_ANNEX_COMPLETED: "EXPORT YARD ACTIVE",
  FOUNDRY_TRADE_READY: "TRADE CHANNEL AVAILABLE"
});

const TRADE_NOTIFICATION_TEXT = Object.freeze({
  TRADE_OFFER_AVAILABLE: "FIXED CONTRACT AVAILABLE",
  TRADE_CONTRACT_ACCEPTED: "CONTRACT ACCEPTED",
  TRADE_CARGO_DISPATCHED: "FOUR PLATES DISPATCHED",
  TRADE_CONTRACT_COMPLETED: "TRADE COMPLETE  +2 CIRCUITS"
});

const RESEARCH_NOTIFICATION_TEXT = Object.freeze({
  MERIDIAN_ANOMALY_DETECTED: ["NOISY HIGH-ALT RETURN", "SOURCE UNRESOLVED"]
});

const WARNING_NOTIFICATION_TEXT = Object.freeze({
  WARNING_SENSOR_PULSE: ["RESEARCH DIRECTORATE", "PULSE RATE INCREASING"],
  WARNING_SKY_SHIFT: ["CONFLICTING REPORTS", "SKY NOISE / OUTPUT STEADY"],
  WARNING_SHADOW_PASS: ["RESEARCH DIRECTORATE", "MOVING SHADOW / ALT UNKNOWN"],
  WARNING_SIGNAL_BREAKUP: ["DUAL CHANNEL WARNING", "SENSOR FAULT / TRACE LOST"]
});

const FINALE_NOTIFICATION_TEXT = Object.freeze({
  ASTEROID_VISIBLE: ["SKY OBJECT", "CLOSING"],
  INCOMING_CONFIRMED: ["MERIDIAN CONFIRMS", "INCOMING OBJECT"],
  SYSTEM_FAILURE: ["GRID FAILURE", "LOAD UNSTABLE"],
  NEAR_IMPACT: ["IMPACT", "IMMINENT"],
  IMPACT: ["CHANNEL LOST", "NO RESPONSE"],
  DESTROYED: ["SIGNAL LOST", "07:52"]
});

function foundryState(placementWorld) {
  return placementWorld?.factions?.FOUNDRY ?? placementWorld?.factions?.foundry ??
    placementWorld?.foundry ?? placementWorld?.foundryState ?? null;
}

function eventEntries(value) {
  if (Array.isArray(value)) return value;
  if (Array.isArray(value?.entries)) return value.entries;
  if (Array.isArray(value?.events)) return value.events;
  return [];
}

function normalizedEventType(event) {
  return String(event?.eventType ?? event?.type ?? "")
    .trim().toUpperCase().replaceAll(/[^A-Z0-9]+/g, "_");
}

function eventTick(event) {
  const value = event?.simulationTick ?? event?.tick ?? event?.occurredAtTick;
  return Number.isInteger(value) ? value : null;
}

export function currentFoundryNotification(placementWorld, durationTicks = 40) {
  const faction = foundryState(placementWorld);
  const events = [
    ...eventEntries(faction?.eventLog),
    ...eventEntries(faction?.events),
    ...eventEntries(placementWorld?.factionEventLog),
    ...eventEntries(placementWorld?.factionEvents)
  ];
  const currentTick = placementWorld?.clock?.tick ?? 0;
  const candidates = events.filter((event) => {
    const factionId = String(event.factionId ?? event.ownerId ?? "FOUNDRY").toUpperCase();
    const tick = eventTick(event);
    return factionId === "FOUNDRY" && tick !== null && tick <= currentTick &&
      currentTick - tick < durationTicks && FOUNDRY_NOTIFICATION_TEXT[normalizedEventType(event)];
  }).sort((first, second) => {
    const tickDifference = eventTick(second) - eventTick(first);
    if (tickDifference !== 0) return tickDifference;
    return String(second.id ?? second.eventId ?? "").localeCompare(String(first.id ?? first.eventId ?? ""));
  });
  const event = candidates[0];
  return event ? {
    event,
    eventType: normalizedEventType(event),
    text: FOUNDRY_NOTIFICATION_TEXT[normalizedEventType(event)]
  } : null;
}

function drawFoundryNotification(context, assets, placementWorld) {
  const notification = currentFoundryNotification(placementWorld);
  if (!notification) return false;
  drawBitmapText(context, assets, "FOUNDRY SIGNAL", 24, 216);
  drawBitmapText(context, assets, notification.text, 24, 232);
  return true;
}

export function currentTradeNotification(placementWorld, durationTicks = 40) {
  const currentTick = placementWorld?.clock?.tick ?? 0;
  const candidates = eventEntries(placementWorld?.trade?.eventLog)
    .filter((event) => {
      const tick = eventTick(event);
      return tick !== null && tick <= currentTick && currentTick - tick < durationTicks &&
        TRADE_NOTIFICATION_TEXT[normalizedEventType(event)];
    })
    .sort((first, second) => eventTick(second) - eventTick(first) ||
      String(second.id ?? "").localeCompare(String(first.id ?? "")));
  const event = candidates[0];
  return event ? {
    event,
    eventType: normalizedEventType(event),
    text: TRADE_NOTIFICATION_TEXT[normalizedEventType(event)]
  } : null;
}

function drawTradeNotification(context, assets, placementWorld) {
  const notification = currentTradeNotification(placementWorld);
  if (!notification) return false;
  drawBitmapText(context, assets, "FOUNDRY CONTRACT", 24, 216);
  drawBitmapText(context, assets, notification.text, 24, 232);
  return true;
}

export function currentResearchNotification(placementWorld, durationTicks = 80) {
  const currentTick = placementWorld?.clock?.tick ?? 0;
  const candidates = eventEntries(placementWorld?.research?.eventLog)
    .filter((event) => {
      const tick = eventTick(event);
      return tick !== null && tick <= currentTick && currentTick - tick < durationTicks &&
        RESEARCH_NOTIFICATION_TEXT[normalizedEventType(event)];
    })
    .sort((first, second) => eventTick(second) - eventTick(first) ||
      String(second.id ?? "").localeCompare(String(first.id ?? "")));
  const event = candidates[0];
  return event ? {
    event,
    eventType: normalizedEventType(event),
    lines: RESEARCH_NOTIFICATION_TEXT[normalizedEventType(event)]
  } : null;
}

function drawResearchNotification(context, assets, placementWorld) {
  const notification = currentResearchNotification(placementWorld);
  if (!notification) return false;
  context.drawImage(assets.researchScientist, 32, 0, 32, 32, 24, 215, 32, 32);
  drawBitmapText(context, assets, "RESEARCH DIRECTORATE", 62, 215);
  drawBitmapText(context, assets, notification.lines[0], 62, 228);
  drawBitmapText(context, assets, notification.lines[1], 62, 241);
  context.drawImage(assets.researchTelemetry, 24, 0, 12, 12, 338, 229, 12, 12);
  return true;
}

export function currentWarningNotification(placementWorld, durationTicks = 80) {
  const currentTick = placementWorld?.clock?.tick ?? 0;
  const candidates = eventEntries(placementWorld?.warnings?.eventLog)
    .filter((event) => {
      const tick = eventTick(event);
      return tick !== null && tick <= currentTick && currentTick - tick < durationTicks &&
        WARNING_NOTIFICATION_TEXT[normalizedEventType(event)];
    })
    .sort((first, second) => eventTick(second) - eventTick(first) ||
      String(second.id ?? "").localeCompare(String(first.id ?? "")));
  const event = candidates[0];
  return event ? {
    event,
    eventType: normalizedEventType(event),
    lines: WARNING_NOTIFICATION_TEXT[normalizedEventType(event)]
  } : null;
}

function drawWarningNotification(context, assets, placementWorld) {
  const notification = currentWarningNotification(placementWorld);
  if (!notification) return false;
  const frame = warningBadgeFrame(placementWorld);
  context.drawImage(assets.warningSignals, frame * 12, 0, 12, 12, 24, 216, 12, 12);
  drawBitmapText(context, assets, notification.lines[0], 42, 215);
  drawBitmapText(context, assets, notification.lines[1], 42, 231);
  return true;
}

export function currentFinaleNotification(placementWorld) {
  const stage = placementWorld?.finale?.currentStageId ?? placementWorld?.finale?.stage ?? null;
  const lines = FINALE_NOTIFICATION_TEXT[stage];
  if (!lines) return null;
  const events = eventEntries(placementWorld?.finale?.eventLog);
  return { event: events.at(-1) ?? null, lines };
}

function drawFinaleNotification(context, assets, placementWorld) {
  const notification = currentFinaleNotification(placementWorld);
  if (!notification) return false;
  context.drawImage(assets.warningSignals, 36, 0, 12, 12, 24, 216, 12, 12);
  drawBitmapText(context, assets, notification.lines[0], 42, 215);
  drawBitmapText(context, assets, notification.lines[1], 42, 231);
  return true;
}

function drawOptions(context, assets, optionsState) {
  drawBitmapText(context, assets, "OPTIONS", 24, 214);
  drawBitmapText(context, assets, "O CLOSE", 454, 214, "right");
  drawBitmapText(context, assets, "1 MUSIC", 24, 228);
  drawBitmapText(context, assets, threeDigits(optionsState.musicVolume), 24, 241);
  drawBitmapText(context, assets, "2 SFX", 128, 228);
  drawBitmapText(context, assets, threeDigits(optionsState.sfxVolume), 128, 241);
  const flash = optionsState.reducedFlash ? "LOW" : "FULL";
  const motion = optionsState.reducedMotion ? "LOW" : "FULL";
  drawBitmapText(context, assets, "3 FLASH", 232, 228);
  drawBitmapText(context, assets, flash, 232, 241);
  drawBitmapText(context, assets, "4 MOTION", 344, 228);
  drawBitmapText(context, assets, motion, 344, 241);
}

export function drawSimulationHud(context, assets, scene, clock, placementWorld = null) {
  const labels = simulationControlLabels(clock);
  drawBitmapText(context, assets, labels.pause, 373, 213);
  drawBitmapText(context, assets, labels.speed1, 392, 213);
  drawBitmapText(context, assets, labels.speed2, 418, 213);

  const warningFrame = warningBadgeFrame(placementWorld);
  if (placementWorld?.warnings?.status && placementWorld.warnings.status !== "CALM") {
    context.drawImage(assets.warningSignals, warningFrame * 12, 0, 12, 12, 374, 228, 12, 12);
  } else {
    context.drawImage(assets.warning, 374, 228);
  }
  drawBitmapText(context, assets, "TRACE", 389, 230);
  const runLabel = scene.run ?? "RUN 01";
  drawBitmapText(context, assets, runLabel, 454, 230, "right");
  drawBitmapText(context, assets, "TIME", 374, 242);
  drawBitmapText(context, assets, formatSimulationElapsed(clock), 454, 242, "right");
}

export function drawHud(
  context,
  assets,
  scene,
  viewState,
  placementCatalog = null,
  placementPresentation = null,
  placementWorld = null,
  optionsState = null,
  objective = null
) {
  context.drawImage(assets.hudSeparator, 16, 208);
  const optionsOpen = optionsState?.panelOpen === true;
  const buildMenuOpen = !optionsOpen && placementCatalog && placementPresentation ?
    drawBuildMenu(context, assets, placementCatalog, placementPresentation) : false;
  if (optionsOpen) {
    drawOptions(context, assets, optionsState);
  } else if (!buildMenuOpen) {
    const finaleVisible = drawFinaleNotification(context, assets, placementWorld);
    if (!finaleVisible && !drawWarningNotification(context, assets, placementWorld)) {
      const selectionVisible = drawSelection(context, assets, scene, viewState, placementWorld);
      if (!selectionVisible && !drawResearchNotification(context, assets, placementWorld) &&
          !drawTradeNotification(context, assets, placementWorld) &&
          !drawFoundryNotification(context, assets, placementWorld)) {
        drawResources(context, assets, placementWorld, objective);
      }
    }
  }
  if (!buildMenuOpen && !optionsOpen) drawBitmapText(context, assets, "B", 358, 216);
  if (!optionsOpen) {
    drawSimulationHud(context, assets, scene, placementWorld?.clock ?? null, placementWorld);
    drawBitmapText(context, assets, "O", 454, 213, "right");
  }
}

export function drawMapLabel(context, assets, value, x, y) {
  drawBitmapText(context, assets, value, x, y, "center");
}
