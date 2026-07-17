/* Exercise Milestone 13 through the real index.html Canvas application in Microsoft Edge. */

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-13-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);

const stages = Object.freeze([
  Object.freeze({ id: "ASTEROID_VISIBLE", tick: 4660, type: "FINALE_ASTEROID_VISIBLE" }),
  Object.freeze({ id: "INCOMING_CONFIRMED", tick: 4680, type: "FINALE_INCOMING_CONFIRMED" }),
  Object.freeze({ id: "SYSTEM_FAILURE", tick: 4700, type: "FINALE_SYSTEM_FAILURE" }),
  Object.freeze({ id: "NEAR_IMPACT", tick: 4715, type: "FINALE_NEAR_IMPACT" }),
  Object.freeze({ id: "IMPACT", tick: 4720, type: "FINALE_IMPACT" }),
  Object.freeze({ id: "DESTROYED", tick: 4724, type: "FINALE_DESTROYED" }),
  Object.freeze({ id: "ENDING", tick: 4730, type: "FINALE_ENDING" })
]);

const reviewIds = Object.freeze([
  "asteroid-visible",
  "incoming-confirmed",
  "near-impact",
  "impact",
  "destroyed",
  "ending",
  "ending-reduced-motion",
  "ending-reduced-flash"
]);

const expectedCases = Object.freeze({
  "asteroid-visible": { tick: 4660, stageCount: 1 },
  "incoming-confirmed": { tick: 4680, stageCount: 2 },
  "near-impact": { tick: 4715, stageCount: 4 },
  impact: { tick: 4720, stageCount: 5 },
  destroyed: { tick: 4724, stageCount: 6 },
  ending: { tick: 4730, stageCount: 7 },
  "ending-reduced-motion": { tick: 4730, stageCount: 7, reducedMotion: true },
  "ending-reduced-flash": { tick: 4730, stageCount: 7, reducedFlash: true }
});

const screenshotsByCase = Object.freeze({
  "asteroid-visible": "milestone-13-asteroid-visible.png",
  "near-impact": "milestone-13-near-impact.png",
  impact: "milestone-13-impact.png",
  destroyed: "milestone-13-destroyed.png",
  ending: "milestone-13-ending.png",
  "ending-reduced-motion": "milestone-13-ending-reduced-motion.png"
});
const screenshotNames = Object.freeze(Object.values(screenshotsByCase));

const catastropheAssets = Object.freeze({
  asteroidEntry: Object.freeze({
    path: "assets/visual/asteroid/asteroid_entry.png", width: 768, height: 96, transparent: true
  }),
  impactSequence: Object.freeze({
    path: "assets/visual/asteroid/impact_sequence.png", width: 1120, height: 160, transparent: true
  }),
  finalDebris: Object.freeze({
    path: "assets/visual/effects/final_debris.png", width: 288, height: 40, transparent: true
  }),
  destroyedWorld: Object.freeze({
    path: "assets/visual/effects/destroyed_world.png", width: 448, height: 192, transparent: false
  }),
  endingSignalLost: Object.freeze({
    path: "assets/visual/ui/ending_signal_lost.png", width: 480, height: 270, transparent: false
  })
});

const finaleAudio = Object.freeze([
  "audio/music/asteroid_approach.wav",
  "audio/music/finale_escalation.wav",
  "audio/sfx/impact.wav",
  "audio/sfx/terminal_signal_loss.wav"
]);

const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function worldOf(state) {
  return state.placementWorld ?? {};
}

function finaleOf(state) {
  return state.finale ?? worldOf(state).finale ?? null;
}

function warningOf(state) {
  return state.warnings ?? worldOf(state).warnings ?? null;
}

function researchOf(state) {
  return state.research ?? worldOf(state).research ?? null;
}

function clockOf(state) {
  return worldOf(state).clock ?? state.production?.clock ?? {};
}

function resourcesOf(state) {
  return Object.fromEntries((worldOf(state).resources ?? []).map((entry) => [entry.id, entry.quantity]));
}

function withoutReviewMarker(finale) {
  const value = clone(finale);
  delete value.review;
  return value;
}

function outsideFinaleChain(state) {
  const world = clone(worldOf(state));
  delete world.clock;
  delete world.research;
  delete world.warnings;
  delete world.finale;
  return world;
}

function frozenGameplaySnapshot(state) {
  const world = clone(worldOf(state));
  delete world.clock;
  delete world.finale;
  return world;
}

async function loadJson(relativePath) {
  return JSON.parse(await readFile(path.join(root, relativePath), "utf8"));
}

async function serverIsHealthy() {
  try {
    const paths = ["", "src/main.js", "data/finale.json", "data/finale-review.json"];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(2000) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const mainSource = await responses[1].text();
    const finale = await responses[2].json();
    const review = await responses[3].json();
    return html.includes("src/main.js") && mainSource.includes("createFinaleReviewWorld") &&
      mainSource.includes("finaleAcceptanceMode") && finale.stages?.length === 7 &&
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

function attachPageDiagnostics(page, label, errors, warnings, responses) {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`${label} console: ${message.text()}`);
    if (message.type() === "warning") warnings.push(`${label} console: ${message.text()}`);
  });
  page.on("pageerror", (error) => errors.push(`${label} pageerror: ${error.message}`));
  page.on("requestfailed", (request) => errors.push(`${label} requestfailed: ${request.url()} ` +
    (request.failure()?.errorText ?? "unknown")));
  page.on("response", (response) => {
    const entry = {
      label,
      status: response.status(),
      url: response.url(),
      resourceType: response.request().resourceType()
    };
    responses.push(entry);
    if (entry.status >= 400) errors.push(`${label} response: ${entry.status} ${entry.url}`);
  });
}

async function installCanvasAudit(page, holdAnimationFrames = true) {
  await page.addInitScript(({ hold }) => {
    const nativeRequestAnimationFrame = window.requestAnimationFrame.bind(window);
    const nativeCancelAnimationFrame = window.cancelAnimationFrame.bind(window);
    let framesHeld = hold;
    let heldSequence = -1;
    let heldFrames = [];
    window.requestAnimationFrame = (callback) => {
      if (!framesHeld) return nativeRequestAnimationFrame(callback);
      const id = heldSequence;
      heldSequence -= 1;
      heldFrames.push({ id, callback });
      return id;
    };
    window.cancelAnimationFrame = (id) => {
      if (id >= 0) return nativeCancelAnimationFrame(id);
      heldFrames = heldFrames.filter((entry) => entry.id !== id);
    };
    window.__releaseAcceptanceFrames = () => {
      if (!framesHeld) return false;
      framesHeld = false;
      const queued = heldFrames;
      heldFrames = [];
      queued.forEach(({ callback }) => nativeRequestAnimationFrame(callback));
      return true;
    };

    const definitions = [
      ["asteroidEntry", /asteroid_entry\.png/],
      ["impactSequence", /impact_sequence\.png/],
      ["finalDebris", /final_debris\.png/],
      ["destroyedWorld", /destroyed_world\.png/],
      ["endingSignalLost", /ending_signal_lost\.png/]
    ];
    const prototype = CanvasRenderingContext2D.prototype;
    const originalDrawImage = prototype.drawImage;
    const originalTranslate = prototype.translate;
    window.__canvasAcceptanceAudit = {
      drawCallCount: 0,
      smoothingViolations: 0,
      nonIntegerDrawCalls: [],
      nonNativeScaleCalls: [],
      nonIntegerTranslations: [],
      catastropheAssetDraws: Object.fromEntries(definitions.map(([key]) => [key, {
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
          audit.nonIntegerDrawCalls.length < 40) {
        audit.nonIntegerDrawCalls.push({ source, sourceRectangle, destination, scale });
      }
      if (!scale.every((value) => value === 1) && audit.nonNativeScaleCalls.length < 40) {
        audit.nonNativeScaleCalls.push({ source, sourceRectangle, destination, scale });
      }
      const matched = definitions.find(([, expression]) => expression.test(source));
      if (matched) {
        const record = audit.catastropheAssetDraws[matched[0]];
        record.count += 1;
        if (record.samples.length < 20) {
          record.samples.push({ source, naturalSize: [imageWidth, imageHeight], sourceRectangle,
            destination, scale });
        }
      }
      return originalDrawImage.call(this, image, ...args);
    };
    prototype.translate = function patchedTranslate(x, y) {
      if ((!Number.isInteger(x) || !Number.isInteger(y)) &&
          window.__canvasAcceptanceAudit.nonIntegerTranslations.length < 40) {
        window.__canvasAcceptanceAudit.nonIntegerTranslations.push([x, y]);
      }
      return originalTranslate.call(this, x, y);
    };
  }, { hold: holdAnimationFrames });
}

async function snapshot(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function waitForSnapshot(page, predicate, label, timeout = 10000) {
  const deadline = Date.now() + timeout;
  let latest = null;
  while (Date.now() < deadline) {
    latest = await snapshot(page);
    if (predicate(latest)) return latest;
    await page.waitForTimeout(10);
  }
  throw new Error("Timed out waiting for " + label + ". Latest: " + JSON.stringify(latest));
}

async function settle(page, milliseconds = 30) {
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  ));
  if (milliseconds) await page.waitForTimeout(milliseconds);
}

async function loadHeldPage(page, route, readyPredicate, label) {
  await page.goto(baseUrl + route, { waitUntil: "load" });
  await page.waitForFunction(() => Boolean(window.__redirectLoop?.getSnapshot), null, { polling: 20 });
  await page.locator("#game").focus();
  const initial = await snapshot(page);
  if (!readyPredicate(initial)) {
    throw new Error(label + " did not initialize at its exact held boundary: " + JSON.stringify(initial));
  }
  return initial;
}

async function loadFinaleReview(page, scenarioId) {
  const expected = expectedCases[scenarioId];
  const initial = await loadHeldPage(
    page,
    `?debug=1&review=finale&case=${encodeURIComponent(scenarioId)}`,
    (state) => state.finaleReview?.active === true &&
      state.finaleReview.scenarioId === scenarioId && clockOf(state).tick === expected.tick &&
      clockOf(state).paused === true,
    scenarioId
  );
  await page.evaluate(() => window.__releaseAcceptanceFrames());
  await settle(page, 40);
  const state = await waitForSnapshot(page, (candidate) =>
    candidate.finaleReview?.active === true && candidate.finaleReview.scenarioId === scenarioId &&
      clockOfForBrowser(candidate).tick === expected.tick &&
      candidate.finaleAudio?.currentStageId === stagesForBrowser(expected.stageCount),
  scenarioId + " settled review");
  const before = await snapshot(page);
  await page.waitForTimeout(180);
  const after = await snapshot(page);
  return { initial, state: after, stable: same(before.placementWorld, after.placementWorld) };

  function clockOfForBrowser(candidate) {
    return candidate.placementWorld?.clock ?? candidate.production?.clock ?? {};
  }
  function stagesForBrowser(count) {
    return stages[count - 1].id;
  }
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  const colors = new Set();
  let opaque = 0;
  let readable = 0;
  for (let offset = 0; offset < png.data.length; offset += 4) {
    const red = png.data[offset];
    const green = png.data[offset + 1];
    const blue = png.data[offset + 2];
    const alpha = png.data[offset + 3];
    if (alpha > 0) opaque += 1;
    if (alpha > 0 && Math.max(red, green, blue) >= 24) readable += 1;
    if (alpha > 0 && colors.size < 2048) colors.add(`${red},${green},${blue},${alpha}`);
  }
  const pixels = png.width * png.height;
  return {
    width: png.width,
    height: png.height,
    opaqueRatio: opaque / pixels,
    readableRatio: readable / pixels,
    distinctOpaqueColors: colors.size
  };
}

async function captureCanvas(page, name) {
  await settle(page, 20);
  const dataUrl = await page.evaluate(() => window.__redirectLoop.getFrameDataUrl());
  const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  await writeFile(screenshotPath(name), buffer);
  const quality = screenshotQuality(buffer);
  if (quality.width !== 480 || quality.height !== 270 || quality.opaqueRatio < 0.999 ||
      quality.readableRatio < 0.12 || quality.distinctOpaqueColors < 16) {
    throw new Error("Live Canvas screenshot failed quality checks: " + name + " " +
      JSON.stringify(quality));
  }
  return quality;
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
      imageSmoothingEnabled: canvas.getContext("2d").imageSmoothingEnabled,
      canvasAudit: window.__canvasAcceptanceAudit
    };
  }, label);
}

function expectedAssetDraws(stageId) {
  if (["ASTEROID_VISIBLE", "INCOMING_CONFIRMED", "SYSTEM_FAILURE", "NEAR_IMPACT"].includes(stageId)) {
    return stageId === "SYSTEM_FAILURE" || stageId === "NEAR_IMPACT" ?
      ["asteroidEntry", "finalDebris"] : ["asteroidEntry"];
  }
  if (stageId === "IMPACT") return ["impactSequence", "finalDebris"];
  if (stageId === "DESTROYED") return ["destroyedWorld", "impactSequence", "finalDebris"];
  if (stageId === "ENDING") return ["endingSignalLost"];
  return [];
}

function validateRuntime(runtime, stageId, check) {
  const prefix = runtime.label + ": ";
  const audit = runtime.canvasAudit;
  check(same(runtime.internalResolution, [480, 270]), prefix + "internal resolution changed");
  check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
    prefix + "Canvas is not displayed at integer scale");
  check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
    prefix + "nearest-neighbor CSS rendering is inactive");
  check(runtime.cssCursor === "none", prefix + "operating-system cursor is visible");
  check(runtime.imageSmoothingEnabled === false, prefix + "final Canvas smoothing is enabled");
  check(audit.drawCallCount > 0, prefix + "no real Canvas draws were observed");
  check(audit.smoothingViolations === 0, prefix + "a draw ran with image smoothing enabled");
  check(audit.nonIntegerDrawCalls.length === 0, prefix + "non-integer Canvas geometry was drawn");
  check(audit.nonNativeScaleCalls.length === 0, prefix + "a sprite was resized from its native pixels");
  check(audit.nonIntegerTranslations.length === 0, prefix + "a fractional Canvas translation was used");
  for (const key of expectedAssetDraws(stageId)) {
    const record = audit.catastropheAssetDraws[key];
    check(record?.count > 0, prefix + `${key} was not drawn by the real finale renderer`);
    check(record?.samples?.every((entry) => entry.scale.every((value) => value === 1) &&
      [...entry.sourceRectangle, ...entry.destination].every(Number.isInteger)),
    prefix + `${key} did not use native integer geometry`);
  }
}

function validateCanonicalChain(state, stageCount, sourceTradeEventId, check, prefix) {
  const research = researchOf(state);
  const warnings = warningOf(state);
  const finale = finaleOf(state);
  check(research?.status === "UNUSUAL_READING" && research.detectedTick === 3600 &&
    research.eventLog?.length === 1, prefix + "canonical Research detection is missing");
  const researchEvent = research?.eventLog?.[0];
  check(researchEvent?.id === "research-event-001" && researchEvent.tick === 3600 &&
    researchEvent.type === "MERIDIAN_ANOMALY_DETECTED" && researchEvent.factionId === "MERIDIAN" &&
    researchEvent.sourceContractId === "foundry-plates-01" &&
    researchEvent.sourceTradeEventId === sourceTradeEventId &&
    researchEvent.sourceTradeCompletedTick === 3500,
  prefix + "Research provenance changed");
  check(warnings?.status === "SIGNAL_BREAKUP" && warnings.currentStageId === "SIGNAL_BREAKUP" &&
    warnings.eventLog?.length === 4 && warnings.nextEventSequence === 5,
  prefix + "canonical warning chain is missing");
  const warningEvent = warnings?.eventLog?.[3];
  check(warningEvent?.id === "warning-event-004" && warningEvent.tick === 4650 &&
    warningEvent.type === "WARNING_SIGNAL_BREAKUP" &&
    warningEvent.sourceResearchEventId === "research-event-001" &&
    warningEvent.sourceContractId === "foundry-plates-01" &&
    warningEvent.sourceTradeEventId === sourceTradeEventId &&
    warningEvent.sourceTradeCompletedTick === 3500,
  prefix + "warning provenance changed");
  check(same(finale?.completedStageIds, stages.slice(0, stageCount).map((entry) => entry.id)),
    prefix + "completed finale stages changed");
  check(same(finale?.eventLog?.map((entry) => entry.type),
    stages.slice(0, stageCount).map((entry) => entry.type)), prefix + "finale event order changed");
  check(finale?.nextEventSequence === stageCount + 1, prefix + "finale event sequence changed");
  const source = finale?.sourceWarningEvent;
  check(source?.eventId === "warning-event-004" && source.eventTick === 4650 &&
    source.eventType === "WARNING_SIGNAL_BREAKUP" && source.stageId === "SIGNAL_BREAKUP" &&
    source.factionId === "MERIDIAN" && source.sourceResearchEventId === "research-event-001" &&
    source.sourceResearchDetectedTick === 3600 && source.sourceContractId === "foundry-plates-01" &&
    source.sourceTradeEventId === sourceTradeEventId && source.sourceTradeCompletedTick === 3500,
  prefix + "finale source warning changed");
  for (let index = 0; index < stageCount; index += 1) {
    const event = finale.eventLog[index];
    const stage = stages[index];
    check(event?.id === `finale-event-${String(index + 1).padStart(3, "0")}` &&
      event.tick === stage.tick && event.type === stage.type && event.stageId === stage.id &&
      event.sourceWarningEventId === "warning-event-004" &&
      event.sourceWarningEventType === "WARNING_SIGNAL_BREAKUP" &&
      event.sourceWarningEventTick === 4650 && event.sourceWarningStageId === "SIGNAL_BREAKUP" &&
      event.sourceWarningFactionId === "MERIDIAN" &&
      event.sourceResearchEventId === "research-event-001" &&
      event.sourceResearchDetectedTick === 3600 && event.sourceContractId === "foundry-plates-01" &&
      event.sourceTradeEventId === sourceTradeEventId && event.sourceTradeCompletedTick === 3500,
    prefix + `finale event ${index + 1} timing or provenance changed`);
  }
}

function summarizeReview(state, stable) {
  const finale = finaleOf(state);
  return {
    route: state.finaleReview,
    scenario: state.finaleReviewScenario,
    tick: clockOf(state).tick,
    paused: clockOf(state).paused,
    stable,
    status: finale.status,
    stageId: finale.currentStageId,
    completedStageIds: finale.completedStageIds,
    eventLog: finale.eventLog,
    gameplayStoppedTick: finale.gameplayStoppedTick,
    destroyedTick: finale.destroyedTick,
    endingTick: finale.endingTick,
    terminal: finale.terminal,
    options: state.options,
    finaleAudio: state.finaleAudio,
    resources: resourcesOf(state),
    trade: state.trade,
    worldIsolation: outsideFinaleChain(state),
    finaleIntegrity: state.finaleIntegrity,
    finaleReviewIntegrity: state.finaleReviewIntegrity
  };
}

function validateReview(scenarioId, loaded, finaleData, reviewData, check) {
  const expected = expectedCases[scenarioId];
  const state = loaded.state;
  const summary = summarizeReview(state, loaded.stable);
  const prefix = scenarioId + ": ";
  const expectedStage = stages[expected.stageCount - 1];
  check(loaded.initial.finaleReview?.active === true &&
    loaded.initial.finaleReview.scenarioId === scenarioId, prefix + "wrong review route");
  check(clockOf(loaded.initial).tick === expected.tick && clockOf(loaded.initial).paused === true,
    prefix + "fixture did not begin frozen on its exact tick");
  check(summary.tick === expected.tick && summary.paused === true && summary.stable === true,
    prefix + "fixture was not stable on its exact frozen boundary");
  check(summary.scenario?.id === scenarioId && summary.scenario.targetTick === expected.tick &&
    summary.scenario.paused === true, prefix + "scenario metadata changed");
  check(summary.status === expectedStage.id && summary.stageId === expectedStage.id,
    prefix + "wrong finale status or stage");
  check(summary.gameplayStoppedTick === (expected.stageCount >= 5 ? 4720 : null),
    prefix + "gameplay-stop boundary changed");
  check(summary.destroyedTick === (expected.stageCount >= 6 ? 4724 : null),
    prefix + "destruction boundary changed");
  check(summary.endingTick === (expected.stageCount >= 7 ? 4730 : null) &&
    summary.terminal === (expected.stageCount >= 7), prefix + "ending boundary changed");
  validateCanonicalChain(state, expected.stageCount, "finale-review-trade-event-004", check, prefix);
  const expectedOptions = {
    panelOpen: false,
    musicVolume: 50,
    sfxVolume: 75,
    reducedFlash: expected.reducedFlash === true,
    reducedMotion: expected.reducedMotion === true
  };
  check(same(summary.options, expectedOptions), prefix + "presentation override changed");
  check(!/reducedFlash|reducedMotion/.test(JSON.stringify(worldOf(state))),
    prefix + "presentation preferences leaked into simulation state");
  check(summary.finaleAudio?.musicVolume === 50 && summary.finaleAudio?.sfxVolume === 75 &&
    summary.finaleAudio?.currentStageId === expectedStage.id &&
    summary.finaleAudio?.clockPaused === true &&
    summary.finaleAudio?.handledEventCount === expected.stageCount,
  prefix + "finale audio did not mirror the frozen authoritative state");
  check(same(summary.resources, startingResources), prefix + "fixture mutated player resources");
  check(summary.trade?.status === "LOCKED" && summary.trade?.standingByFaction?.FOUNDRY === 0 &&
    summary.trade?.eventLog?.length === 0, prefix + "fixture mutated trade state");
  check(summary.finaleIntegrity === JSON.stringify(finaleData), prefix + "finale data mutated in browser");
  check(summary.finaleReviewIntegrity === JSON.stringify(reviewData),
    prefix + "finale review data mutated in browser");
  return summary;
}

async function verifyFixtureReset(page, scenarioId, beforeState, check) {
  const beforeWorld = clone(worldOf(beforeState));
  const beforeOptions = clone(beforeState.options);
  await page.keyboard.press("Shift+KeyR");
  const reset = await waitForSnapshot(page, (state) =>
    state.finaleReview?.scenarioId === scenarioId && clockOf(state).tick === expectedCases[scenarioId].tick &&
    same(worldOf(state), beforeWorld) && same(state.options, beforeOptions),
  scenarioId + " Shift+R reset");
  check(same(worldOf(reset), beforeWorld), scenarioId + ": Shift+R did not reconstruct the exact fixture");
  check(same(reset.options, beforeOptions), scenarioId + ": Shift+R changed presentation preferences");
  return { exactWorld: true, options: reset.options };
}

async function verifyIndependentAudioOptions(page, beforeState, check) {
  const world = clone(worldOf(beforeState));
  await page.keyboard.press("KeyO");
  await waitForSnapshot(page, (state) => state.options?.panelOpen === true, "finale options open");
  await page.keyboard.press("Digit1");
  const musicChanged = await waitForSnapshot(page, (state) =>
    state.options?.musicVolume === 75 && state.options?.sfxVolume === 75 &&
    state.finaleAudio?.musicVolume === 75 && state.finaleAudio?.sfxVolume === 75,
  "independent music volume");
  check(same(worldOf(musicChanged), world), "music volume changed simulation state");
  await page.keyboard.press("Digit2");
  const sfxChanged = await waitForSnapshot(page, (state) =>
    state.options?.musicVolume === 75 && state.options?.sfxVolume === 100 &&
    state.finaleAudio?.musicVolume === 75 && state.finaleAudio?.sfxVolume === 100,
  "independent SFX volume");
  check(same(worldOf(sfxChanged), world), "SFX volume changed simulation state");
  await page.keyboard.press("Escape");
  const closed = await waitForSnapshot(page, (state) => state.options?.panelOpen === false,
    "finale options close");
  check(closed.options.musicVolume === 75 && closed.options.sfxVolume === 100,
    "closing options changed independent audio values");
  return {
    afterMusicKey: musicChanged.options,
    audioAfterMusicKey: musicChanged.finaleAudio,
    afterSfxKey: sfxChanged.options,
    audioAfterSfxKey: sfxChanged.finaleAudio,
    worldStable: same(worldOf(closed), world)
  };
}

async function inspectCatastropheFiles(check) {
  const result = {};
  for (const [key, definition] of Object.entries(catastropheAssets)) {
    const buffer = await readFile(path.join(root, definition.path));
    const png = PNG.sync.read(buffer);
    let transparentPixels = 0;
    let magentaPixels = 0;
    for (let offset = 0; offset < png.data.length; offset += 4) {
      if (png.data[offset + 3] === 0) transparentPixels += 1;
      if (png.data[offset] === 255 && png.data[offset + 1] === 0 && png.data[offset + 2] === 255 &&
          png.data[offset + 3] > 0) magentaPixels += 1;
    }
    result[key] = {
      path: definition.path,
      dimensions: [png.width, png.height],
      transparentPixels,
      magentaPixels
    };
    check(png.width === definition.width && png.height === definition.height,
      `${definition.path}: native dimensions changed`);
    check(magentaPixels === 0, `${definition.path}: visible magenta-key pixels remain`);
    if (definition.transparent) {
      check(transparentPixels > 0, `${definition.path}: expected transparent background is opaque`);
    }
  }
  return result;
}

async function inspectFinaleAudioFiles(check) {
  const result = {};
  for (const relativePath of finaleAudio) {
    const buffer = await readFile(path.join(root, relativePath));
    result[relativePath] = {
      riff: buffer.toString("ascii", 0, 4),
      wave: buffer.toString("ascii", 8, 12),
      channels: buffer.readUInt16LE(22),
      sampleRate: buffer.readUInt32LE(24),
      bitsPerSample: buffer.readUInt16LE(34),
      frames: buffer.readUInt32LE(40) / 2
    };
    const entry = result[relativePath];
    check(entry.riff === "RIFF" && entry.wave === "WAVE", relativePath + ": invalid WAV header");
    check(entry.channels === 1 && entry.sampleRate === 22050 && entry.bitsPerSample === 16,
      relativePath + ": expected mono 16-bit 22050 Hz master");
    check(Number.isInteger(entry.frames) && entry.frames > 0, relativePath + ": empty WAV master");
  }
  return result;
}

async function loadCleanBaseline(browser, diagnostics) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  attachPageDiagnostics(page, "clean-baseline", diagnostics.errors, diagnostics.warnings,
    diagnostics.responses);
  await installCanvasAudit(page, true);
  try {
    const state = await loadHeldPage(page, "?debug=1",
      (candidate) => clockOf(candidate).tick === 0 && clockOf(candidate).paused === false &&
        finaleOf(candidate)?.status === "DORMANT",
    "clean baseline");
    return state;
  } finally {
    await page.close();
  }
}

async function verifyContinuousFinale(browser, baseline, diagnostics, report, check) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  attachPageDiagnostics(page, "continuous-finale", diagnostics.errors, diagnostics.warnings,
    diagnostics.responses);
  await installCanvasAudit(page, true);
  try {
    const initial = await loadHeldPage(page, "?debug=1&acceptance=finale",
      (state) => state.finaleAcceptanceMode === true && state.finaleReview?.active === false &&
        clockOf(state).tick === 4660 && clockOf(state).paused === false &&
        finaleOf(state)?.currentStageId === "ASTEROID_VISIBLE",
    "continuous finale");
    validateCanonicalChain(initial, 1, "finale-review-trade-event-004", check,
      "continuous ASTEROID_VISIBLE: ");
    const observed = [{ stageId: "ASTEROID_VISIBLE", tick: 4660, eventLog: finaleOf(initial).eventLog }];
    await page.evaluate(() => window.__releaseAcceptanceFrames());

    for (const stage of stages.slice(1, 4)) {
      const state = await waitForSnapshot(page, (candidate) =>
        clockOf(candidate).tick === stage.tick && finaleOf(candidate)?.currentStageId === stage.id,
      "continuous " + stage.id, 12000);
      validateCanonicalChain(state, stages.indexOf(stage) + 1,
        "finale-review-trade-event-004", check, `continuous ${stage.id}: `);
      observed.push({ stageId: stage.id, tick: clockOf(state).tick,
        eventLog: finaleOf(state).eventLog });
    }

    const beforeImpact = await waitForSnapshot(page, (state) =>
      clockOf(state).tick === 4719 && finaleOf(state)?.currentStageId === "NEAR_IMPACT",
    "continuous tick 4719", 5000);
    const gameplayAt4719 = frozenGameplaySnapshot(beforeImpact);
    check(finaleOf(beforeImpact).gameplayStoppedTick === null,
      "continuous finale stopped gameplay before tick 4720");

    for (const stage of stages.slice(4)) {
      const state = await waitForSnapshot(page, (candidate) =>
        clockOf(candidate).tick === stage.tick && finaleOf(candidate)?.currentStageId === stage.id,
      "continuous " + stage.id, 5000);
      validateCanonicalChain(state, stages.indexOf(stage) + 1,
        "finale-review-trade-event-004", check, `continuous ${stage.id}: `);
      observed.push({ stageId: stage.id, tick: clockOf(state).tick,
        eventLog: finaleOf(state).eventLog });
    }

    const ending = await snapshot(page);
    check(clockOf(ending).tick === 4730 && clockOf(ending).paused === true,
      "continuous ending did not freeze its clock at tick 4730");
    check(finaleOf(ending).terminal === true && finaleOf(ending).gameplayStoppedTick === 4720 &&
      finaleOf(ending).destroyedTick === 4724 && finaleOf(ending).endingTick === 4730,
    "continuous terminal boundaries changed");
    check(same(frozenGameplaySnapshot(ending), gameplayAt4719),
      "economy, factions, trade, Research, or warnings changed after tick 4719");
    check(ending.finaleAudio?.handledEventCount === 7 &&
      ending.finaleAudio?.currentStageId === "ENDING", "continuous finale audio missed an event");

    const runtime = await runtimeAudit(page, "continuous-4660-to-4730");
    report.runtimePhases.push(runtime);
    validateRuntime(runtime, "ENDING", check);
    for (const key of Object.keys(catastropheAssets)) {
      check(runtime.canvasAudit.catastropheAssetDraws[key]?.count > 0,
        `continuous finale never drew ${key}`);
    }

    await page.keyboard.press("Enter");
    const restarted = await snapshot(page);
    check(clockOf(restarted).tick === 0 && clockOf(restarted).speed === 1 &&
      clockOf(restarted).paused === false && clockOf(restarted).accumulatorMicroseconds === 0,
    "Enter restart did not return the exact opening clock");
    check(same(worldOf(restarted), worldOf(baseline)),
      "Enter restart did not reconstruct the exact clean tick-zero world");
    check(finaleOf(restarted)?.status === "DORMANT" && finaleOf(restarted).sourceWarningEvent === null &&
      finaleOf(restarted).currentStageId === null && finaleOf(restarted).completedStageIds.length === 0 &&
      finaleOf(restarted).eventLog.length === 0 && finaleOf(restarted).nextEventSequence === 1,
    "Enter restart retained finale state");
    check(warningOf(restarted)?.status === "CALM" && warningOf(restarted).eventLog.length === 0 &&
      warningOf(restarted).nextEventSequence === 1, "Enter restart retained warning state");
    check(researchOf(restarted)?.status === "MONITORING" &&
      researchOf(restarted).eventLog.length === 0 && researchOf(restarted).nextEventSequence === 1,
    "Enter restart retained Research state");
    check(restarted.trade?.status === "LOCKED" && restarted.trade.eventLog.length === 0 &&
      restarted.trade.standingByFaction?.FOUNDRY === 0,
    "Enter restart retained trade state or standing");
    check(same(restarted.options, baseline.options),
      "clean restart unexpectedly changed presentation preferences");
    report.continuous = {
      observedStages: observed.map((entry) => ({
        stageId: entry.stageId,
        tick: entry.tick,
        eventIds: entry.eventLog.map((event) => event.id)
      })),
      gameplayFrozenFromTick: finaleOf(ending).gameplayStoppedTick,
      endingTick: clockOf(ending).tick,
      enterRestartTick: clockOf(restarted).tick,
      exactCleanWorld: same(worldOf(restarted), worldOf(baseline)),
      noRetainedFinaleState: finaleOf(restarted).eventLog.length === 0,
      noRetainedWarningState: warningOf(restarted).eventLog.length === 0,
      noRetainedResearchState: researchOf(restarted).eventLog.length === 0,
      noRetainedTradeState: restarted.trade.eventLog.length === 0
    };
  } finally {
    await page.waitForLoadState("networkidle", { timeout: 3000 }).catch(() => {});
    await page.close();
  }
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
    fixtureResets: {},
    continuous: null,
    runtimePhases: [],
    captureChecks: {},
    audioOptionsAudit: null,
    assetFiles: null,
    audioFiles: null,
    screenshots: screenshotNames.map((name) => "screenshots/" + name),
    browserErrors,
    browserWarnings,
    serverErrors,
    responses
  };
  const diagnostics = { errors: browserErrors, warnings: browserWarnings, responses };
  const check = (condition, message) => { if (!condition) failures.push(message); };
  let caughtError = null;

  try {
    const [finaleData, reviewData] = await Promise.all([
      loadJson("data/finale.json"),
      loadJson("data/finale-review.json")
    ]);
    check(same(finaleData.stages.map(({ id, tick, eventType }) => ({ id, tick, type: eventType })),
      stages), "data/finale.json no longer has the exact seven-stage schedule");
    check(same(reviewData.scenarios.map((entry) => entry.id), reviewIds),
      "data/finale-review.json no longer has the exact eight review fixtures");
    await mkdir(path.dirname(auditPath), { recursive: true });
    await mkdir(path.join(root, "screenshots"), { recursive: true });
    report.assetFiles = await inspectCatastropheFiles(check);
    report.audioFiles = await inspectFinaleAudioFiles(check);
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

    const baseline = await loadCleanBaseline(browser, diagnostics);
    report.cleanBaseline = {
      tick: clockOf(baseline).tick,
      options: baseline.options,
      resources: resourcesOf(baseline),
      finale: finaleOf(baseline),
      warnings: warningOf(baseline),
      research: researchOf(baseline),
      trade: baseline.trade
    };

    let isolationBaseline = null;
    let ordinaryEndingFinale = null;
    for (const scenarioId of reviewIds) {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
      attachPageDiagnostics(page, scenarioId, browserErrors, browserWarnings, responses);
      await installCanvasAudit(page, true);
      try {
        const loaded = await loadFinaleReview(page, scenarioId);
        const summary = validateReview(scenarioId, loaded, finaleData, reviewData, check);
        report.reviews[scenarioId] = summary;
        if (isolationBaseline === null) isolationBaseline = summary.worldIsolation;
        else check(same(summary.worldIsolation, isolationBaseline),
          scenarioId + ": fixture changed world state outside the canonical finale chain");

        if (scenarioId === "ending") ordinaryEndingFinale = withoutReviewMarker(finaleOf(loaded.state));
        if (scenarioId === "ending-reduced-motion" || scenarioId === "ending-reduced-flash") {
          check(same(withoutReviewMarker(finaleOf(loaded.state)), ordinaryEndingFinale),
            scenarioId + ": accessibility override changed deterministic finale state");
        }

        const screenshotName = screenshotsByCase[scenarioId];
        if (screenshotName) {
          report.captureChecks[screenshotName] = await captureCanvas(page, screenshotName);
        }
        const runtime = await runtimeAudit(page, "review-" + scenarioId);
        report.runtimePhases.push(runtime);
        validateRuntime(runtime, stages[expectedCases[scenarioId].stageCount - 1].id, check);

        report.fixtureResets[scenarioId] = await verifyFixtureReset(
          page, scenarioId, loaded.state, check
        );
        if (scenarioId === "incoming-confirmed") {
          report.audioOptionsAudit = await verifyIndependentAudioOptions(page, await snapshot(page), check);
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

    await verifyContinuousFinale(browser, baseline, diagnostics, report, check);

    check(Object.keys(report.captureChecks).length === screenshotNames.length,
      "not all six required native Canvas screenshots were captured");
    check(Object.keys(report.fixtureResets).length === reviewIds.length,
      "Shift+R was not verified for all eight finale fixtures");
    for (const relativePath of [
      ...Object.values(catastropheAssets).map((entry) => entry.path),
      ...finaleAudio
    ]) {
      const matching = responses.filter((entry) => {
        try { return new URL(entry.url).pathname.endsWith("/" + relativePath); } catch { return false; }
      });
      check(matching.length > 0, "real page did not request required asset/audio: " + relativePath);
      check(matching.every((entry) => entry.status >= 200 && entry.status < 400),
        "asset/audio response failed: " + relativePath);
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
    await mkdir(path.dirname(auditPath), { recursive: true });
    await writeFile(auditPath, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  process.stdout.write(JSON.stringify({
    result: report.result,
    failures,
    server: report.server,
    browser: report.browser,
    reviewCount: reviewIds.filter((id) => report.reviews[id] && !report.reviews[id].error).length,
    resetCount: Object.keys(report.fixtureResets).length,
    continuous: report.continuous,
    screenshots: report.screenshots,
    responseCount: responses.length,
    browserErrorCount: browserErrors.length,
    browserWarningCount: browserWarnings.length
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-13 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
