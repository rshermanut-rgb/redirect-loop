/* Exercise Milestone 11 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdir, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-11-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);

const reviewIds = Object.freeze([
  "monitoring",
  "waiting-for-trade",
  "scheduled-response",
  "unusual-reading",
  "paused-before-detection",
  "late-trade-response",
  "reset"
]);

const screenshotNames = Object.freeze([
  "milestone-11-research-monitoring.png",
  "milestone-11-research-detected.png",
  "milestone-11-research-detection-response.png"
]);

const expectedCases = Object.freeze({
  "monitoring": {
    targetTick: 0,
    authoredPaused: false,
    status: "MONITORING",
    tradeCompletedTick: null,
    responseTick: null,
    detectedTick: null,
    eventTypes: [],
    waitingForTrade: false
  },
  "waiting-for-trade": {
    targetTick: 3600,
    authoredPaused: false,
    status: "MONITORING",
    tradeCompletedTick: null,
    responseTick: null,
    detectedTick: null,
    eventTypes: [],
    waitingForTrade: true
  },
  "scheduled-response": {
    targetTick: 3500,
    authoredPaused: false,
    status: "MONITORING",
    tradeCompletedTick: 3500,
    responseTick: 3600,
    detectedTick: null,
    eventTypes: [],
    waitingForTrade: false
  },
  "unusual-reading": {
    targetTick: 3600,
    authoredPaused: true,
    status: "UNUSUAL_READING",
    tradeCompletedTick: 3500,
    responseTick: 3600,
    detectedTick: 3600,
    eventTypes: ["MERIDIAN_ANOMALY_DETECTED"],
    waitingForTrade: false
  },
  "paused-before-detection": {
    targetTick: 3599,
    authoredPaused: true,
    status: "MONITORING",
    tradeCompletedTick: 3500,
    responseTick: 3600,
    detectedTick: null,
    eventTypes: [],
    waitingForTrade: false
  },
  "late-trade-response": {
    targetTick: 3720,
    authoredPaused: true,
    status: "UNUSUAL_READING",
    tradeCompletedTick: 3700,
    responseTick: 3720,
    detectedTick: 3720,
    eventTypes: ["MERIDIAN_ANOMALY_DETECTED"],
    waitingForTrade: false
  },
  "reset": {
    targetTick: 0,
    authoredPaused: false,
    status: "MONITORING",
    tradeCompletedTick: null,
    responseTick: null,
    detectedTick: null,
    eventTypes: [],
    waitingForTrade: false,
    reset: true
  }
});

const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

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

function researchState(state) {
  return state.research ?? placementWorld(state).research ?? null;
}

function tradeState(state) {
  return state.trade ?? placementWorld(state).trade ?? null;
}

function resources(state) {
  return Object.fromEntries((placementWorld(state).resources ?? [])
    .map((entry) => [entry.id, entry.quantity]));
}

function summarizeResearchSnapshot(state, initialPaused, initialTick) {
  const world = placementWorld(state);
  const research = researchState(state);
  const trade = tradeState(state);
  const clock = clockState(state);
  const source = research?.sourceTradeCompletion ?? null;
  const selected = state.selectedInfo?.building ?? null;
  return {
    review: state.researchReview ?? research?.review ?? null,
    reviewScenario: state.researchReviewScenario ?? null,
    initialPaused,
    initialTick,
    tick: clock.tick,
    paused: clock.paused,
    researchTick: research?.tick ?? null,
    ownerId: research?.ownerId ?? null,
    displayName: research?.displayName ?? null,
    status: research?.status ?? null,
    sourceTradeCompletion: source,
    scheduledResponseTick: research?.scheduledResponseTick ?? null,
    detectedTick: research?.detectedTick ?? null,
    eventLog: research?.eventLog ?? [],
    nextEventSequence: research?.nextEventSequence ?? null,
    waitingForTrade: clock.tick >= 3600 && source === null,
    selectedOwnerId: ownerId(selected?.ownerId ?? selected?.owner),
    selectedAsset: selected?.asset ?? null,
    selectedName: selected?.name ?? null,
    tradeStatus: trade?.status ?? null,
    tradeStanding: trade?.standingByFaction?.FOUNDRY ?? null,
    tradeEvents: trade?.eventLog?.map((entry) => entry.type) ?? [],
    resources: resources(state),
    transactions: world.transactions ?? [],
    placements: world.placements ?? [],
    foundryPhase: world.foundry?.phase ?? null,
    foundryEvents: world.foundry?.eventLog?.map((entry) => entry.type) ?? []
  };
}

async function serverIsHealthy() {
  try {
    const paths = ["", "data/research.json", "data/research-review.json"];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(1500) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const research = await responses[1].json();
    const review = await responses[2].json();
    return html.includes("src/main.js") &&
      research.faction?.ownerId === "MERIDIAN" &&
      research.anomalyResponse?.eventType === "MERIDIAN_ANOMALY_DETECTED" &&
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

function attachPageDiagnostics(page, errors, warnings) {
  page.on("console", (message) => {
    if (message.type() === "error") errors.push("console: " + message.text());
    if (message.type() === "warning") warnings.push("console: " + message.text());
  });
  page.on("pageerror", (error) => errors.push("pageerror: " + error.message));
  page.on("requestfailed", (request) => errors.push("requestfailed: " + request.url() + " " +
    (request.failure()?.errorText ?? "unknown")));
  page.on("response", (response) => {
    if (response.status() >= 400) errors.push("response: " + response.status() + " " + response.url());
  });
}

async function installCanvasAudit(page) {
  await page.addInitScript(() => {
    const prototype = CanvasRenderingContext2D.prototype;
    const originalDrawImage = prototype.drawImage;
    const originalTranslate = prototype.translate;
    window.__canvasAcceptanceAudit = {
      drawCallCount: 0,
      smoothingViolations: 0,
      nonIntegerDrawCalls: [],
      nonNativeScaleCalls: [],
      nonIntegerTranslations: [],
      researchAssetDraws: []
    };
    prototype.drawImage = function patchedDrawImage(image, ...args) {
      const audit = window.__canvasAcceptanceAudit;
      const imageWidth = image.naturalWidth || image.width;
      const imageHeight = image.naturalHeight || image.height;
      const source = image.currentSrc || image.src ||
        (image instanceof HTMLCanvasElement ? "#canvas-buffer" : "#unknown");
      const destination = args.length === 2 ? [args[0], args[1], imageWidth, imageHeight] :
        args.length === 4 ? args : args.slice(4, 8);
      const sourceSize = args.length < 8 ? [imageWidth, imageHeight] : [args[2], args[3]];
      const scale = [destination[2] / sourceSize[0], destination[3] / sourceSize[1]];
      audit.drawCallCount += 1;
      if (this.imageSmoothingEnabled !== false) audit.smoothingViolations += 1;
      if (!destination.every(Number.isInteger) && audit.nonIntegerDrawCalls.length < 20) {
        audit.nonIntegerDrawCalls.push({ source, destination, sourceSize, scale });
      }
      if (!scale.every((value) => value === 1) && audit.nonNativeScaleCalls.length < 20) {
        audit.nonNativeScaleCalls.push({ source, destination, sourceSize, scale });
      }
      if (/research_sensor_sweep|institute_scientist|research_telemetry/.test(source) &&
          audit.researchAssetDraws.length < 200) {
        audit.researchAssetDraws.push({ source, destination, sourceSize, scale });
      }
      return originalDrawImage.call(this, image, ...args);
    };
    prototype.translate = function patchedTranslate(x, y) {
      if ((!Number.isInteger(x) || !Number.isInteger(y)) &&
          window.__canvasAcceptanceAudit.nonIntegerTranslations.length < 20) {
        window.__canvasAcceptanceAudit.nonIntegerTranslations.push([x, y]);
      }
      return originalTranslate.call(this, x, y);
    };
  });
}

async function loadFrozenResearchReview(page, scenarioId) {
  await page.goto(baseUrl + "?debug=1&review=research&case=" + encodeURIComponent(scenarioId),
    { waitUntil: "load" });
  await page.waitForFunction((id) => document.querySelector("#status")?.textContent ===
    "Research review ready: " + id + ".", scenarioId);
  await page.waitForFunction(() => Boolean(window.__redirectLoop?.getSnapshot));
  await page.locator("#game").focus();
  const initial = await snapshot(page);
  const initialPaused = clockState(initial).paused === true;
  const initialTick = clockState(initial).tick;
  if (!initialPaused) {
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => clockState(state).paused === true,
      scenarioId + " verification pause");
  }
  await settle(page);
  const state = await waitForSnapshot(page, (candidate) => {
    const review = candidate.researchReview ?? researchState(candidate)?.review;
    return review?.active === true && review.scenarioId === scenarioId &&
      clockState(candidate).paused === true;
  }, scenarioId + " Research review");
  return { state, initialPaused, initialTick };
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
        quality.pureBlackRatio < 0.05 &&
        quality.projectBackgroundRatio < 0.25 && quality.readableRatio > 0.25 &&
        quality.distinctOpaqueColors >= 24) return quality;
  }
  throw new Error("Live Canvas screenshot failed quality checks: " + name + " " + JSON.stringify(quality));
}

async function clearSelection(page) {
  await page.keyboard.press("Escape");
  await waitForSnapshot(page, (state) => state.selectedTile === null,
    "Research notification selection clear");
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

function validateResearchCase(scenarioId, summary, expected, check) {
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
  const allowedDrift = expected.authoredPaused ? 0 : 2;
  check(summary.tick >= expected.targetTick && summary.tick <= expected.targetTick + allowedDrift,
    prefix + "live review tick drifted outside its pause window");
  check(summary.initialTick >= expected.targetTick && summary.initialTick <= expected.targetTick + allowedDrift,
    prefix + "initial live review tick drifted outside its pause window");
  check(summary.researchTick === summary.tick, prefix + "Research tick diverged from the world clock");
  check(summary.ownerId === "MERIDIAN" && summary.displayName === "Meridian Research Directorate",
    prefix + "wrong Research faction identity");
  check(summary.status === expected.status, prefix + "wrong Research status");
  check(summary.scheduledResponseTick === expected.responseTick, prefix + "wrong response schedule");
  check(summary.detectedTick === expected.detectedTick, prefix + "wrong detection tick");
  check(summary.waitingForTrade === expected.waitingForTrade, prefix + "wrong waiting-for-trade state");
  check(same(summary.eventLog.map((event) => event.type), expected.eventTypes),
    prefix + "wrong Research event sequence");
  check(summary.nextEventSequence === expected.eventTypes.length + 1,
    prefix + "wrong deterministic Research event sequence");
  check(summary.selectedOwnerId === "MERIDIAN" && summary.selectedAsset === "researchSensor",
    prefix + "Research sensor was not the selected review target");

  if (expected.tradeCompletedTick === null) {
    check(summary.sourceTradeCompletion === null, prefix + "unexpected observed trade completion");
  } else {
    check(same(summary.sourceTradeCompletion, {
      contractId: "foundry-plates-01",
      eventType: "TRADE_CONTRACT_COMPLETED",
      eventId: "research-review-trade-complete-001",
      completedTick: expected.tradeCompletedTick
    }), prefix + "wrong canonical trade prerequisite");
  }

  if (expected.eventTypes.length) {
    const event = summary.eventLog[0];
    check(event?.id === "research-event-001" && event.tick === expected.detectedTick &&
      event.factionId === "MERIDIAN" && event.sourceContractId === "foundry-plates-01" &&
      event.sourceTradeEventId === "research-review-trade-complete-001" &&
      event.sourceTradeCompletedTick === expected.tradeCompletedTick,
    prefix + "detection event provenance changed");
  }

  check(summary.tradeStatus === "LOCKED" && summary.tradeStanding === 0 &&
    summary.tradeEvents.length === 0, prefix + "Research review mutated live trade state");
  check(same(summary.resources, startingResources) && summary.transactions.length === 0 &&
    summary.placements.length === 0, prefix + "Research review mutated the player economy");
  // Unpaused review cases may legitimately process one ordinary world tick before
  // the verifier can issue its pause command. The authored paused cases provide
  // the stable live-page isolation check; pure world tests cover every case.
  if (expected.authoredPaused) {
    check(summary.foundryPhase === 0 && summary.foundryEvents.length === 0,
      prefix + "paused Research review mutated Foundry progression");
  }
  if (expected.reset) {
    check(summary.tick <= 2 && summary.status === "MONITORING" && summary.eventLog.length === 0,
      prefix + "reset did not restore the monitoring state");
  }
}

function validateRuntime(runtime, scenarioId, check) {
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
  check(audit.nonIntegerDrawCalls.length === 0, prefix + "fractional Canvas geometry was drawn");
  check(audit.nonNativeScaleCalls.length === 0, prefix + "a sprite was resized in Canvas");
  check(audit.nonIntegerTranslations.length === 0, prefix + "fractional Canvas translation was used");
  check(audit.researchAssetDraws.some((draw) => /research_sensor_sweep/.test(draw.source) &&
    same(draw.sourceSize, [32, 48]) && same(draw.scale, [1, 1])),
  scenarioId + ": Research sensor sweep art was not drawn natively by the live renderer");
}

async function main() {
  let ownedServer = null;
  let browser = null;
  const failures = [];
  const browserErrors = [];
  const browserWarnings = [];
  const serverErrors = [];
  const report = {
    result: "failed",
    failures,
    server: { reused: false, startedByAudit: false },
    reviews: {},
    runtimePhases: [],
    captureChecks: {},
    screenshots: screenshotNames.map((name) => "screenshots/" + name),
    browserErrors,
    browserWarnings,
    serverErrors
  };
  let caughtError = null;
  const check = (condition, message) => { if (!condition) failures.push(message); };

  try {
    await mkdir(path.dirname(auditPath), { recursive: true });
    await mkdir(path.join(root, "screenshots"), { recursive: true });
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
      ...(existsSync(edgePath) ? { executablePath: edgePath } : {}),
      headless: true,
      args: ["--no-first-run"]
    });

    for (const scenarioId of reviewIds) {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
      attachPageDiagnostics(page, browserErrors, browserWarnings);
      await installCanvasAudit(page);
      try {
        const loaded = await loadFrozenResearchReview(page, scenarioId);
        const summary = summarizeResearchSnapshot(loaded.state, loaded.initialPaused, loaded.initialTick);
        report.reviews[scenarioId] = summary;
        validateResearchCase(scenarioId, summary, expectedCases[scenarioId], check);

        if (scenarioId === "monitoring") {
          report.captureChecks[screenshotNames[0]] = await captureCanvas(page, screenshotNames[0]);
        }
        if (scenarioId === "unusual-reading") {
          report.captureChecks[screenshotNames[1]] = await captureCanvas(page, screenshotNames[1]);
          await clearSelection(page);
          report.captureChecks[screenshotNames[2]] = await captureCanvas(page, screenshotNames[2]);
        }

        const runtime = await runtimeAudit(page, "review-" + scenarioId);
        report.runtimePhases.push(runtime);
        validateRuntime(runtime, scenarioId, check);
        if (scenarioId === "unusual-reading") {
          check(runtime.canvasAudit.researchAssetDraws.some((draw) => /institute_scientist/.test(draw.source)),
            "unusual-reading: Research portrait was not drawn by the live notification HUD");
          check(runtime.canvasAudit.researchAssetDraws.some((draw) => /research_telemetry/.test(draw.source)),
            "unusual-reading: Research telemetry was not drawn by the live notification HUD");
        }
      } catch (error) {
        failures.push(scenarioId + ": " + error.message);
        report.reviews[scenarioId] = {
          ...(report.reviews[scenarioId] ?? {}),
          error: { message: error.message, stack: error.stack }
        };
      } finally {
        await page.close();
      }
    }

    check(Object.keys(report.captureChecks).length === screenshotNames.length,
      "not all three required live Canvas screenshots were captured");
    check(browserErrors.length === 0,
      "browser console, page, response, request, or asset errors occurred");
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
    reviewCount: reviewIds.filter((id) => report.reviews[id] && !report.reviews[id].error).length,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount
    })),
    screenshots: report.screenshots
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-11 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
