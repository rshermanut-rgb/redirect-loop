/* Exercise Milestone 09 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const ordinaryUrl = baseUrl + "?debug=1&foundryTiming=accelerated";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-09-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);
const screenshotNames = Object.freeze([
  "milestone-09-foundry-core.png",
  "milestone-09-construction-site.png",
  "milestone-09-extraction-expansion.png",
  "milestone-09-foundry-production.png",
  "milestone-09-annex-complete.png",
  "milestone-09-trade-ready.png"
]);
const reviewScenarioIds = Object.freeze([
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
const screenshotCases = Object.freeze({
  "phase-0-core": "milestone-09-foundry-core.png",
  "construction-site-active": "milestone-09-construction-site.png",
  "phase-1-extraction": "milestone-09-extraction-expansion.png",
  "ore-moving": "milestone-09-foundry-production.png",
  "phase-3-annex": "milestone-09-annex-complete.png",
  "phase-4-trade-ready": "milestone-09-trade-ready.png"
});
const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

// Keep provisional schema knowledge isolated here until the authoritative
// Foundry modules land. The acceptance flow below uses only these helpers.
function ownerId(value) {
  return String(value ?? "").toUpperCase();
}

function foundryState(state) {
  return state.foundry ?? state.placementWorld?.foundry ?? null;
}

function foundryReviewState(state) {
  return state.foundryReview ?? { active: false, scenarioId: null };
}

function foundryPhase(state) {
  const foundry = foundryState(state);
  const direct = foundry?.phase ?? foundry?.phaseIndex ?? foundry?.currentPhaseIndex ?? foundry?.phase?.index;
  if (Number.isInteger(direct)) return direct;
  const label = foundry?.phaseId ?? foundry?.currentPhaseId ?? foundry?.phase?.id ?? foundry?.phase;
  const match = String(label ?? "").match(/(?:PHASE[_ -]?)?([0-4])/i);
  if (match) return Number(match[1]);
  if (/TRADE/.test(label)) return 4;
  if (/STORAGE|ANNEX/.test(label)) return 3;
  if (/PROCESS/.test(label)) return 2;
  if (/EXTRACT/.test(label)) return 1;
  if (/CORE/.test(label)) return 0;
  return null;
}

function foundryEvents(state) {
  const foundry = foundryState(state);
  return foundry?.eventLog ?? foundry?.events ?? state.placementWorld?.factionEvents ?? [];
}

function eventType(event) {
  return event.type ?? event.eventType ?? null;
}

function foundryStructures(state) {
  const worldStructures = [
    ...(state.placementWorld?.authoredStructures ?? []),
    ...(state.placementWorld?.placements ?? [])
  ];
  const dedicated = foundryState(state)?.structures ?? [];
  const byId = new Map();
  for (const structure of [...worldStructures, ...dedicated]) {
    if (ownerId(structure.owner ?? structure.ownerId) !== "FOUNDRY") continue;
    byId.set(structure.id, structure);
  }
  return [...byId.values()];
}

function playerStructures(state) {
  return [
    ...(state.placementWorld?.authoredStructures ?? []),
    ...(state.placementWorld?.placements ?? [])
  ].filter((entry) => ownerId(entry.owner ?? entry.ownerId) === "PLAYER");
}

function foundryConveyors(state) {
  return foundryStructures(state).filter((entry) => entry.buildingType === "conveyor");
}

function foundryItems(state) {
  const explicit = foundryState(state)?.items;
  if (Array.isArray(explicit)) return explicit;
  return foundryConveyors(state)
    .map((entry) => entry.machineState?.item)
    .filter(Boolean);
}

function constructionSites(state) {
  const foundry = foundryState(state);
  return foundry?.constructionSites ?? foundry?.sites ?? [];
}

function hasActiveConstruction(state) {
  if (foundryState(state)?.activeConstruction) return true;
  return constructionSites(state).some((site) =>
    ["ACTIVE", "CONSTRUCTING", "FOUNDATION"].includes(String(site.status ?? site.state).toUpperCase())
  );
}

function inventoryQuantity(structure, inventoryId, resourceId) {
  const inventory = structure?.machineState?.inventories?.[inventoryId];
  const entry = inventory?.entries?.find((candidate) => candidate.resourceId === resourceId);
  return entry?.quantity ?? 0;
}

function foundryStoredPlates(state) {
  const summary = foundryState(state)?.summary;
  if (Number.isInteger(summary?.storedPlates)) return summary.storedPlates;
  return foundryStructures(state)
    .filter((entry) => /storage|export/i.test(entry.buildingType ?? entry.siteId ?? entry.id))
    .reduce((total, entry) => total +
      inventoryQuantity(entry, "contents", "metal-plates") +
      inventoryQuantity(entry, "output", "metal-plates"), 0);
}

function foundryPower(state) {
  const foundry = foundryState(state);
  return foundry?.power ?? foundry?.powerPool ?? null;
}

function ownershipConservation(state) {
  const foundry = foundryState(state);
  return foundry?.conservation ?? foundry?.conservationAudit ??
    state.placementWorld?.foundryConservation ?? null;
}

function foundryTradeReady(state) {
  return foundryPhase(state) === 4 || foundryEvents(state).some((event) =>
    eventType(event) === "FOUNDRY_TRADE_READY"
  );
}

function playerResources(state) {
  return Object.fromEntries((state.placementWorld?.resources ?? []).map((entry) =>
    [entry.id, entry.quantity]
  ));
}

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

async function serverIsHealthy() {
  try {
    const paths = ["", "data/foundry.json", "data/foundry-review.json"];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(1500) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const review = await responses[2].json();
    const scenarios = review.scenarios ?? review.cases ?? [];
    return html.includes("src/main.js") &&
      same(scenarios.map((entry) => entry.id), reviewScenarioIds);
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

async function settle(page, milliseconds = 50) {
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  ));
  if (milliseconds) await page.waitForTimeout(milliseconds);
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
  throw new Error("Timed out waiting for " + label + ". Latest snapshot: " + JSON.stringify(latest));
}

async function internalPoint(page, x, y) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("The live #game Canvas has no bounding box.");
  return { x: box.x + x * box.width / 480, y: box.y + y * box.height / 270 };
}

async function worldTilePoint(page, tile) {
  const state = await snapshot(page);
  return internalPoint(page,
    16 + tile.x * 16 - state.camera.x + 8,
    16 + tile.y * 16 - state.camera.y + 8
  );
}

async function moveWorldTile(page, tile) {
  const point = await worldTilePoint(page, tile);
  await page.mouse.move(point.x, point.y);
}

async function clickWorldTile(page, tile) {
  const point = await worldTilePoint(page, tile);
  await page.mouse.click(point.x, point.y, { button: "left" });
}

async function moveOutsideWorld(page) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("The live #game Canvas has no bounding box.");
  await page.mouse.move(box.x + box.width - 1, box.y + box.height - 1);
  await waitForSnapshot(page, (state) => state.hoveredTile === null, "pointer to leave world");
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  let pureBlackPixels = 0;
  let worldProjectBackgroundPixels = 0;
  let worldPixels = 0;
  let readableWorldPixels = 0;
  const blackByRow = new Uint32Array(png.height);
  const blackByColumn = new Uint32Array(png.width);
  const backgroundByRow = new Uint32Array(png.height);
  const backgroundByColumn = new Uint32Array(png.width);
  const left = Math.floor(png.width * 16 / 480);
  const right = Math.ceil(png.width * 464 / 480);
  const top = Math.floor(png.height * 16 / 270);
  const bottom = Math.ceil(png.height * 208 / 270);
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const offset = (y * png.width + x) * 4;
      const pureBlack = png.data[offset] <= 1 && png.data[offset + 1] <= 1 &&
        png.data[offset + 2] <= 1 && png.data[offset + 3] > 0;
      const background = png.data[offset] === 8 && png.data[offset + 1] === 11 &&
        png.data[offset + 2] === 23 && png.data[offset + 3] > 0;
      if (pureBlack) {
        pureBlackPixels += 1;
        blackByRow[y] += 1;
        blackByColumn[x] += 1;
      }
      if (x >= left && x < right && y >= top && y < bottom) {
        worldPixels += 1;
        if (Math.max(png.data[offset], png.data[offset + 1], png.data[offset + 2]) >= 30) {
          readableWorldPixels += 1;
        }
        if (background) {
          worldProjectBackgroundPixels += 1;
          backgroundByRow[y] += 1;
          backgroundByColumn[x] += 1;
        }
      }
    }
  }
  let maxWorldBackgroundRowRatio = 0;
  for (let y = top; y < bottom; y += 1) {
    maxWorldBackgroundRowRatio = Math.max(maxWorldBackgroundRowRatio,
      backgroundByRow[y] / (right - left));
  }
  let maxWorldBackgroundColumnRatio = 0;
  for (let x = left; x < right; x += 1) {
    maxWorldBackgroundColumnRatio = Math.max(maxWorldBackgroundColumnRatio,
      backgroundByColumn[x] / (bottom - top));
  }
  return {
    width: png.width,
    height: png.height,
    pureBlackRatio: pureBlackPixels / (png.width * png.height),
    maxBlackRowRatio: Math.max(...blackByRow) / png.width,
    maxBlackColumnRatio: Math.max(...blackByColumn) / png.height,
    worldProjectBackgroundRatio: worldProjectBackgroundPixels / worldPixels,
    readableWorldRatio: readableWorldPixels / worldPixels,
    maxWorldBackgroundRowRatio,
    maxWorldBackgroundColumnRatio
  };
}

async function captureCanvas(page, name) {
  let quality = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await page.waitForTimeout(100);
    await settle(page, 0);
    const dataUrl = await page.evaluate(() => window.__redirectLoop.getFrameDataUrl());
    const buffer = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
    await writeFile(screenshotPath(name), buffer);
    quality = { attempt, ...screenshotQuality(buffer) };
    if (quality.pureBlackRatio < 0.001 &&
        quality.maxBlackRowRatio < 0.25 &&
        quality.maxBlackColumnRatio < 0.25 &&
        quality.worldProjectBackgroundRatio < 0.05 &&
        quality.readableWorldRatio > 0.25 &&
        quality.maxWorldBackgroundRowRatio < 0.5 &&
        quality.maxWorldBackgroundColumnRatio < 0.5) return quality;
  }
  throw new Error("Canvas screenshot remained incomplete: " + name + " " + JSON.stringify(quality));
}

async function captureCleanReviewScreenshots(browser, report) {
  for (const [scenarioId, name] of Object.entries(screenshotCases)) {
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    try {
      await page.goto(baseUrl + `?debug=1&review=foundry&case=${scenarioId}`, { waitUntil: "load" });
      await page.waitForFunction((id) =>
        document.querySelector("#status")?.textContent === `Foundry review ready: ${id}.`, scenarioId);
      await page.locator("#game").focus();
      const current = await snapshot(page);
      if (!current.production.clock.paused) {
        await page.keyboard.press("Space");
        await waitForSnapshot(page, (state) => state.production.clock.paused, scenarioId + " clean capture pause");
      }
      await moveOutsideWorld(page);
      report.captureChecks[name] = await captureCanvas(page, name);
    } finally {
      await page.close();
    }
  }
}

async function selectBuildItem(page, itemId, shortcut) {
  await page.keyboard.press("Digit" + shortcut);
  return waitForSnapshot(page, (state) => state.placement.selectedItemId === itemId,
    itemId + " selection");
}

async function placeBuild(page, itemId, shortcut, tile, expectedCount) {
  await selectBuildItem(page, itemId, shortcut);
  await moveWorldTile(page, tile);
  await waitForSnapshot(page, (state) => state.placementPresentation.validation?.valid,
    itemId + " valid preview");
  await clickWorldTile(page, tile);
  return waitForSnapshot(page, (state) =>
    state.placementWorld.placements.length === expectedCount &&
      state.placementWorld.placements.at(-1).itemId === itemId,
  itemId + " placement");
}

async function closeBuildMenu(page) {
  let state = await snapshot(page);
  if (state.placement.selectedItemId !== null) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(page, (candidate) => candidate.placement.selectedItemId === null,
      "active placement cancel");
  }
  if (state.placement.menuOpen) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(page, (candidate) => !candidate.placement.menuOpen,
      "build menu close");
  }
  return state;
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

async function loadFoundryReview(page, scenarioId) {
  await page.goto(baseUrl + "?debug=1&review=foundry&case=" + encodeURIComponent(scenarioId),
    { waitUntil: "load" });
  await page.waitForFunction((id) => document.querySelector("#status")?.textContent ===
    "Foundry review ready: " + id + ".", scenarioId);
  await page.locator("#game").focus();
  await settle(page, 20);
  return waitForSnapshot(page, (state) => foundryReviewState(state).active &&
    foundryReviewState(state).scenarioId === scenarioId, scenarioId + " Foundry review");
}

async function main() {
  let ownedServer = null;
  let browser = null;
  const failures = [];
  const browserMessages = [];
  const serverErrors = [];
  const report = {
    result: "failed",
    failures,
    server: { reused: false, startedByAudit: false },
    ordinary: {},
    reviews: {},
    captureChecks: {},
    runtimePhases: [],
    screenshots: screenshotNames.map((name) => "screenshots/" + name),
    browserMessages,
    serverErrors
  };
  let caughtError = null;
  const check = (condition, message) => { if (!condition) failures.push(message); };

  try {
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
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type())) {
        browserMessages.push(message.type() + ": " + message.text());
      }
    });
    page.on("pageerror", (error) => browserMessages.push("pageerror: " + error.message));
    page.on("requestfailed", (request) => browserMessages.push("requestfailed: " + request.url() + " " +
      (request.failure()?.errorText ?? "unknown")));
    page.on("response", (response) => {
      if (response.status() >= 400) browserMessages.push("response: " + response.status() + " " + response.url());
    });

    await page.addInitScript(() => {
      const prototype = CanvasRenderingContext2D.prototype;
      const originalDrawImage = prototype.drawImage;
      const originalTranslate = prototype.translate;
      const originalRotate = prototype.rotate;
      window.__canvasAcceptanceAudit = {
        drawCallCount: 0,
        smoothingViolations: 0,
        nonIntegerDrawCalls: [],
        nonNativeScaleCalls: [],
        nonIntegerTranslations: [],
        nonQuarterRotations: [],
        milestoneAssetDraws: []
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
        if (/compact_|foundry|construction|conveyor_directional|conveyor_items|machine_ports/.test(source) &&
            audit.milestoneAssetDraws.length < 300) {
          audit.milestoneAssetDraws.push({ source, destination, sourceSize, scale });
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
      prototype.rotate = function patchedRotate(angle) {
        const turns = angle / (Math.PI / 2);
        if (Math.abs(turns - Math.round(turns)) > 1e-8 &&
            window.__canvasAcceptanceAudit.nonQuarterRotations.length < 20) {
          window.__canvasAcceptanceAudit.nonQuarterRotations.push(angle);
        }
        return originalRotate.call(this, angle);
      };
    });

    await page.goto(ordinaryUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent?.includes("Simulation ready"));
    await page.locator("#game").focus();
    await settle(page, 0);

    const initial = await snapshot(page);
    const initialPlayerStructures = playerStructures(initial);
    report.ordinary.initial = {
      tick: initial.production.clock.tick,
      playerStructures: initialPlayerStructures.map((entry) => entry.buildingType),
      resources: playerResources(initial),
      foundryPhase: foundryPhase(initial),
      foundryPower: foundryPower(initial),
      foundryStructures: foundryStructures(initial).map((entry) => entry.id),
      events: foundryEvents(initial)
    };
    check(initialPlayerStructures.filter((entry) => entry.buildingType === "headquarters").length === 1,
      "ordinary game did not start with one player Headquarters");
    check(initial.placementWorld.placements.length === 0,
      "ordinary game started with player session structures");
    check(same(playerResources(initial), startingResources), "ordinary player resources changed");
    check(foundryPhase(initial) === 0, "Foundry did not start in Phase 0");
    check(foundryStructures(initial).length >= 1, "Foundry core structure is missing");

    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => state.production.clock.paused, "pause before player construction");
    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu open");
    await placeBuild(page, "generator", 1, { x: 18, y: 11 }, 1);
    await placeBuild(page, "extractor", 2, { x: 15, y: 14 }, 2);
    const built = await closeBuildMenu(page);
    const postConstructionWallet = playerResources(built);
    report.ordinary.playerConstruction = {
      placements: built.placementWorld.placements.map((entry) => entry.buildingType),
      resources: postConstructionWallet
    };
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused, "resume at 1x");

    const construction = await waitForSnapshot(page, hasActiveConstruction,
      "Foundry construction site", 30000);
    await page.keyboard.press("Space");
    const pausedConstruction = await waitForSnapshot(page, (state) =>
      state.production.clock.paused && hasActiveConstruction(state),
    "pause during Foundry construction");
    const frozenTick = pausedConstruction.production.clock.tick;
    const frozenFoundry = JSON.stringify(foundryState(pausedConstruction));
    await page.waitForTimeout(450);
    const stillPaused = await snapshot(page);
    check(stillPaused.production.clock.tick === frozenTick, "pause advanced Foundry simulation time");
    check(JSON.stringify(foundryState(stillPaused)) === frozenFoundry,
      "pause changed Foundry construction state");
    report.ordinary.pausedConstruction = {
      tick: frozenTick,
      phase: foundryPhase(pausedConstruction),
      sites: constructionSites(pausedConstruction)
    };

    await page.keyboard.press("Digit1");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 1, "1x while paused");
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused, "resume construction at 1x");
    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "2x Foundry progression");

    const extraction = await waitForSnapshot(page, (state) => foundryPhase(state) >= 1,
      "Foundry extraction expansion", 30000);
    const processing = await waitForSnapshot(page, (state) => foundryPhase(state) >= 2,
      "Foundry processing expansion", 30000);
    const oreMoving = await waitForSnapshot(page, (state) => foundryItems(state).some((item) =>
      ownerId(item.owner ?? item.ownerId) === "FOUNDRY" && item.resourceId === "iron-ore"),
    "physical Foundry Ore", 30000);
    const inspectable = foundryStructures(oreMoving).find((entry) => entry.machineState) ??
      foundryStructures(oreMoving)[0];
    check(Boolean(inspectable), "no Foundry structure was available for inspection");
    if (inspectable) {
      await clickWorldTile(page, inspectable.anchor);
      await waitForSnapshot(page, (state) =>
        ownerId(state.selectedInfo?.building?.owner ?? state.selectedInfo?.building?.ownerId) === "FOUNDRY",
      "Foundry structure selection");
    }

    const annex = await waitForSnapshot(page, (state) => foundryEvents(state).some((event) =>
      eventType(event) === "FOUNDRY_ANNEX_COMPLETED"), "Foundry annex", 30000);
    const stored = await waitForSnapshot(page, (state) => foundryStoredPlates(state) >= 1,
      "Foundry Storage receiving Plates", 30000);
    const tradeReady = await waitForSnapshot(page, foundryTradeReady,
      "FOUNDRY_TRADE_READY", 30000);
    const tradeEvents = foundryEvents(tradeReady).filter((event) =>
      eventType(event) === "FOUNDRY_TRADE_READY");
    check(tradeEvents.length === 1, "FOUNDRY_TRADE_READY was not emitted exactly once");
    check(same(playerResources(tradeReady), postConstructionWallet),
      "Foundry production changed the player construction wallet");
    check(foundryItems(oreMoving).every((item) => ownerId(item.owner ?? item.ownerId) === "FOUNDRY"),
      "a Foundry item lost ownership");
    const conservation = ownershipConservation(tradeReady);
    check(conservation?.conserved === true || conservation?.FOUNDRY?.conserved === true,
      "Foundry ownership conservation did not report success");
    report.ordinary.progression = {
      extractionTick: extraction.production.clock.tick,
      processingTick: processing.production.clock.tick,
      oreTick: oreMoving.production.clock.tick,
      annexTick: annex.production.clock.tick,
      storageTick: stored.production.clock.tick,
      tradeReadyTick: tradeReady.production.clock.tick,
      tradeEvent: tradeEvents[0],
      storedPlates: foundryStoredPlates(stored),
      foundryPower: foundryPower(tradeReady),
      conservation
    };
    report.runtimePhases.push(await runtimeAudit(page, "ordinary-trade-ready"));

    await page.keyboard.press("Shift+KeyR");
    const reset = await waitForSnapshot(page, (state) =>
      state.production.clock.tick <= 1 && state.placementWorld.placements.length === 0 &&
      foundryPhase(state) === 0, "ordinary development reset");
    check(same(playerResources(reset), startingResources), "reset did not restore player resources");
    check(reset.production.clock.speed === 1 && !reset.production.clock.paused,
      "reset did not restore normal unpaused speed");
    check(reset.placement.conveyorDirection === "EAST", "reset did not restore EAST Conveyor direction");
    check(foundryEvents(reset).length === 0, "reset did not empty the Foundry expansion event log");
    report.ordinary.reset = {
      tick: reset.production.clock.tick,
      phase: foundryPhase(reset),
      resources: playerResources(reset),
      foundryStructures: foundryStructures(reset).map((entry) => entry.id),
      events: foundryEvents(reset)
    };

    for (const scenarioId of reviewScenarioIds) {
      let review = await loadFoundryReview(page, scenarioId);
      if (["construction-site-active", "ore-moving"].includes(scenarioId) &&
          !review.production.clock.paused) {
        await page.keyboard.press("Space");
        review = await waitForSnapshot(page, (state) => state.production.clock.paused,
          scenarioId + " capture freeze");
      }
      report.reviews[scenarioId] = {
        tick: review.production.clock.tick,
        paused: review.production.clock.paused,
        phase: foundryPhase(review),
        structures: foundryStructures(review).map((entry) => ({
          id: entry.id,
          buildingType: entry.buildingType,
          operationalState: entry.operationalState
        })),
        items: foundryItems(review),
        events: foundryEvents(review),
        storedPlates: foundryStoredPlates(review),
        conservation: ownershipConservation(review)
      };
      check(foundryReviewState(review).active, scenarioId + ": review was not active");
      check(foundryReviewState(review).scenarioId === scenarioId,
        scenarioId + ": wrong review scenario");
      if (scenarioId === "paused-mid-construction") {
        check(review.production.clock.paused && hasActiveConstruction(review),
          "paused-mid-construction did not seed a paused construction site");
      }
      if (scenarioId === "ore-moving") {
        check(foundryItems(review).some((item) => item.resourceId === "iron-ore"),
          "ore-moving did not contain physical Ore");
      }
      if (scenarioId === "storage-receiving-plates") {
        check(foundryStoredPlates(review) >= 1,
          "storage-receiving-plates did not contain a real Plate");
      }
      if (scenarioId === "phase-4-trade-ready") {
        check(foundryTradeReady(review), "phase-4-trade-ready was not ready");
      }
      if (scenarioId === "reset-phase-0") {
        check(foundryPhase(review) === 0 && foundryEvents(review).length === 0,
          "reset-phase-0 did not restore the exact review start");
      }
      await moveOutsideWorld(page);
      if (screenshotCases[scenarioId]) {
        report.captureChecks[screenshotCases[scenarioId]] = { pendingCleanCapture: true };
      }
      report.runtimePhases.push(await runtimeAudit(page, "review-" + scenarioId));
    }

    await loadFoundryReview(page, "reset-phase-0");
    await page.keyboard.press("BracketRight");
    await waitForSnapshot(page, (state) => foundryReviewState(state).scenarioId === "phase-0-core",
      "Foundry review forward wrap");
    await page.keyboard.press("BracketLeft");
    await waitForSnapshot(page, (state) => foundryReviewState(state).scenarioId === "reset-phase-0",
      "Foundry review backward wrap");

    // Edge can intermittently expose a partially composited instrumented Canvas.
    // Re-capture from clean pages using the same live application and renderer.
    await captureCleanReviewScreenshots(browser, report);

    for (const runtime of report.runtimePhases) {
      check(same(runtime.internalResolution, [480, 270]), runtime.label + ": internal resolution changed");
      check(same(runtime.displayResolution, [960, 540]), runtime.label + ": display resolution changed");
      check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
        runtime.label + ": non-integer CSS scale");
      check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
        runtime.label + ": nearest-neighbor CSS rendering inactive");
      check(runtime.cssCursor === "none", runtime.label + ": operating-system cursor visible");
      check(runtime.canvasAudit.smoothingViolations === 0, runtime.label + ": Canvas smoothing violation");
      check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0, runtime.label + ": fractional Canvas draw");
      check(runtime.canvasAudit.nonNativeScaleCalls.length === 0, runtime.label + ": non-native Canvas sprite scale");
      check(runtime.canvasAudit.nonIntegerTranslations.length === 0, runtime.label + ": fractional Canvas translation");
      check(runtime.canvasAudit.nonQuarterRotations.length === 0, runtime.label + ": non-quarter Canvas rotation");
    }
    check(Object.keys(report.captureChecks).length === screenshotNames.length,
      "not all six required screenshots were captured");
    check(browserMessages.length === 0, "browser console, page, response, request, or asset errors occurred");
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
    ordinary: report.ordinary,
    reviewCount: reviewScenarioIds.filter((id) => report.reviews[id]).length,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount
    })),
    screenshots: report.screenshots
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-09 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
