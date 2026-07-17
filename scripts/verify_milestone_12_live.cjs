/* Exercise Milestone 12 through the real index.html Canvas application in Microsoft Edge. */

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-12-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);

const reviewIds = Object.freeze([
  "calm",
  "awaiting-warning",
  "sensor-pulse",
  "sky-shift",
  "shadow-pass",
  "signal-breakup",
  "paused-before-shadow",
  "reset"
]);

const stageDefinitions = Object.freeze([
  Object.freeze({ id: "SENSOR_PULSE", tick: 4200, type: "WARNING_SENSOR_PULSE" }),
  Object.freeze({ id: "SKY_SHIFT", tick: 4350, type: "WARNING_SKY_SHIFT" }),
  Object.freeze({ id: "SHADOW_PASS", tick: 4500, type: "WARNING_SHADOW_PASS" }),
  Object.freeze({ id: "SIGNAL_BREAKUP", tick: 4650, type: "WARNING_SIGNAL_BREAKUP" })
]);

const expectedCases = Object.freeze({
  calm: {
    targetTick: 0,
    authoredPaused: false,
    includeDetection: false,
    status: "CALM",
    stageId: null,
    stageCount: 0,
    reset: false
  },
  "awaiting-warning": {
    targetTick: 4199,
    authoredPaused: true,
    includeDetection: true,
    status: "CALM",
    stageId: null,
    stageCount: 0,
    reset: false
  },
  "sensor-pulse": {
    targetTick: 4200,
    authoredPaused: true,
    includeDetection: true,
    status: "SENSOR_PULSE",
    stageId: "SENSOR_PULSE",
    stageCount: 1,
    reset: false
  },
  "sky-shift": {
    targetTick: 4350,
    authoredPaused: true,
    includeDetection: true,
    status: "SKY_SHIFT",
    stageId: "SKY_SHIFT",
    stageCount: 2,
    reset: false
  },
  "shadow-pass": {
    targetTick: 4500,
    authoredPaused: true,
    includeDetection: true,
    status: "SHADOW_PASS",
    stageId: "SHADOW_PASS",
    stageCount: 3,
    reset: false
  },
  "signal-breakup": {
    targetTick: 4650,
    authoredPaused: true,
    includeDetection: true,
    status: "SIGNAL_BREAKUP",
    stageId: "SIGNAL_BREAKUP",
    stageCount: 4,
    reset: false
  },
  "paused-before-shadow": {
    targetTick: 4499,
    authoredPaused: true,
    includeDetection: true,
    status: "SKY_SHIFT",
    stageId: "SKY_SHIFT",
    stageCount: 2,
    reset: false
  },
  reset: {
    targetTick: 0,
    authoredPaused: false,
    includeDetection: false,
    status: "CALM",
    stageId: null,
    stageCount: 0,
    reset: true
  }
});

const screenshotByCase = Object.freeze({
  calm: "milestone-12-calm.png",
  "sensor-pulse": "milestone-12-sensor-pulse.png",
  "sky-shift": "milestone-12-sky-shift.png",
  "shadow-pass": "milestone-12-shadow-pass.png",
  "signal-breakup": "milestone-12-signal-breakup.png"
});
const optionsScreenshot = "milestone-12-options-panel.png";
const screenshotNames = Object.freeze([...Object.values(screenshotByCase), optionsScreenshot]);

const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

const requiredWarningAssets = Object.freeze({
  sensorPulse: "assets/visual/effects/sensor_pulse.png",
  warningLight: "assets/visual/effects/warning_light.png",
  movingShadow: "assets/visual/effects/moving_shadow.png",
  warningScanlines: "assets/visual/effects/warning_scanlines.png",
  glitchStrips: "assets/visual/effects/glitch_strips.png",
  warningSignals: "assets/visual/ui/warning_signals.png"
});

const requiredAudio = Object.freeze([
  "audio/music/factory_day_loop.wav",
  "audio/music/anomaly_layer.wav",
  "audio/sfx/sensor_ping.wav",
  "audio/sfx/warning_rumble.wav"
]);

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function ownerId(value) {
  return String(value ?? "").toUpperCase();
}

function placementWorld(state) {
  return state.placementWorld ?? {};
}

function clockState(state) {
  return placementWorld(state).clock ?? state.production?.clock ?? {};
}

function warningState(state) {
  return state.warnings ?? placementWorld(state).warnings ?? null;
}

function researchState(state) {
  return state.research ?? placementWorld(state).research ?? null;
}

function tradeState(state) {
  return state.trade ?? placementWorld(state).trade ?? null;
}

function resourceBalances(state) {
  return Object.fromEntries((placementWorld(state).resources ?? [])
    .map((entry) => [entry.id, entry.quantity]));
}

function worldIsolationSnapshot(state) {
  const world = placementWorld(state);
  return {
    placements: world.placements,
    authoredStructures: world.authoredStructures,
    deposits: world.deposits,
    nextPlacementSequence: world.nextPlacementSequence,
    initialResources: world.initialResources,
    resources: world.resources,
    transactions: world.transactions,
    nextTransactionSequence: world.nextTransactionSequence,
    power: world.power,
    powerByOwner: world.powerByOwner,
    production: world.production,
    logistics: world.logistics,
    nextItemSequence: world.nextItemSequence,
    nextItemSequenceByOwner: world.nextItemSequenceByOwner,
    logisticsAudit: world.logisticsAudit,
    logisticsAuditByOwner: world.logisticsAuditByOwner,
    trade: world.trade,
    foundry: world.foundry,
    sceneIntegrity: state.sceneIntegrity,
    economyIntegrity: state.economyIntegrity,
    productionIntegrity: state.productionIntegrity,
    logisticsIntegrity: state.logisticsIntegrity,
    foundryIntegrity: state.foundryIntegrity,
    tradeIntegrity: state.tradeIntegrity
  };
}

function summarizeWarningSnapshot(state, initialPaused, initialTick, stable) {
  const world = placementWorld(state);
  const warnings = warningState(state);
  const research = researchState(state);
  const trade = tradeState(state);
  const clock = clockState(state);
  const selected = state.selectedInfo?.building ?? null;
  return {
    review: state.warningsReview ?? warnings?.review ?? null,
    reviewScenario: state.warningsReviewScenario ?? null,
    initialPaused,
    initialTick,
    stable,
    tick: clock.tick,
    speed: clock.speed,
    paused: clock.paused,
    warningTick: warnings?.tick ?? null,
    ownerId: warnings?.ownerId ?? null,
    status: warnings?.status ?? null,
    currentStageId: warnings?.currentStageId ?? null,
    completedStageIds: warnings?.completedStageIds ?? [],
    scheduledStartTick: warnings?.scheduledStartTick ?? null,
    sourceResearchDetection: warnings?.sourceResearchDetection ?? null,
    eventLog: warnings?.eventLog ?? [],
    nextEventSequence: warnings?.nextEventSequence ?? null,
    research: research ? {
      ownerId: research.ownerId,
      status: research.status,
      tick: research.tick,
      sourceTradeCompletion: research.sourceTradeCompletion,
      scheduledResponseTick: research.scheduledResponseTick,
      detectedTick: research.detectedTick,
      eventLog: research.eventLog,
      nextEventSequence: research.nextEventSequence
    } : null,
    selectedOwnerId: ownerId(selected?.ownerId ?? selected?.owner),
    selectedAsset: selected?.asset ?? null,
    selectedName: selected?.name ?? null,
    tradeStatus: trade?.status ?? null,
    tradeStanding: trade?.standingByFaction?.FOUNDRY ?? null,
    tradeEvents: trade?.eventLog?.map((entry) => entry.type) ?? [],
    resources: resourceBalances(state),
    transactions: world.transactions ?? [],
    placements: world.placements ?? [],
    authoredStructureCount: world.authoredStructureCount ?? world.authoredStructures?.length ?? null,
    nextPlacementSequence: world.nextPlacementSequence ?? null,
    nextTransactionSequence: world.nextTransactionSequence ?? null,
    foundryPhase: world.foundry?.phase ?? null,
    foundryEvents: world.foundry?.eventLog?.map((entry) => entry.type ?? entry.eventType) ?? [],
    options: state.options ?? null,
    warningAudio: state.warningAudio ?? null,
    worldIsolation: worldIsolationSnapshot(state),
    warningsIntegrity: state.warningsIntegrity,
    warningsReviewIntegrity: state.warningsReviewIntegrity
  };
}

async function loadJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
}

async function serverIsHealthy() {
  try {
    const paths = ["", "src/main.js", "data/warnings.json", "data/warnings-review.json"];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(2000) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const mainSource = await responses[1].text();
    const warnings = await responses[2].json();
    const review = await responses[3].json();
    return html.includes("src/main.js") && mainSource.includes("createWarningsReviewWorld") &&
      warnings.initialStatus === "CALM" && warnings.stages?.length === 4 &&
      same(review.scenarios?.map((entry) => entry.id), reviewIds);
  } catch {
    return false;
  }
}

async function waitForServer() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    if (await serverIsHealthy()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Development server did not become ready at " + baseUrl);
}

async function snapshot(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function waitForSnapshot(page, predicate, label, timeout = 5000) {
  const deadline = Date.now() + timeout;
  let latest = null;
  while (Date.now() < deadline) {
    latest = await snapshot(page);
    if (predicate(latest)) return latest;
    await page.waitForTimeout(20);
  }
  throw new Error("Timed out waiting for " + label + ". Latest: " + JSON.stringify(latest));
}

async function settle(page, milliseconds = 30) {
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  ));
  if (milliseconds) await page.waitForTimeout(milliseconds);
}

function attachPageDiagnostics(page, scenarioId, errors, warnings, responses) {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${scenarioId} console: ${message.text()}`);
    if (message.type() === "warning") warnings.push(`${scenarioId} console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${scenarioId} pageerror: ${error.message}`));
  page.on("requestfailed", (request) => errors.push(`${scenarioId} requestfailed: ${request.url()} ` +
    (request.failure()?.errorText ?? "unknown")));
  page.on("response", (response) => {
    const entry = {
      scenarioId,
      status: response.status(),
      url: response.url(),
      resourceType: response.request().resourceType()
    };
    responses.push(entry);
    if (entry.status >= 400) errors.push(`${scenarioId} response: ${entry.status} ${entry.url}`);
  });
}

async function installCanvasAudit(page) {
  await page.addInitScript(() => {
    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    const nativeCancelAnimationFrame = window.cancelAnimationFrame.bind(window);
    let animationFramesHeld = true;
    let heldFrameSequence = -1;
    let heldFrames = [];
    window.requestAnimationFrame = (callback) => {
      if (!animationFramesHeld) return nativeRequestAnimationFrame(callback);
      const id = heldFrameSequence;
      heldFrameSequence -= 1;
      heldFrames.push({ id, callback });
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (id >= 0) return nativeCancelAnimationFrame(id);
      heldFrames = heldFrames.filter((entry) => entry.id !== id);
    };
    window.__releaseAcceptanceFrames = () => {
      if (!animationFramesHeld) return false;
      animationFramesHeld = false;
      const queued = heldFrames;
      heldFrames = [];
      queued.forEach(({ callback }) => nativeRequestAnimationFrame(callback));
      return true;
    };

    const prototype = CanvasRenderingContext2D.prototype;
    const originalDrawImage = prototype.drawImage;
    const originalTranslate = prototype.translate;
    const warningDefinitions = [
      ["sensorPulse", /sensor_pulse\.png/],
      ["warningLight", /warning_light\.png/],
      ["movingShadow", /moving_shadow\.png/],
      ["warningScanlines", /warning_scanlines\.png/],
      ["glitchStrips", /glitch_strips\.png/],
      ["warningSignals", /warning_signals\.png/]
    ];
    window.__canvasAcceptanceAudit = {
      drawCallCount: 0,
      smoothingViolations: 0,
      nonIntegerDrawCalls: [],
      nonNativeScaleCalls: [],
      nonIntegerTranslations: [],
      warningAssetDraws: Object.fromEntries(warningDefinitions.map(([key]) => [key, {
        count: 0,
        samples: []
      }]))
    };
    prototype.drawImage = function patchedDrawImage(image, ...args) {
      const audit = window.__canvasAcceptanceAudit;
      const imageWidth = image.naturalWidth || image.width;
      const imageHeight = image.naturalHeight || image.height;
      const source = image.currentSrc || image.src ||
        (image instanceof HTMLCanvasElement ? "#canvas-buffer" : "#unknown");
      const destination = args.length === 2 ? [args[0], args[1], imageWidth, imageHeight] :
        args.length === 4 ? args : args.slice(4, 8);
      const sourceRectangle = args.length < 8 ? [0, 0, imageWidth, imageHeight] : args.slice(0, 4);
      const sourceSize = sourceRectangle.slice(2, 4);
      const scale = [destination[2] / sourceSize[0], destination[3] / sourceSize[1]];
      audit.drawCallCount += 1;
      if (this.imageSmoothingEnabled !== false) audit.smoothingViolations += 1;
      if (![...sourceRectangle, ...destination].every(Number.isInteger) &&
          audit.nonIntegerDrawCalls.length < 30) {
        audit.nonIntegerDrawCalls.push({ source, sourceRectangle, destination, scale });
      }
      if (!scale.every((value) => value === 1) && audit.nonNativeScaleCalls.length < 30) {
        audit.nonNativeScaleCalls.push({ source, sourceRectangle, destination, scale });
      }
      const warningEntry = warningDefinitions.find(([, expression]) => expression.test(source));
      if (warningEntry) {
        const record = audit.warningAssetDraws[warningEntry[0]];
        record.count += 1;
        if (record.samples.length < 12) {
          record.samples.push({ source, sourceRectangle, destination, sourceSize, scale });
        }
      }
      return originalDrawImage.call(this, image, ...args);
    };
    prototype.translate = function patchedTranslate(x, y) {
      if ((!Number.isInteger(x) || !Number.isInteger(y)) &&
          window.__canvasAcceptanceAudit.nonIntegerTranslations.length < 30) {
        window.__canvasAcceptanceAudit.nonIntegerTranslations.push([x, y]);
      }
      return originalTranslate.call(this, x, y);
    };
  });
}

async function loadFrozenWarningsReview(page, scenarioId) {
  await page.goto(baseUrl + "?debug=1&review=warnings&case=" + encodeURIComponent(scenarioId),
    { waitUntil: "load" });
  await page.waitForFunction((id) => document.querySelector("#status")?.textContent ===
    "Warnings review ready: " + id + ".", scenarioId, { polling: 25 });
  await page.waitForFunction(() => Boolean(window.__redirectLoop?.getSnapshot), null, { polling: 25 });
  await page.locator("#game").focus();
  const initial = await snapshot(page);
  const initialPaused = clockState(initial).paused === true;
  const initialTick = clockState(initial).tick;
  if (!initialPaused) {
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => clockState(state).paused === true,
      scenarioId + " verification pause");
  }
  await page.evaluate(() => window.__releaseAcceptanceFrames());
  await settle(page, 50);
  const state = await waitForSnapshot(page, (candidate) => {
    const review = candidate.warningsReview ?? warningState(candidate)?.review;
    return review?.active === true && review.scenarioId === scenarioId &&
      clockState(candidate).paused === true && warningState(candidate)?.tick === clockState(candidate).tick;
  }, scenarioId + " Warnings review");
  await page.waitForLoadState("networkidle", { timeout: 5000 }).catch(() => {});
  const stableBefore = await snapshot(page);
  await page.waitForTimeout(220);
  await settle(page, 0);
  const stableAfter = await snapshot(page);
  const stable = same(placementWorld(stableBefore), placementWorld(stableAfter));
  return { state: stableAfter, initialPaused, initialTick, stable };
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  const colors = new Set();
  let opaquePixels = 0;
  let pureBlackPixels = 0;
  let projectBackgroundPixels = 0;
  let readablePixels = 0;
  for (let offset = 0; offset < png.data.length; offset += 4) {
    const red = png.data[offset];
    const green = png.data[offset + 1];
    const blue = png.data[offset + 2];
    const alpha = png.data[offset + 3];
    if (alpha > 0) opaquePixels += 1;
    if (red === 0 && green === 0 && blue === 0 && alpha > 0) pureBlackPixels += 1;
    if (red === 8 && green === 11 && blue === 23 && alpha > 0) projectBackgroundPixels += 1;
    if (Math.max(red, green, blue) >= 30 && alpha > 0) readablePixels += 1;
    if (colors.size < 1024 && alpha > 0) colors.add(`${red},${green},${blue},${alpha}`);
  }
  const pixelCount = png.width * png.height;
  return {
    width: png.width,
    height: png.height,
    opaqueRatio: opaquePixels / pixelCount,
    pureBlackRatio: pureBlackPixels / pixelCount,
    projectBackgroundRatio: projectBackgroundPixels / pixelCount,
    readableRatio: readablePixels / pixelCount,
    distinctOpaqueColors: colors.size
  };
}

async function captureCanvas(page, name) {
  let quality = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await settle(page, 30);
    const dataUrl = await page.evaluate(() => window.__redirectLoop.getFrameDataUrl());
    const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    await writeFile(screenshotPath(name), buffer);
    quality = { attempt, ...screenshotQuality(buffer) };
    if (quality.width === 480 && quality.height === 270 && quality.opaqueRatio > 0.999 &&
        quality.pureBlackRatio < 0.05 && quality.projectBackgroundRatio < 0.3 &&
        quality.readableRatio > 0.25 && quality.distinctOpaqueColors >= 24) return quality;
  }
  throw new Error("Live Canvas screenshot failed quality checks: " + name + " " +
    JSON.stringify(quality));
}

async function clearSelection(page) {
  await page.keyboard.press("Escape");
  await waitForSnapshot(page, (state) => state.selectedTile === null,
    "warning notification selection clear");
  await settle(page);
}

async function runtimeAudit(page, label) {
  return page.evaluate((phaseLabel) => {
    const canvas = document.querySelector("#game");
    const rectangle = canvas.getBoundingClientRect();
    return {
      label: phaseLabel,
      status: document.querySelector("#status")?.textContent,
      internalResolution: [canvas.width, canvas.height],
      displayResolution: [rectangle.width, rectangle.height],
      cssScale: [rectangle.width / canvas.width, rectangle.height / canvas.height],
      cssImageRendering: getComputedStyle(canvas).imageRendering,
      cssCursor: getComputedStyle(canvas).cursor,
      canvasAudit: window.__canvasAcceptanceAudit
    };
  }, label);
}

function expectedDetection() {
  return {
    factionId: "MERIDIAN",
    status: "UNUSUAL_READING",
    eventType: "MERIDIAN_ANOMALY_DETECTED",
    eventId: "research-event-001",
    detectedTick: 3600,
    sourceContractId: "foundry-plates-01",
    sourceTradeEventId: "warnings-review-trade-event-004",
    sourceTradeCompletedTick: 3500
  };
}

function validateWarningCase(scenarioId, summary, expected, data, reviewData, check) {
  const prefix = scenarioId + ": ";
  const scenario = summary.reviewScenario;
  check(summary.review?.active === true && summary.review?.scenarioId === scenarioId,
    prefix + "wrong active review route");
  check(scenario?.id === scenarioId, prefix + "review scenario metadata is missing");
  check(scenario?.targetTick === expected.targetTick && scenario?.paused === expected.authoredPaused,
    prefix + "authored tick/pause metadata changed");
  check(summary.initialPaused === expected.authoredPaused,
    prefix + "review did not launch with its authored pause state");
  check(summary.paused === true, prefix + "verifier did not freeze the review state");
  check(summary.stable === true, prefix + "paused world state changed while observed");
  const allowedDrift = expected.authoredPaused ? 0 : 2;
  check(summary.tick >= expected.targetTick && summary.tick <= expected.targetTick + allowedDrift,
    prefix + "live review tick drifted outside its pause window");
  check(summary.initialTick >= expected.targetTick && summary.initialTick <= expected.targetTick + allowedDrift,
    prefix + "initial live review tick drifted outside its pause window");
  check(summary.warningTick === summary.tick, prefix + "warning tick diverged from the world clock");
  check(summary.ownerId === "MERIDIAN", prefix + "warning owner provenance changed");
  check(summary.status === expected.status && summary.currentStageId === expected.stageId,
    prefix + "wrong warning stage state");
  check(same(summary.completedStageIds, stageDefinitions.slice(0, expected.stageCount)
    .map((entry) => entry.id)), prefix + "wrong completed stage sequence");
  check(summary.nextEventSequence === expected.stageCount + 1,
    prefix + "wrong deterministic warning event sequence");
  check(same(summary.eventLog.map((event) => event.type),
    stageDefinitions.slice(0, expected.stageCount).map((entry) => entry.type)),
  prefix + "wrong warning event sequence");
  check(summary.selectedOwnerId === "MERIDIAN" && summary.selectedAsset === "researchSensor",
    prefix + "Meridian sensor was not the selected review target");

  if (expected.includeDetection) {
    check(summary.scheduledStartTick === 4200, prefix + "wrong warning start tick");
    check(same(summary.sourceResearchDetection, expectedDetection()),
      prefix + "wrong canonical Research source");
    check(summary.research?.status === "UNUSUAL_READING" &&
      summary.research.detectedTick === 3600 && summary.research.eventLog?.length === 1,
    prefix + "canonical Research state is missing");
    const researchEvent = summary.research?.eventLog?.[0];
    check(researchEvent?.id === "research-event-001" && researchEvent.tick === 3600 &&
      researchEvent.factionId === "MERIDIAN" &&
      researchEvent.type === "MERIDIAN_ANOMALY_DETECTED" &&
      researchEvent.sourceContractId === "foundry-plates-01" &&
      researchEvent.sourceTradeEventId === "warnings-review-trade-event-004" &&
      researchEvent.sourceTradeCompletedTick === 3500,
    prefix + "Research event provenance changed");
  } else {
    check(summary.scheduledStartTick === null && summary.sourceResearchDetection === null,
      prefix + "unexpected warning source or schedule");
    check(summary.research?.status === "MONITORING" && summary.research?.eventLog?.length === 0,
      prefix + "reset/calm Research state changed");
  }

  for (let index = 0; index < expected.stageCount; index += 1) {
    const event = summary.eventLog[index];
    const stage = stageDefinitions[index];
    check(event?.id === `warning-event-${String(index + 1).padStart(3, "0")}` &&
      event.tick === stage.tick && event.type === stage.type && event.stageId === stage.id &&
      event.factionId === "MERIDIAN" && event.sourceResearchEventId === "research-event-001" &&
      event.sourceResearchDetectedTick === 3600 &&
      event.sourceContractId === "foundry-plates-01" &&
      event.sourceTradeEventId === "warnings-review-trade-event-004" &&
      event.sourceTradeCompletedTick === 3500,
    prefix + `warning event ${index + 1} provenance changed`);
  }

  check(summary.tradeStatus === "LOCKED" && summary.tradeStanding === 0 &&
    summary.tradeEvents.length === 0, prefix + "Warnings review mutated trade state");
  check(same(summary.resources, startingResources) && summary.transactions.length === 0 &&
    summary.placements.length === 0, prefix + "Warnings review mutated the player economy or map");
  check(summary.nextPlacementSequence === 1 && summary.nextTransactionSequence === 1,
    prefix + "Warnings review consumed player deterministic IDs");
  check(summary.foundryPhase === 0, prefix + "Warnings review advanced Foundry phase");
  if (expected.authoredPaused) {
    check(summary.foundryEvents.length === 0, prefix + "paused review advanced Foundry events");
  }
  check(same(summary.options, {
    panelOpen: false,
    musicVolume: 50,
    sfxVolume: 75,
    reducedFlash: false,
    reducedMotion: false
  }), prefix + "review changed initial preferences");
  check(summary.warningAudio?.musicVolume === 50 && summary.warningAudio?.sfxVolume === 75 &&
    summary.warningAudio?.stage === expected.status && summary.warningAudio?.clockPaused === true &&
    summary.warningAudio?.destroyed === false,
  prefix + "warning audio state did not mirror the paused authoritative stage");
  check(summary.warningsIntegrity === JSON.stringify(data), prefix + "warning data mutated in browser");
  check(summary.warningsReviewIntegrity === JSON.stringify(reviewData),
    prefix + "warning review data mutated in browser");
  if (expected.reset) {
    check(summary.tick <= 2 && summary.status === "CALM" && summary.eventLog.length === 0,
      prefix + "reset did not restore exact CALM warning state");
  }
}

function expectedDrawKeys(status, tick) {
  if (status === "CALM") return [];
  const keys = ["warningSignals"];
  if ([4200, 4350, 4500, 4650].includes(tick)) keys.unshift("sensorPulse");
  if (["SKY_SHIFT", "SHADOW_PASS", "SIGNAL_BREAKUP"].includes(status)) {
    keys.push("warningLight");
  }
  if (["SHADOW_PASS", "SIGNAL_BREAKUP"].includes(status)) keys.push("movingShadow");
  if (status === "SIGNAL_BREAKUP") keys.push("warningScanlines");
  return keys;
}

function validateRuntime(runtime, scenarioId, status, tick, check) {
  const prefix = runtime.label + ": ";
  const audit = runtime.canvasAudit;
  check(same(runtime.internalResolution, [480, 270]), prefix + "internal resolution changed");
  check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
    prefix + "Canvas is not displayed at an integer scale");
  check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
    prefix + "nearest-neighbor CSS rendering is inactive");
  check(runtime.cssCursor === "none", prefix + "operating-system cursor is visible");
  check(audit.drawCallCount > 0, prefix + "no live Canvas draws were observed");
  check(audit.smoothingViolations === 0, prefix + "Canvas image smoothing was enabled");
  check(audit.nonIntegerDrawCalls.length === 0, prefix + "non-integer Canvas geometry was drawn");
  check(audit.nonNativeScaleCalls.length === 0, prefix + "a Canvas sprite was resized");
  check(audit.nonIntegerTranslations.length === 0, prefix + "non-integer Canvas translation was used");

  for (const key of expectedDrawKeys(status, tick)) {
    const record = audit.warningAssetDraws[key];
    check(record?.count > 0, `${scenarioId}: ${key} was not drawn by the live warning renderer`);
    check(record?.samples?.every((draw) => draw.scale.every((value) => value === 1) &&
      [...draw.sourceRectangle, ...draw.destination].every(Number.isInteger)),
    `${scenarioId}: ${key} did not use native integer geometry`);
  }
}

async function auditOptionsPanel(page, baseline, report, check) {
  const beforeWorld = placementWorld(baseline);
  await page.keyboard.press("KeyO");
  await waitForSnapshot(page, (state) => state.options?.panelOpen === true, "options panel open");
  for (const key of ["Digit1", "Digit2", "Digit3", "Digit4"]) {
    await page.keyboard.press(key);
  }
  const expectedOptions = {
    panelOpen: true,
    musicVolume: 75,
    sfxVolume: 100,
    reducedFlash: true,
    reducedMotion: true
  };
  const changed = await waitForSnapshot(page, (state) => same(state.options, expectedOptions),
    "options controls");
  check(same(placementWorld(changed), beforeWorld),
    "options controls mutated the paused simulation/economy/map state");
  check(changed.warningAudio?.unlocked === true && changed.warningAudio.musicVolume === 75 &&
    changed.warningAudio.sfxVolume === 100 && changed.warningAudio.stage === "SIGNAL_BREAKUP" &&
    changed.warningAudio.clockPaused === true,
  "options volume controls did not update the isolated audio controller");
  await settle(page);
  report.captureChecks[optionsScreenshot] = await captureCanvas(page, optionsScreenshot);
  const runtime = await runtimeAudit(page, "options-panel-signal-breakup");
  report.runtimePhases.push(runtime);
  validateRuntime(runtime, "options-panel", "SIGNAL_BREAKUP", 4650, check);

  await page.keyboard.press("Shift+R");
  const reset = await waitForSnapshot(page, (state) =>
    state.warningsReview?.scenarioId === "signal-breakup" &&
    warningState(state)?.status === "SIGNAL_BREAKUP" &&
    clockState(state).tick === 4650 && same(state.options, expectedOptions),
  "warning review reset with preferences");
  await settle(page);
  const resetStable = await snapshot(page);
  check(same(resetStable.options, expectedOptions),
    "warning review reset did not preserve exact preferences");
  check(same(placementWorld(resetStable), beforeWorld),
    "warning review reset did not reconstruct the exact paused fixture");
  check(resetStable.warningAudio?.musicVolume === 75 && resetStable.warningAudio?.sfxVolume === 100 &&
    resetStable.warningAudio?.stage === "SIGNAL_BREAKUP" &&
    resetStable.warningAudio?.clockPaused === true,
  "warning review reset leaked into audio preferences");

  await page.keyboard.press("Escape");
  const closed = await waitForSnapshot(page, (state) => state.options?.panelOpen === false,
    "options panel close");
  check(same(closed.options, { ...expectedOptions, panelOpen: false }),
    "closing options changed saved preferences");
  check(same(placementWorld(closed), beforeWorld),
    "closing options mutated the paused simulation/economy/map state");
  report.optionsAudit = {
    changedOptions: changed.options,
    resetOptions: reset.options,
    closedOptions: closed.options,
    warningAudioAfterReset: resetStable.warningAudio,
    worldStableAcrossControls: same(placementWorld(changed), beforeWorld),
    worldReconstructedByReset: same(placementWorld(resetStable), beforeWorld)
  };
}

async function main() {
  let ownedServer = null;
  let browser = null;
  const failures = [];
  const browserErrors = [];
  const browserWarnings = [];
  const serverErrors = [];
  const responses = [];
  const report = {
    result: "failed",
    failures,
    server: { reused: false, startedByAudit: false },
    browser: { product: "Microsoft Edge", executablePath: edgePath },
    reviews: {},
    runtimePhases: [],
    captureChecks: {},
    optionsAudit: null,
    intermittentGlitchCoverage: {
      assetResponseRequired: true,
      frozenCaseDrawExpected: false,
      reason: "The exact SIGNAL_BREAKUP fixture is paused at tick 4650; strip displacement occurs only on ticks divisible by 20."
    },
    screenshots: screenshotNames.map((name) => "screenshots/" + name),
    browserErrors,
    browserWarnings,
    serverErrors,
    responses
  };
  let caughtError = null;
  const check = (condition, message) => { if (!condition) failures.push(message); };

  try {
    const [warningsData, reviewData] = await Promise.all([
      loadJson("data/warnings.json"),
      loadJson("data/warnings-review.json")
    ]);
    await mkdir(path.dirname(auditPath), { recursive: true });
    await mkdir(path.join(root, "screenshots"), { recursive: true });
    if (!existsSync(edgePath)) throw new Error("Microsoft Edge executable was not found: " + edgePath);
    if (await serverIsHealthy()) {
      report.server.reused = true;
    } else {
      ownedServer = spawn(process.execPath, ["scripts/dev-server.mjs"], {
        cwd: root,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true
      });
      report.server.startedByAudit = true;
      ownedServer.stderr.on("data", (chunk) => serverErrors.push(chunk.toString()));
      await waitForServer();
    }

    browser = await chromium.launch({
      executablePath: edgePath,
      headless: true,
      args: ["--no-first-run"]
    });

    for (const scenarioId of reviewIds) {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
      attachPageDiagnostics(page, scenarioId, browserErrors, browserWarnings, responses);
      await installCanvasAudit(page);
      try {
        const loaded = await loadFrozenWarningsReview(page, scenarioId);
        const summary = summarizeWarningSnapshot(
          loaded.state,
          loaded.initialPaused,
          loaded.initialTick,
          loaded.stable
        );
        report.reviews[scenarioId] = summary;
        validateWarningCase(
          scenarioId,
          summary,
          expectedCases[scenarioId],
          warningsData,
          reviewData,
          check
        );

        const screenshotName = screenshotByCase[scenarioId];
        if (screenshotName) {
          if (scenarioId !== "calm") await clearSelection(page);
          report.captureChecks[screenshotName] = await captureCanvas(page, screenshotName);
        }

        const runtime = await runtimeAudit(page, "review-" + scenarioId);
        report.runtimePhases.push(runtime);
        validateRuntime(runtime, scenarioId, expectedCases[scenarioId].status,
          expectedCases[scenarioId].targetTick, check);

        if (scenarioId === "signal-breakup") {
          await auditOptionsPanel(page, loaded.state, report, check);
        }
      } catch (error) {
        failures.push(scenarioId + ": " + error.message);
        report.reviews[scenarioId] = {
          ...(report.reviews[scenarioId] ?? {}),
          error: { message: error.message, stack: error.stack }
        };
      } finally {
        await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
        await page.close();
      }
    }

    const baselineIsolation = report.reviews["awaiting-warning"]?.worldIsolation;
    check(Boolean(baselineIsolation), "paused world-isolation baseline was not captured");
    if (baselineIsolation) {
      for (const scenarioId of reviewIds) {
        const summary = report.reviews[scenarioId];
        if (summary?.worldIsolation) {
          check(same(summary.worldIsolation, baselineIsolation),
            `${scenarioId}: warning review changed simulation/economy/map state outside Research/warnings/clock`);
        }
      }
    }

    check(Object.keys(report.captureChecks).length === screenshotNames.length,
      "not all six required live Canvas screenshots were captured");
    for (const relativePath of [...Object.values(requiredWarningAssets), ...requiredAudio]) {
      const matching = responses.filter((entry) => new URL(entry.url).pathname.endsWith("/" + relativePath));
      check(matching.length > 0, `real page did not request required asset/audio response: ${relativePath}`);
      check(matching.every((entry) => entry.status >= 200 && entry.status < 400),
        `asset/audio response failed: ${relativePath}`);
    }
    check(responses.some((entry) => new URL(entry.url).pathname.endsWith("/src/main.js") &&
      entry.status === 200), "real page did not load src/main.js successfully");
    check(browserErrors.length === 0,
      "browser console, page, response, request, asset, or audio errors occurred");
    check(serverErrors.length === 0, "development server errors occurred");
    report.result = failures.length === 0 ? "passed" : "failed";
  } catch (error) {
    caughtError = error;
    if (!failures.includes(error.message)) failures.push(error.message);
    report.error = { message: error.message, stack: error.stack };
    report.result = "failed";
  } finally {
    if (browser) await browser.close();
    if (ownedServer) {
      ownedServer.kill();
      await new Promise((resolve) => {
        if (ownedServer.exitCode !== null) resolve();
        else {
          ownedServer.once("exit", resolve);
          setTimeout(resolve, 1500);
        }
      });
    }
    await writeFile(auditPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  process.stdout.write(JSON.stringify({
    result: report.result,
    failures,
    server: report.server,
    browser: report.browser,
    reviewCount: reviewIds.filter((id) => report.reviews[id] && !report.reviews[id].error).length,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount,
      warningDrawCounts: Object.fromEntries(Object.entries(entry.canvasAudit.warningAssetDraws)
        .map(([key, value]) => [key, value.count]))
    })),
    screenshots: report.screenshots,
    responseCount: responses.length,
    browserErrorCount: browserErrors.length,
    browserWarningCount: browserWarnings.length
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-12 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
