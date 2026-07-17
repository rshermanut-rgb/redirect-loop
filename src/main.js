import { createBuildingPlacementInput } from "./input/building-placement-input.js";
import { createCanvasInput } from "./input/canvas-input.js";
import { createFinaleInput } from "./input/finale-input.js";
import { createOptionsInput } from "./input/options-input.js";
import { createReleaseShellInput } from "./input/release-shell-input.js";
import { createSimulationControlsInput } from "./input/simulation-controls-input.js";
import { createTradeInput } from "./input/trade-input.js";
import { createWarningAudioController } from "./audio/warning-audio.js";
import { createFinaleAudioController } from "./audio/finale-audio.js";
import { createCommunicationAudioController } from "./audio/communication-audio.js";
import { loadAssets } from "./rendering/assets.js";
import { renderScene } from "./rendering/renderer.js";
import { renderReleaseShell } from "./rendering/release-shell-rendering.js";
import {
  advanceSimulationFrame,
  confirmPlacement,
  createPlacementWorldState,
  resetSessionPlacements,
  setSimulationSpeed,
  toggleSimulationPause
} from "./simulation/building-placement.js";
import { finaleWorldGameplayStopped } from "./simulation/finale-world.js";
import { acceptTradeWorldContract } from "./simulation/trade-world.js";
import {
  auditLogisticsConservation,
  auditLogisticsConservationByOwner
} from "./simulation/logistics.js";
import { OWNER_IDS, ownerIdOf } from "./simulation/owners.js";
import { createPlacementPresentation, placementStatus } from "./view/placement-presentation.js";
import { createPlacementState, reducePlacementState } from "./view/placement-state.js";
import { createViewState, reduceViewState } from "./view/view-state.js";
import { createOptionsState, reduceOptionsState } from "./ui/options-state.js";
import {
  createReleaseShellState,
  reduceReleaseShellState,
  RELEASE_SCREENS
} from "./ui/release-shell-state.js";
import {
  createObjectiveState,
  currentObjective,
  toggleObjectiveVisibility,
  updateObjectiveState
} from "./ui/objectives.js";
import { inspectTile } from "./world/hit-testing.js";

const canvas = document.querySelector("#game");
const status = document.querySelector("#status");
const context = canvas.getContext("2d", { alpha: false });
const frameBuffer = document.createElement("canvas");
frameBuffer.width = canvas.width;
frameBuffer.height = canvas.height;
const frameContext = frameBuffer.getContext("2d", { alpha: false, willReadFrequently: true });
const captureBuffer = document.createElement("canvas");
captureBuffer.width = canvas.width;
captureBuffer.height = canvas.height;
const captureContext = captureBuffer.getContext("2d", { alpha: false });
context.imageSmoothingEnabled = false;
frameContext.imageSmoothingEnabled = false;
captureContext.imageSmoothingEnabled = false;

function renderFrame(
  assets,
  scene,
  viewState,
  placementCatalog,
  placementReviewState,
  placementWorld,
  placementState,
  optionsState,
  shellState,
  objectiveState,
  developmentOverlay,
  now
) {
  if (typeof frameContext.reset === "function") {
    frameContext.reset();
  } else {
    // Resetting either bitmap dimension is the standards-defined fallback that
    // clears accumulated transforms, clips, alpha, and compositing state.
    frameBuffer.width = canvas.width;
  }
  frameContext.imageSmoothingEnabled = false;
  const reviewCase = placementReviewState.reviewCase ?? null;
  const placementPresentation = reviewCase ? null : createPlacementPresentation({
    interaction: placementState,
    world: placementWorld,
    viewState,
    catalog: placementCatalog,
    feedbackVisible: !placementState.feedback || Math.floor(now / 70) % 2 === 0
  });
  renderScene(
    frameContext,
    assets,
    scene,
    viewState,
    placementCatalog,
    reviewCase,
    placementWorld,
    placementPresentation,
    optionsState,
    currentObjective(objectiveState),
    developmentOverlay
  );
  if (shellState.screen !== RELEASE_SCREENS.PLAYING) {
    renderReleaseShell(frameContext, assets, shellState, optionsState);
  }
  context.imageSmoothingEnabled = false;
  context.drawImage(frameBuffer, 0, 0);
}

function applyIntegerDisplayScale() {
  const scale = Math.max(1, Math.floor(Math.min(window.innerWidth / canvas.width, window.innerHeight / canvas.height)));
  canvas.style.width = `${canvas.width * scale}px`;
  canvas.style.height = `${canvas.height * scale}px`;
}

applyIntegerDisplayScale();
window.addEventListener("resize", applyIntegerDisplayScale);

try {
  const searchParams = new URLSearchParams(window.location.search);
  const releaseBuild = document.documentElement.dataset.build === "release";
  const developmentEnabled = !releaseBuild && searchParams.has("debug");
  const reviewModule = developmentEnabled ?
    await import("./development/" + "review-runtime.js") : null;
  const reviewRuntime = reviewModule?.reviewRuntime ?? Object.freeze({
    parse: () => ({ active: false, scenarioId: null }),
    get: () => null,
    reduce: (kind, state) => state,
    createWorld: (kind, world) => world,
    resetWorld: (kind, world) => world,
    createInput: () => null
  });
  const reviewCatalogs = reviewModule ? await reviewModule.loadReviewCatalogs() : Object.freeze({
    placement: {}, production: {}, logistics: {}, foundry: {}, trade: {}, research: {}, warnings: {}, finale: {}
  });
  const [
    assets,
    sceneResponse,
    placementResponse,
    economyResponse,
    productionResponse,
    logisticsResponse,
    foundryResponse,
    tradeResponse,
    researchResponse,
    warningsResponse,
    finaleResponse
  ] = await Promise.all([
    loadAssets(),
    fetch("data/demo-scene.json"),
    fetch("data/placement.json"),
    fetch("data/economy.json"),
    fetch("data/production.json"),
    fetch("data/logistics.json"),
    fetch("data/foundry.json"),
    fetch("data/trade.json"),
    fetch("data/research.json"),
    fetch("data/warnings.json"),
    fetch("data/finale.json")
  ]);
  if (!sceneResponse.ok) throw new Error(`Scene data failed: ${sceneResponse.status}`);
  if (!placementResponse.ok) throw new Error(`Placement data failed: ${placementResponse.status}`);
  if (!economyResponse.ok) throw new Error(`Economy data failed: ${economyResponse.status}`);
  if (!productionResponse.ok) throw new Error(`Production data failed: ${productionResponse.status}`);
  if (!logisticsResponse.ok) throw new Error(`Logistics data failed: ${logisticsResponse.status}`);
  if (!foundryResponse.ok) throw new Error(`Foundry data failed: ${foundryResponse.status}`);
  if (!tradeResponse.ok) throw new Error(`Trade data failed: ${tradeResponse.status}`);
  if (!researchResponse.ok) throw new Error(`Research data failed: ${researchResponse.status}`);
  if (!warningsResponse.ok) throw new Error(`Warnings data failed: ${warningsResponse.status}`);
  if (!finaleResponse.ok) throw new Error(`Finale data failed: ${finaleResponse.status}`);
  const scene = await sceneResponse.json();
  const placementCatalog = await placementResponse.json();
  const economy = await economyResponse.json();
  const production = await productionResponse.json();
  const placementReviewCatalog = reviewCatalogs.placement;
  const productionReviewCatalog = reviewCatalogs.production;
  const logistics = await logisticsResponse.json();
  const logisticsReviewCatalog = reviewCatalogs.logistics;
  const foundry = await foundryResponse.json();
  const foundryReviewCatalog = reviewCatalogs.foundry;
  const trade = await tradeResponse.json();
  const tradeReviewCatalog = reviewCatalogs.trade;
  const research = await researchResponse.json();
  const researchReviewCatalog = reviewCatalogs.research;
  const warnings = await warningsResponse.json();
  const warningsReviewCatalog = reviewCatalogs.warnings;
  const finale = await finaleResponse.json();
  const finaleReviewCatalog = reviewCatalogs.finale;
  const developmentResetEnabled = developmentEnabled;
  const finaleAcceptanceMode = developmentResetEnabled && searchParams.get("acceptance") === "finale";
  const foundryTimingMode = developmentEnabled && searchParams.get("foundryTiming") === "accelerated" ?
    "accelerated" : foundry.defaultTimingMode;
  let finaleReviewState = reviewRuntime.parse("finale", searchParams, finaleReviewCatalog);
  let warningsReviewState = reviewRuntime.parse("warnings", searchParams, warningsReviewCatalog);
  let researchReviewState = reviewRuntime.parse("research", searchParams, researchReviewCatalog);
  let tradeReviewState = reviewRuntime.parse("trade", searchParams, tradeReviewCatalog);
  let foundryReviewState = reviewRuntime.parse("foundry", searchParams, foundryReviewCatalog);
  let logisticsReviewState = reviewRuntime.parse("logistics", searchParams, logisticsReviewCatalog);
  let productionReviewState = reviewRuntime.parse("production", searchParams, productionReviewCatalog);
  let placementReviewState = reviewRuntime.parse("placement", searchParams, placementReviewCatalog);
  placementReviewState = {
    ...placementReviewState,
    reviewCase: reviewRuntime.get("placement", placementReviewCatalog, placementReviewState)
  };
  if (finaleReviewState.active) {
    warningsReviewState = { ...warningsReviewState, active: false };
    researchReviewState = { ...researchReviewState, active: false };
    tradeReviewState = { ...tradeReviewState, active: false };
    foundryReviewState = { ...foundryReviewState, active: false };
    logisticsReviewState = { ...logisticsReviewState, active: false };
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (warningsReviewState.active) {
    researchReviewState = { ...researchReviewState, active: false };
    tradeReviewState = { ...tradeReviewState, active: false };
    foundryReviewState = { ...foundryReviewState, active: false };
    logisticsReviewState = { ...logisticsReviewState, active: false };
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (researchReviewState.active) {
    tradeReviewState = { ...tradeReviewState, active: false };
    foundryReviewState = { ...foundryReviewState, active: false };
    logisticsReviewState = { ...logisticsReviewState, active: false };
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (tradeReviewState.active) {
    foundryReviewState = { ...foundryReviewState, active: false };
    logisticsReviewState = { ...logisticsReviewState, active: false };
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (foundryReviewState.active) {
    logisticsReviewState = { ...logisticsReviewState, active: false };
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (logisticsReviewState.active) {
    productionReviewState = { ...productionReviewState, active: false };
    placementReviewState = { ...placementReviewState, active: false };
  } else if (productionReviewState.active) {
    placementReviewState = { ...placementReviewState, active: false };
  }

  function createOrdinaryWorld() {
    return createPlacementWorldState(
      scene,
      placementCatalog.items,
      economy,
      production,
      logistics,
      foundry,
      {
        foundryTimingMode,
        tradeData: trade,
        researchData: research,
        warningsData: warnings,
        finaleData: finale
      }
    );
  }

  let viewState = createViewState(scene);
  let placementWorld = createOrdinaryWorld();
  if (finaleReviewState.active) {
    placementWorld = reviewRuntime.createWorld("finale",
      placementWorld,
      finaleReviewCatalog,
      finaleReviewState.scenarioId
    );
  } else if (finaleAcceptanceMode) {
    const seeded = reviewRuntime.createWorld("finale",
      placementWorld,
      finaleReviewCatalog,
      "asteroid-visible"
    );
    const { review: _review, ...finaleState } = seeded.finale;
    placementWorld = {
      ...seeded,
      clock: { ...seeded.clock, paused: false, accumulatorMicroseconds: 0 },
      finale: finaleState
    };
  } else if (warningsReviewState.active) {
    placementWorld = reviewRuntime.createWorld("warnings",
      placementWorld,
      warningsReviewCatalog,
      warningsReviewState.scenarioId
    );
  } else if (researchReviewState.active) {
    placementWorld = reviewRuntime.createWorld("research",
      placementWorld,
      researchReviewCatalog,
      researchReviewState.scenarioId
    );
  } else if (tradeReviewState.active) {
    placementWorld = reviewRuntime.createWorld("trade",
      placementWorld,
      tradeReviewCatalog,
      tradeReviewState.scenarioId
    );
  } else if (foundryReviewState.active) {
    placementWorld = reviewRuntime.createWorld("foundry",
      placementWorld,
      foundryReviewCatalog,
      foundryReviewState.scenarioId
    );
  } else if (logisticsReviewState.active) {
    placementWorld = reviewRuntime.createWorld("logistics",
      placementWorld,
      logisticsReviewCatalog,
      logisticsReviewState.scenarioId
    );
  } else if (productionReviewState.active) {
    placementWorld = reviewRuntime.createWorld("production",
      placementWorld,
      productionReviewCatalog,
      productionReviewState.scenarioId
    );
  }
  let placementState = createPlacementState();
  const initialFinaleReviewScenario = reviewRuntime.get("finale", finaleReviewCatalog, finaleReviewState);
  let optionsState = createOptionsState(initialFinaleReviewScenario?.presentationOverrides ?? {});
  const reviewAtLaunch = placementReviewState.active || productionReviewState.active ||
    logisticsReviewState.active || foundryReviewState.active || tradeReviewState.active ||
    researchReviewState.active || warningsReviewState.active || finaleReviewState.active;
  let shellState = createReleaseShellState({
    skipOpening: reviewAtLaunch || finaleAcceptanceMode
  });
  let objectiveState = createObjectiveState();
  const warningAudio = createWarningAudioController({
    musicVolume: optionsState.musicVolume,
    sfxVolume: optionsState.sfxVolume
  });
  const finaleAudio = createFinaleAudioController({
    musicVolume: optionsState.musicVolume,
    sfxVolume: optionsState.sfxVolume
  });
  const communicationAudio = createCommunicationAudioController({
    sfxVolume: optionsState.sfxVolume
  });
  let lastPlacementAttempt = null;
  let needsRender = true;
  let feedbackTimer = null;

  function productionReviewTarget() {
    const candidates = placementWorld.placements.filter((entry) => entry.buildingType !== "generator");
    return candidates.at(-1) ?? placementWorld.placements.at(-1) ?? null;
  }

  function selectProductionReviewTarget() {
    const target = productionReviewTarget();
    viewState = { ...viewState, selectedTile: target ? { ...target.anchor } : null };
  }

  function logisticsReviewTarget() {
    const conveyors = placementWorld.placements.filter((entry) => entry.buildingType === "conveyor");
    return conveyors.find((entry) => entry.machineState?.item) ?? conveyors[0] ??
      placementWorld.placements.find((entry) => entry.buildingType !== "generator") ??
      placementWorld.placements[0] ?? null;
  }

  function selectLogisticsReviewTarget() {
    const target = logisticsReviewTarget();
    viewState = { ...viewState, selectedTile: target ? { ...target.anchor } : null };
  }

  function foundryReviewTarget() {
    const structures = [...placementWorld.authoredStructures, ...placementWorld.placements]
      .filter((entry) => ownerIdOf(entry) === OWNER_IDS.FOUNDRY);
    const core = structures.find((entry) => entry.role === "CORE") ?? null;
    const scenarioId = foundryReviewState.scenarioId;
    const siteByScenario = {
      "phase-1-extraction": "foundry-extractor",
      "phase-2-processing": "foundry-smelter",
      "phase-3-annex": "foundry-export-annex",
      "storage-receiving-plates": "foundry-storage"
    };
    if (scenarioId === "ore-moving") {
      return structures.find((entry) => entry.machineState?.item) ??
        structures.find((entry) => entry.buildingType === "conveyor") ?? core;
    }
    const targetSiteId = siteByScenario[scenarioId];
    if (targetSiteId) return structures.find((entry) => entry.siteId === targetSiteId) ?? core;
    return core ?? structures[0] ?? null;
  }

  function selectFoundryReviewTarget() {
    const target = foundryReviewTarget();
    viewState = { ...viewState, selectedTile: target ? { ...target.anchor } : null };
  }

  function tradeReviewTarget() {
    const station = placementWorld.placements.find((entry) => entry.buildingType === "trade-station") ?? null;
    if (station) return station;
    const foundryStructures = [...placementWorld.authoredStructures, ...placementWorld.placements]
      .filter((entry) => ownerIdOf(entry) === OWNER_IDS.FOUNDRY);
    return foundryStructures.find((entry) => entry.role === "CORE") ?? foundryStructures[0] ?? null;
  }

  function selectTradeReviewTarget() {
    const target = tradeReviewTarget();
    viewState = { ...viewState, selectedTile: target ? { ...target.anchor } : null };
  }

  function researchReviewTarget() {
    return placementWorld.authoredStructures.find((entry) =>
      ownerIdOf(entry) === OWNER_IDS.MERIDIAN) ?? null;
  }

  function selectResearchReviewTarget() {
    const target = researchReviewTarget();
    viewState = { ...viewState, selectedTile: target ? { ...target.anchor } : null };
  }

  function selectWarningsReviewTarget() {
    selectResearchReviewTarget();
  }

  function selectFinaleReviewTarget() {
    selectResearchReviewTarget();
  }

  if (finaleReviewState.active) selectFinaleReviewTarget();
  else if (warningsReviewState.active) selectWarningsReviewTarget();
  else if (researchReviewState.active) selectResearchReviewTarget();
  else if (tradeReviewState.active) selectTradeReviewTarget();
  else if (foundryReviewState.active) selectFoundryReviewTarget();
  else if (logisticsReviewState.active) selectLogisticsReviewTarget();
  else if (productionReviewState.active) selectProductionReviewTarget();

  function anyReviewActive() {
    return placementReviewState.active || productionReviewState.active || logisticsReviewState.active ||
      foundryReviewState.active || tradeReviewState.active || researchReviewState.active ||
      warningsReviewState.active || finaleReviewState.active;
  }

  function normalGameplayLocked() {
    return finaleWorldGameplayStopped(placementWorld);
  }

  function currentPresentation(now = performance.now()) {
    return createPlacementPresentation({
      interaction: placementState,
      world: placementWorld,
      viewState,
      catalog: placementCatalog,
      feedbackVisible: !placementState.feedback || Math.floor(now / 70) % 2 === 0
    });
  }

  function updateStatus() {
    const reviewCase = placementReviewState.reviewCase ?? null;
    if (shellState.screen === RELEASE_SCREENS.OPENING) {
      status.textContent = "Redirect Loop. New Game, Controls, or Audio and Accessibility.";
    } else if (shellState.screen === RELEASE_SCREENS.PAUSED) {
      status.textContent = "Production paused. Resume, view controls, adjust accessibility, or restart.";
    } else if (shellState.screen === RELEASE_SCREENS.CONTROLS) {
      status.textContent = "Compact controls reference open.";
    } else if (shellState.screen === RELEASE_SCREENS.AUDIO) {
      status.textContent = "Audio and accessibility settings open.";
    } else if (shellState.screen === RELEASE_SCREENS.RESTART_CONFIRM) {
      status.textContent = "Confirm clean new game restart or keep current progress.";
    } else if (optionsState.panelOpen) {
      status.textContent = "Options open. Music, sound, flash, and motion settings remain outside simulation state.";
    } else if (finaleReviewState.active) {
      status.textContent = `Finale review ready: ${finaleReviewState.scenarioId}.`;
    } else if (placementWorld.finale?.currentStageId === "ENDING") {
      status.textContent = "Signal lost. Press Enter to begin a clean new game.";
    } else if (normalGameplayLocked()) {
      status.textContent = "Impact confirmed. Normal factory controls are no longer available.";
    } else if (warningsReviewState.active) {
      status.textContent = `Warnings review ready: ${warningsReviewState.scenarioId}.`;
    } else if (researchReviewState.active) {
      status.textContent = `Research review ready: ${researchReviewState.scenarioId}.`;
    } else if (tradeReviewState.active) {
      status.textContent = `Trade review ready: ${tradeReviewState.scenarioId}.`;
    } else if (foundryReviewState.active) {
      status.textContent = `Foundry review ready: ${foundryReviewState.scenarioId}.`;
    } else if (logisticsReviewState.active) {
      status.textContent = `Logistics review ready: ${logisticsReviewState.scenarioId}.`;
    } else if (productionReviewState.active) {
      status.textContent = `Production review ready: ${productionReviewState.scenarioId}.`;
    } else if (reviewCase) {
      status.textContent = `Placement review ready: ${reviewCase.id}.`;
    } else if (placementState.feedback) {
      status.textContent = placementState.feedback.status;
    } else if (placementState.selectedItemId) {
      status.textContent = currentPresentation().instruction;
    } else if (placementState.menuOpen) {
      status.textContent = "Build menu open.";
    } else if (placementWorld.clock.paused) {
      status.textContent = "Simulation paused. Camera and interface remain available.";
    } else {
      status.textContent = `Simulation ready at ${placementWorld.clock.speed}x. Press B to build.`;
    }
  }

  function dispatch(action) {
    if (normalGameplayLocked() && action.type !== "POINTER_MOVE" && action.type !== "SET_DRAGGING") return;
    viewState = reduceViewState(viewState, action, scene);
    needsRender = true;
  }

  function dispatchPlacement(action) {
    if (normalGameplayLocked()) return;
    const priorFeedbackId = placementState.feedback?.id ?? null;
    placementState = reducePlacementState(placementState, action, placementCatalog);
    const nextFeedbackId = placementState.feedback?.id ?? null;
    if (nextFeedbackId !== priorFeedbackId && nextFeedbackId !== null) {
      if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
      feedbackTimer = window.setTimeout(() => {
        placementState = reducePlacementState(placementState, {
          type: "CLEAR_PLACEMENT_FEEDBACK",
          feedbackId: nextFeedbackId
        }, placementCatalog);
        feedbackTimer = null;
        needsRender = true;
        updateStatus();
      }, 280);
    }
    needsRender = true;
    updateStatus();
  }

  function dispatchOptions(action) {
    const prior = optionsState;
    optionsState = reduceOptionsState(optionsState, action);
    if (!prior.panelOpen && optionsState.panelOpen) {
      placementState = reducePlacementState(
        placementState,
        { type: "RESET_PLACEMENT_INTERFACE" },
        placementCatalog
      );
    }
    if (prior.musicVolume !== optionsState.musicVolume || prior.sfxVolume !== optionsState.sfxVolume) {
      warningAudio.setVolumes({
        musicVolume: optionsState.musicVolume,
        sfxVolume: optionsState.sfxVolume
      });
      finaleAudio.setVolumes({
        musicVolume: optionsState.musicVolume,
        sfxVolume: optionsState.sfxVolume
      });
      communicationAudio.setVolumes({ sfxVolume: optionsState.sfxVolume });
    }
    needsRender = true;
    updateStatus();
  }

  function attemptPlacement(tile) {
    if (normalGameplayLocked()) return;
    const itemId = placementState.selectedItemId;
    if (!itemId) return;
    const direction = itemId === "conveyor" ? placementState.conveyorDirection : null;
    const result = confirmPlacement(
      placementWorld,
      itemId,
      tile,
      direction ? { direction } : undefined
    );
    const item = placementCatalog.items.find((candidate) => candidate.id === itemId);
    lastPlacementAttempt = {
      ok: result.ok,
      itemId,
      direction,
      tile: { ...tile },
      placementId: result.placement?.id ?? null,
      transactionId: result.transaction?.id ?? null,
      validation: result.validation
    };
    if (result.ok) {
      placementWorld = result.state;
      dispatchPlacement({
        type: "SHOW_PLACEMENT_FEEDBACK",
        kind: "success",
        status: `PLACED ${item.name}`,
        tile,
        itemId,
        direction
      });
    } else {
      dispatchPlacement({
        type: "SHOW_PLACEMENT_FEEDBACK",
        kind: "invalid",
        status: placementStatus(result.validation),
        tile,
        itemId,
        direction,
        reason: result.validation.reason
      });
    }
  }

  function clearResetInterface() {
    lastPlacementAttempt = null;
    placementState = reducePlacementState(
      placementState,
      { type: "RESET_PLACEMENT_INTERFACE" },
      placementCatalog
    );
    viewState = reduceViewState(viewState, { type: "CLEAR_SELECTION" }, scene);
    if (feedbackTimer !== null) window.clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }

  function resetDevelopmentSession() {
    placementWorld = finaleReviewState.active ?
      reviewRuntime.resetWorld("finale", placementWorld, finaleReviewCatalog) :
      warningsReviewState.active ?
      reviewRuntime.resetWorld("warnings", placementWorld, warningsReviewCatalog) :
      researchReviewState.active ?
      reviewRuntime.resetWorld("research", placementWorld, researchReviewCatalog) :
      tradeReviewState.active ?
      reviewRuntime.resetWorld("trade", placementWorld, tradeReviewCatalog) :
      foundryReviewState.active ?
      reviewRuntime.resetWorld("foundry", placementWorld, foundryReviewCatalog) :
      logisticsReviewState.active ?
      reviewRuntime.resetWorld("logistics", placementWorld, logisticsReviewCatalog) :
      productionReviewState.active ?
        reviewRuntime.resetWorld("production", placementWorld, productionReviewCatalog) :
        resetSessionPlacements(placementWorld);
    if (finaleReviewState.active) {
      const scenario = reviewRuntime.get("finale", finaleReviewCatalog, finaleReviewState);
      optionsState = createOptionsState({
        musicVolume: optionsState.musicVolume,
        sfxVolume: optionsState.sfxVolume,
        reducedFlash: false,
        reducedMotion: false,
        ...(scenario?.presentationOverrides ?? {})
      });
    }
    clearResetInterface();
    warningAudio.reset();
    finaleAudio.reset();
    communicationAudio.reset();
    if (finaleReviewState.active) selectFinaleReviewTarget();
    else if (warningsReviewState.active) selectWarningsReviewTarget();
    else if (researchReviewState.active) selectResearchReviewTarget();
    else if (tradeReviewState.active) selectTradeReviewTarget();
    else if (foundryReviewState.active) selectFoundryReviewTarget();
    else if (logisticsReviewState.active) selectLogisticsReviewTarget();
    else if (productionReviewState.active) selectProductionReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function restartNewGame() {
    placementWorld = createOrdinaryWorld();
    viewState = createViewState(scene);
    optionsState = createOptionsState({ ...optionsState, panelOpen: false });
    objectiveState = createObjectiveState({ hidden: objectiveState.hidden });
    clearResetInterface();
    warningAudio.reset();
    finaleAudio.reset();
    communicationAudio.reset();
    needsRender = true;
    updateStatus();
  }

  function dispatchShell(action) {
    shellState = reduceReleaseShellState(shellState, action);
    needsRender = true;
    updateStatus();
  }

  function pauseForMenu() {
    if (normalGameplayLocked() || placementWorld.clock.paused) return;
    placementWorld = toggleSimulationPause(placementWorld);
    needsRender = true;
  }

  function resumeFromMenu() {
    if (normalGameplayLocked() || !placementWorld.clock.paused) return;
    placementWorld = toggleSimulationPause(placementWorld);
    needsRender = true;
  }

  function toggleObjectiveLine() {
    objectiveState = toggleObjectiveVisibility(objectiveState);
    needsRender = true;
    updateStatus();
  }

  function dispatchPlacementReview(action) {
    if (productionReviewState.active || logisticsReviewState.active || foundryReviewState.active ||
        tradeReviewState.active || researchReviewState.active || warningsReviewState.active ||
        finaleReviewState.active) return;
    placementReviewState = reviewRuntime.reduce(
      "placement",
      placementReviewState,
      action,
      placementReviewCatalog
    );
    placementReviewState = {
      ...placementReviewState,
      reviewCase: reviewRuntime.get("placement", placementReviewCatalog, placementReviewState)
    };
    needsRender = true;
    updateStatus();
  }

  function changeProductionReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_PRODUCTION_REVIEW_SCENARIO" : "PREVIOUS_PRODUCTION_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("production", productionReviewState, action, productionReviewCatalog);
    if (nextState.scenarioId === productionReviewState.scenarioId) return;
    productionReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("production",
      createOrdinaryWorld(),
      productionReviewCatalog,
      productionReviewState.scenarioId
    );
    communicationAudio.reset();
    clearResetInterface();
    selectProductionReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeLogisticsReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_LOGISTICS_REVIEW_SCENARIO" : "PREVIOUS_LOGISTICS_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("logistics", logisticsReviewState, action, logisticsReviewCatalog);
    if (nextState.scenarioId === logisticsReviewState.scenarioId) return;
    logisticsReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("logistics",
      createOrdinaryWorld(),
      logisticsReviewCatalog,
      logisticsReviewState.scenarioId
    );
    communicationAudio.reset();
    clearResetInterface();
    selectLogisticsReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeFoundryReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_FOUNDRY_REVIEW_SCENARIO" : "PREVIOUS_FOUNDRY_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("foundry", foundryReviewState, action, foundryReviewCatalog);
    if (nextState.scenarioId === foundryReviewState.scenarioId) return;
    foundryReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("foundry",
      createOrdinaryWorld(),
      foundryReviewCatalog,
      foundryReviewState.scenarioId
    );
    communicationAudio.reset();
    clearResetInterface();
    selectFoundryReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeTradeReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_TRADE_REVIEW_SCENARIO" : "PREVIOUS_TRADE_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("trade", tradeReviewState, action, tradeReviewCatalog);
    if (nextState.scenarioId === tradeReviewState.scenarioId) return;
    tradeReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("trade",
      createOrdinaryWorld(),
      tradeReviewCatalog,
      tradeReviewState.scenarioId
    );
    communicationAudio.reset();
    clearResetInterface();
    selectTradeReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeResearchReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_RESEARCH_REVIEW_SCENARIO" : "PREVIOUS_RESEARCH_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("research", researchReviewState, action, researchReviewCatalog);
    if (nextState.scenarioId === researchReviewState.scenarioId) return;
    researchReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("research",
      createOrdinaryWorld(),
      researchReviewCatalog,
      researchReviewState.scenarioId
    );
    communicationAudio.reset();
    clearResetInterface();
    selectResearchReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeWarningsReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_WARNINGS_REVIEW_SCENARIO" : "PREVIOUS_WARNINGS_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("warnings", warningsReviewState, action, warningsReviewCatalog);
    if (nextState.scenarioId === warningsReviewState.scenarioId) return;
    warningsReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("warnings",
      createOrdinaryWorld(),
      warningsReviewCatalog,
      warningsReviewState.scenarioId
    );
    warningAudio.reset();
    communicationAudio.reset();
    clearResetInterface();
    selectWarningsReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function changeFinaleReviewScenario(direction) {
    const action = {
      type: direction > 0 ? "NEXT_FINALE_REVIEW_SCENARIO" : "PREVIOUS_FINALE_REVIEW_SCENARIO"
    };
    const nextState = reviewRuntime.reduce("finale", finaleReviewState, action, finaleReviewCatalog);
    if (nextState.scenarioId === finaleReviewState.scenarioId) return;
    finaleReviewState = nextState;
    placementWorld = reviewRuntime.createWorld("finale",
      createOrdinaryWorld(),
      finaleReviewCatalog,
      finaleReviewState.scenarioId
    );
    const scenario = reviewRuntime.get("finale", finaleReviewCatalog, finaleReviewState);
    optionsState = createOptionsState({
      musicVolume: optionsState.musicVolume,
      sfxVolume: optionsState.sfxVolume,
      reducedFlash: false,
      reducedMotion: false,
      ...(scenario?.presentationOverrides ?? {})
    });
    warningAudio.reset();
    finaleAudio.reset();
    communicationAudio.reset();
    clearResetInterface();
    selectFinaleReviewTarget();
    needsRender = true;
    updateStatus();
  }

  function acceptFoundryContract() {
    if (normalGameplayLocked()) return;
    const accepted = acceptTradeWorldContract(placementWorld);
    if (!accepted.ok) return;
    placementWorld = accepted.world;
    needsRender = true;
    updateStatus();
  }

  function togglePause() {
    if (normalGameplayLocked() || shellState.screen !== RELEASE_SCREENS.PLAYING) return;
    if (placementWorld.clock.paused) {
      resumeFromMenu();
    } else {
      pauseForMenu();
      dispatchShell({ type: "OPEN_PAUSE" });
    }
  }

  function setSpeed(speed) {
    if (normalGameplayLocked()) return;
    placementWorld = setSimulationSpeed(placementWorld, speed);
    needsRender = true;
    updateStatus();
  }

  function unlockAudio() {
    warningAudio.unlock();
    finaleAudio.unlock();
    communicationAudio.unlock();
  }

  canvas.addEventListener("pointerdown", unlockAudio, { once: true, capture: true });
  canvas.addEventListener("keydown", unlockAudio, { once: true, capture: true });
  const releaseShellInput = createReleaseShellInput({
    canvas,
    getState: () => shellState,
    dispatch: dispatchShell,
    startNewGame: restartNewGame,
    restartNewGame,
    pauseGame: pauseForMenu,
    resumeGame: resumeFromMenu,
    dispatchOptions,
    toggleObjectives: toggleObjectiveLine,
    canOpenPause: () => shellState.screen === RELEASE_SCREENS.PLAYING &&
      !anyReviewActive() && !normalGameplayLocked() &&
      !placementState.menuOpen && !placementState.selectedItemId && !optionsState.panelOpen
  });
  const optionsInput = createOptionsInput({
    canvas,
    getState: () => optionsState,
    dispatch: dispatchOptions,
    isReviewActive: anyReviewActive
  });
  const placementInput = createBuildingPlacementInput({
    canvas,
    scene,
    catalog: placementCatalog,
    getViewState: () => viewState,
    getPlacementState: () => placementState,
    isReviewActive: anyReviewActive,
    dispatchPlacement,
    attemptPlacement,
    resetSession: resetDevelopmentSession,
    developmentResetEnabled
  });
  const simulationControlsInput = createSimulationControlsInput({
    canvas,
    isBuildMenuOpen: () => placementState.menuOpen || optionsState.panelOpen,
    togglePause,
    setSpeed
  });
  const tradeInput = createTradeInput({
    canvas,
    getWorld: () => placementWorld,
    getSelectedInfo: () => inspectTile(scene, viewState.selectedTile, placementWorld),
    isBuildMenuOpen: () => placementState.menuOpen || optionsState.panelOpen,
    isReviewActive: anyReviewActive,
    accept: acceptFoundryContract
  });
  const finaleInput = createFinaleInput({
    canvas,
    getWorld: () => placementWorld,
    isReviewActive: anyReviewActive,
    restart: restartNewGame
  });
  const input = createCanvasInput({
    canvas,
    scene,
    getState: () => viewState,
    dispatch,
    developmentEnabled
  });
  const placementReviewInput = productionReviewState.active || logisticsReviewState.active ||
    foundryReviewState.active || tradeReviewState.active || researchReviewState.active ||
    warningsReviewState.active || finaleReviewState.active ?
    null : reviewRuntime.createInput("placement", {
    canvas,
    getState: () => placementReviewState,
    dispatch: dispatchPlacementReview
  });
  const productionReviewInput = reviewRuntime.createInput("production", {
    canvas,
    isActive: () => productionReviewState.active,
    changeScenario: changeProductionReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const logisticsReviewInput = reviewRuntime.createInput("logistics", {
    canvas,
    isActive: () => logisticsReviewState.active,
    changeScenario: changeLogisticsReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const foundryReviewInput = reviewRuntime.createInput("foundry", {
    canvas,
    isActive: () => foundryReviewState.active,
    changeScenario: changeFoundryReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const tradeReviewInput = reviewRuntime.createInput("trade", {
    canvas,
    isActive: () => tradeReviewState.active,
    changeScenario: changeTradeReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const researchReviewInput = reviewRuntime.createInput("research", {
    canvas,
    isActive: () => researchReviewState.active,
    changeScenario: changeResearchReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const warningsReviewInput = reviewRuntime.createInput("warnings", {
    canvas,
    isActive: () => warningsReviewState.active,
    changeScenario: changeWarningsReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  const finaleReviewInput = reviewRuntime.createInput("finale", {
    canvas,
    isActive: () => finaleReviewState.active,
    changeScenario: changeFinaleReviewScenario,
    resetScenario: resetDevelopmentSession
  });
  canvas.focus({ preventScroll: true });

  if (developmentResetEnabled) {
    window.__redirectLoop = {
      getFrameDataUrl: () => {
        captureContext.putImageData(frameContext.getImageData(0, 0, canvas.width, canvas.height), 0, 0);
        return captureBuffer.toDataURL("image/png");
      },
      getSnapshot: () => JSON.parse(JSON.stringify({
        ...viewState,
        hoveredInfo: inspectTile(scene, viewState.hoveredTile, placementWorld),
        selectedInfo: (() => {
          const info = inspectTile(scene, viewState.selectedTile, placementWorld);
          const selectedOwnerId = info?.building ? ownerIdOf(info.building) : null;
          const selectedPower = selectedOwnerId ?
            placementWorld.powerByOwner?.[selectedOwnerId] ?? placementWorld.power : placementWorld.power;
          const assignment = info?.building ? selectedPower.assignments.find((entry) =>
            entry.structureId === info.building.id) ?? null : null;
          return info ? {
            ...info,
            power: assignment,
            operationalState: info.building?.operationalState ?? null,
            machineState: info.building?.machineState ?? null
          } : null;
        })(),
        placement: placementState,
        placementPresentation: currentPresentation(),
        placementWorld: {
          placements: placementWorld.placements,
          authoredStructures: placementWorld.authoredStructures,
          deposits: placementWorld.deposits,
          nextPlacementSequence: placementWorld.nextPlacementSequence,
          authoredStructureCount: placementWorld.authoredStructures.length,
          resourceDefinitions: placementWorld.economy.resources,
          buildingDefinitions: placementWorld.economy.buildingTypes,
          initialResources: placementWorld.initialResources,
          resources: placementWorld.resources,
          transactions: placementWorld.transactions,
          nextTransactionSequence: placementWorld.nextTransactionSequence,
          power: placementWorld.power,
          powerByOwner: placementWorld.powerByOwner,
          clock: placementWorld.clock,
          production: placementWorld.production,
          logistics: placementWorld.logistics,
          nextItemSequence: placementWorld.nextItemSequence,
          nextItemSequenceByOwner: placementWorld.nextItemSequenceByOwner,
          logisticsAudit: placementWorld.logisticsAudit,
          logisticsAuditByOwner: placementWorld.logisticsAuditByOwner,
          logisticsConservation: auditLogisticsConservation(placementWorld),
          logisticsConservationByOwner: auditLogisticsConservationByOwner(placementWorld),
           foundry: placementWorld.foundry,
           trade: placementWorld.trade,
           research: placementWorld.research,
           warnings: placementWorld.warnings,
           finale: placementWorld.finale
        },
        production: {
          clock: placementWorld.clock,
          machines: [...placementWorld.authoredStructures, ...placementWorld.placements]
            .filter((entry) => ownerIdOf(entry) === OWNER_IDS.PLAYER && entry.machineState)
        },
        logistics: {
          clock: placementWorld.clock,
          conveyors: [...placementWorld.authoredStructures, ...placementWorld.placements]
            .filter((entry) => ownerIdOf(entry) === OWNER_IDS.PLAYER && entry.buildingType === "conveyor"),
          audit: placementWorld.logisticsAudit,
          conservation: auditLogisticsConservation(placementWorld),
          conservationByOwner: auditLogisticsConservationByOwner(placementWorld)
        },
        foundry: placementWorld.foundry,
         trade: placementWorld.trade,
         research: placementWorld.research,
         warnings: placementWorld.warnings,
         finale: placementWorld.finale,
         options: optionsState,
         warningAudio: warningAudio.getSnapshot(),
        finaleAudio: finaleAudio.getSnapshot(),
        communicationAudio: communicationAudio.getSnapshot(),
        releaseShell: shellState,
        objective: {
          ...objectiveState,
          current: currentObjective(objectiveState)
        },
        releaseBuild,
        finaleAcceptanceMode,
        lastPlacementAttempt,
        placementReview: placementReviewState,
        placementReviewCase: placementReviewState.reviewCase ?? null,
        placementReviewLayout: placementReviewCatalog.layout ?? placementCatalog.layout,
        placementReviewItems: placementReviewCatalog.items ?? placementCatalog.items,
        productionReview: productionReviewState,
        productionReviewScenario: reviewRuntime.get("production", productionReviewCatalog, productionReviewState),
        logisticsReview: logisticsReviewState,
        logisticsReviewScenario: reviewRuntime.get("logistics", logisticsReviewCatalog, logisticsReviewState),
        foundryReview: foundryReviewState,
        foundryReviewScenario: reviewRuntime.get("foundry", foundryReviewCatalog, foundryReviewState),
        tradeReview: tradeReviewState,
        tradeReviewScenario: reviewRuntime.get("trade", tradeReviewCatalog, tradeReviewState),
         researchReview: researchReviewState,
         researchReviewScenario: reviewRuntime.get("research", researchReviewCatalog, researchReviewState),
         warningsReview: warningsReviewState,
         warningsReviewScenario: reviewRuntime.get("warnings", warningsReviewCatalog, warningsReviewState),
         finaleReview: finaleReviewState,
         finaleReviewScenario: reviewRuntime.get("finale", finaleReviewCatalog, finaleReviewState),
        sceneIntegrity: JSON.stringify({
          islandRows: scene.islandRows,
          buildings: scene.buildings,
          conveyors: scene.conveyors,
          ironDeposits: scene.ironDeposits,
          clock: scene.clock,
          run: scene.run
        }),
        economyIntegrity: JSON.stringify(economy),
        productionIntegrity: JSON.stringify(production),
        productionReviewIntegrity: JSON.stringify(productionReviewCatalog),
        logisticsIntegrity: JSON.stringify(logistics),
        logisticsReviewIntegrity: JSON.stringify(logisticsReviewCatalog),
        foundryIntegrity: JSON.stringify(foundry),
        foundryReviewIntegrity: JSON.stringify(foundryReviewCatalog),
        tradeIntegrity: JSON.stringify(trade),
        tradeReviewIntegrity: JSON.stringify(tradeReviewCatalog),
         researchIntegrity: JSON.stringify(research),
         researchReviewIntegrity: JSON.stringify(researchReviewCatalog),
         warningsIntegrity: JSON.stringify(warnings),
         warningsReviewIntegrity: JSON.stringify(warningsReviewCatalog),
         finaleIntegrity: JSON.stringify(finale),
         finaleReviewIntegrity: JSON.stringify(finaleReviewCatalog)
      }))
    };
  }

  let previousTime = null;
  function frame(now) {
    const elapsedMilliseconds = previousTime === null ? 0 : Math.max(0, now - previousTime);
    if (shellState.screen === RELEASE_SCREENS.PLAYING) input.update(elapsedMilliseconds);
    const previousFinaleStage = placementWorld.finale?.currentStageId ?? null;
    const simulation = shellState.screen === RELEASE_SCREENS.PLAYING ?
      advanceSimulationFrame(placementWorld, elapsedMilliseconds) :
      { state: placementWorld, ticks: 0 };
    placementWorld = simulation.state;
    const previousObjectiveState = objectiveState;
    objectiveState = updateObjectiveState(objectiveState, placementWorld);
    if (previousObjectiveState !== objectiveState) needsRender = true;
    if (normalGameplayLocked()) {
      warningAudio.stop();
    } else {
      warningAudio.syncWarningState({
        ...placementWorld.warnings,
        clockPaused: placementWorld.clock.paused
      });
    }
    finaleAudio.syncFinaleState({
      currentStageId: placementWorld.finale?.currentStageId ?? null,
      eventLog: placementWorld.finale?.eventLog ?? [],
      clockPaused: placementWorld.clock.paused
    });
    communicationAudio.syncWorldState(placementWorld);
    previousTime = now;
    if (previousFinaleStage !== (placementWorld.finale?.currentStageId ?? null)) updateStatus();
    if (simulation.ticks > 0 || placementState.feedback) needsRender = true;
    if (needsRender) {
      renderFrame(
        assets,
        scene,
        viewState,
        placementCatalog,
        placementReviewState,
        placementWorld,
        placementState,
        optionsState,
        shellState,
        objectiveState,
        reviewRuntime.drawOverlay ?? null,
        now
      );
      needsRender = false;
    }
    requestAnimationFrame(frame);
  }

  renderFrame(
    assets,
    scene,
    viewState,
    placementCatalog,
    placementReviewState,
    placementWorld,
    placementState,
    optionsState,
    shellState,
    objectiveState,
    reviewRuntime.drawOverlay ?? null,
    performance.now()
  );
  updateStatus();
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  status.textContent = "Deterministic logistics state could not be prepared.";
}
