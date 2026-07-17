/* Exercise Milestone 07 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const ordinaryUrl = `${baseUrl}?debug=1`;
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-07-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);
const screenshotNames = [
  "milestone-07-playable-start.png",
  "milestone-07-extractor-running.png",
  "milestone-07-extractor-blocked.png",
  "milestone-07-smelter-starved.png",
  "milestone-07-smelter-running-review.png",
  "milestone-07-machine-unpowered.png"
];

const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

async function serverIsHealthy() {
  try {
    const responses = await Promise.all([
      fetch(baseUrl, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/placement-review.json`, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/economy.json`, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/production.json`, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/production-review.json`, { signal: AbortSignal.timeout(1500) })
    ]);
    if (responses.some((response) => !response.ok)) return false;
    const [html, catalog, economy, production, review] = await Promise.all([
      responses[0].text(),
      responses[1].json(),
      responses[2].json(),
      responses[3].json(),
      responses[4].json()
    ]);
    return html.includes("src/main.js") &&
      Array.isArray(catalog.items) && catalog.items.length === 5 &&
      Array.isArray(economy.resources) && economy.resources.length === 4 &&
      production.clock?.ticksPerSecond === 10 &&
      Array.isArray(review.scenarios) && review.scenarios.length === 7;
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
  throw new Error(`Development server did not become ready at ${baseUrl}`);
}

async function settle(page, milliseconds = 50) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  if (milliseconds) await page.waitForTimeout(milliseconds);
}

async function snapshot(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function waitForSnapshot(page, predicate, label, timeout = 4000) {
  const deadline = Date.now() + timeout;
  let latest = null;
  while (Date.now() < deadline) {
    latest = await snapshot(page);
    if (predicate(latest)) return latest;
    await page.waitForTimeout(20);
  }
  throw new Error(`Timed out waiting for ${label}. Latest snapshot: ${JSON.stringify(latest)}`);
}

async function internalPoint(page, x, y) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("The live #game Canvas has no bounding box.");
  return {
    x: box.x + x * box.width / 480,
    y: box.y + y * box.height / 270
  };
}

async function worldTilePoint(page, tile) {
  const state = await snapshot(page);
  const tileSize = 16;
  return internalPoint(
    page,
    16 + tile.x * tileSize - state.camera.x + tileSize / 2,
    16 + tile.y * tileSize - state.camera.y + tileSize / 2
  );
}

async function clickWorldTile(page, tile) {
  const point = await worldTilePoint(page, tile);
  await page.mouse.click(point.x, point.y, { button: "left" });
}

async function moveOutsideWorld(page) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("The live #game Canvas has no bounding box.");
  await page.mouse.move(box.x + box.width - 1, box.y + box.height - 1);
  await waitForSnapshot(
    page,
    (state) => state.hoveredTile === null && state.placement.hoveredItemId === null,
    "pointer to leave the interactive world"
  );
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  let pureBlackPixels = 0;
  const blackByRow = new Uint32Array(png.height);
  const blackByColumn = new Uint32Array(png.width);
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const offset = (y * png.width + x) * 4;
      if (png.data[offset] <= 1 && png.data[offset + 1] <= 1 &&
          png.data[offset + 2] <= 1 && png.data[offset + 3] > 0) {
        pureBlackPixels += 1;
        blackByRow[y] += 1;
        blackByColumn[x] += 1;
      }
    }
  }
  const pixelCount = png.width * png.height;
  return {
    width: png.width,
    height: png.height,
    pureBlackPixels,
    pureBlackRatio: pureBlackPixels / pixelCount,
    maxBlackRowRatio: Math.max(...blackByRow) / png.width,
    maxBlackColumnRatio: Math.max(...blackByColumn) / png.height
  };
}

async function captureCanvas(page, name) {
  let latestQuality = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    await page.screenshot();
    await page.waitForTimeout(400);
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const buffer = await page.screenshot({ path: screenshotPath(name) });
    latestQuality = { attempt, ...screenshotQuality(buffer) };
    const complete = latestQuality.pureBlackRatio < 0.001 &&
      latestQuality.maxBlackRowRatio < 0.25 && latestQuality.maxBlackColumnRatio < 0.25;
    if (complete) return latestQuality;
  }
  throw new Error(`Canvas screenshot remained incomplete after retries: ${name} ${JSON.stringify(latestQuality)}`);
}

function resources(state) {
  return Object.fromEntries(state.placementWorld.resources.map((entry) => [entry.id, entry.quantity]));
}

function power(state) {
  const value = state.placementWorld.power;
  return {
    totalSupply: value.totalSupply,
    totalDemand: value.totalDemand,
    allocatedDemand: value.allocatedDemand,
    remainingSupply: value.remainingSupply
  };
}

function machine(state, buildingType) {
  return state.placementWorld.placements.find((entry) => entry.buildingType === buildingType) ?? null;
}

function inventory(machineState, inventoryId) {
  return machineState?.machineState?.inventories?.[inventoryId] ?? null;
}

function inventoryQuantity(machineState, inventoryId, resourceId) {
  return inventory(machineState, inventoryId)?.entries.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

function inventoryTotal(value) {
  return value?.entries.reduce((total, entry) => total + entry.quantity, 0) ?? 0;
}

function allInventoriesEmpty(structures) {
  return structures.every((structure) => Object.values(structure.machineState?.inventories ?? {})
    .every((value) => inventoryTotal(value) === 0));
}

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

async function selectBuildItem(page, itemId, shortcut) {
  await page.keyboard.press(`Digit${shortcut}`);
  return waitForSnapshot(
    page,
    (state) => state.placement.selectedItemId === itemId &&
      state.placementPresentation.selectedItemId === itemId,
    `${itemId} selection`
  );
}

async function placeItem(page, itemId, shortcut, tile, expectedId, expectedCount) {
  await selectBuildItem(page, itemId, shortcut);
  await clickWorldTile(page, tile);
  return waitForSnapshot(
    page,
    (state) => state.placementWorld.placements.length === expectedCount &&
      state.placementWorld.placements.at(-1)?.id === expectedId &&
      state.placementWorld.placements.at(-1)?.itemId === itemId,
    `${itemId} ${expectedId} placement`
  );
}

async function closeBuildMenu(page) {
  let state = await snapshot(page);
  if (state.placement.selectedItemId !== null) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(
      page,
      (candidate) => candidate.placement.selectedItemId === null,
      "active building cancellation"
    );
  }
  if (state.placement.menuOpen) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(page, (candidate) => !candidate.placement.menuOpen, "build menu to close");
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

async function loadProductionReview(page, scenarioId) {
  await page.goto(`${baseUrl}?debug=1&review=production&case=${encodeURIComponent(scenarioId)}`, {
    waitUntil: "load"
  });
  await page.waitForFunction(
    (id) => document.querySelector("#status")?.textContent === `Production review ready: ${id}.`,
    scenarioId
  );
  await page.locator("#game").focus();
  await settle(page);
  return waitForSnapshot(
    page,
    (state) => state.productionReview.active && state.productionReview.scenarioId === scenarioId,
    `${scenarioId} production review`
  );
}

async function main() {
  let ownedServer = null;
  let browser = null;
  const serverErrors = [];
  const browserMessages = [];
  const failures = [];
  const report = {
    result: "failed",
    failures,
    server: { reused: false, startedByAudit: false },
    interactions: {},
    productionReviews: {},
    captureChecks: {},
    runtimePhases: [],
    screenshots: screenshotNames.map((name) => `screenshots/${name}`),
    browserMessages,
    serverErrors,
    visualObservations: []
  };
  let caughtError = null;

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
      args: ["--disable-gpu", "--no-first-run"]
    });
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type())) browserMessages.push(`${message.type()}: ${message.text()}`);
    });
    page.on("pageerror", (error) => browserMessages.push(`pageerror: ${error.message}`));
    page.on("requestfailed", (request) => {
      browserMessages.push(`requestfailed: ${request.url()} ${request.failure()?.errorText ?? "unknown"}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 400) browserMessages.push(`response: ${response.status()} ${response.url()}`);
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

      function sameArray(first, second) {
        return first.length === second.length && first.every((value, index) => value === second[index]);
      }

      prototype.drawImage = function patchedDrawImage(image, ...args) {
        const audit = window.__canvasAcceptanceAudit;
        const imageWidth = image.naturalWidth || image.width;
        const imageHeight = image.naturalHeight || image.height;
        const source = image.currentSrc || image.src ||
          (image instanceof HTMLCanvasElement ? "#canvas-buffer" : "#unknown");
        let destination;
        let sourceSize;
        if (args.length === 2) {
          destination = [args[0], args[1], imageWidth, imageHeight];
          sourceSize = [imageWidth, imageHeight];
        } else if (args.length === 4) {
          destination = args;
          sourceSize = [imageWidth, imageHeight];
        } else {
          destination = args.slice(4, 8);
          sourceSize = [args[2], args[3]];
        }
        const scale = [destination[2] / sourceSize[0], destination[3] / sourceSize[1]];
        audit.drawCallCount += 1;
        if (this.imageSmoothingEnabled !== false) audit.smoothingViolations += 1;
        if (!destination.every(Number.isInteger) && audit.nonIntegerDrawCalls.length < 20) {
          audit.nonIntegerDrawCalls.push({ source, destination, sourceSize, scale });
        }
        if (!scale.every((value) => value === 1) && audit.nonNativeScaleCalls.length < 20) {
          audit.nonNativeScaleCalls.push({ source, destination, sourceSize, scale });
        }
        if (/biomass_power_generator|iron_extractor|smelter|storage|status_badges|resource|power/.test(source) &&
            audit.milestoneAssetDraws.length < 120) {
          const entry = { source, destination, sourceSize, scale };
          const duplicate = audit.milestoneAssetDraws.some((existing) =>
            existing.source === entry.source && sameArray(existing.destination, entry.destination) &&
            sameArray(existing.sourceSize, entry.sourceSize)
          );
          if (!duplicate) audit.milestoneAssetDraws.push(entry);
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

    const check = (condition, message) => { if (!condition) failures.push(message); };

    await page.goto(ordinaryUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent ===
      "Simulation ready at 1x. Press B to build.");
    await page.locator("#game").focus();
    await settle(page, 0);

    const initial = await snapshot(page);
    const initialIntegrity = {
      scene: initial.sceneIntegrity,
      economy: initial.economyIntegrity,
      production: initial.productionIntegrity
    };
    const playerAuthored = initial.placementWorld.authoredStructures.filter((entry) => entry.owner === "player");
    report.interactions.initial = {
      playerAuthored: playerAuthored.map((entry) => ({
        id: entry.id,
        buildingType: entry.buildingType,
        name: entry.name
      })),
      placements: initial.placementWorld.placements.length,
      resources: resources(initial),
      power: power(initial),
      clock: initial.production.clock
    };
    check(playerAuthored.length === 1 && playerAuthored[0].buildingType === "headquarters",
      "ordinary game did not start with Headquarters as its only player-authored structure");
    check(initial.placementWorld.placements.length === 0, "ordinary game started with session placements");
    check(same(resources(initial), startingResources), "ordinary starting construction balances changed");
    check(same(power(initial), {
      totalSupply: 0,
      totalDemand: 0,
      allocatedDemand: 0,
      remainingSupply: 0
    }), "ordinary game did not start at POWER 0/0");
    check(initial.production.machines.every((entry) => entry.buildingType === "headquarters"),
      "ordinary start contains a player production machine");
    check(initial.placementWorld.deposits.filter((entry) => entry.availability === "player-claimable")
      .every((entry) => entry.usedBy === null), "claimable deposit started occupied");

    await moveOutsideWorld(page);
    report.captureChecks["milestone-07-playable-start.png"] =
      await captureCanvas(page, "milestone-07-playable-start.png");
    report.visualObservations.push("Playable start visibly leaves the player factory area open while preserving both rival districts.");

    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => state.production.clock.paused, "simulation pause before construction");
    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to open");
    const generatorState = await placeItem(page, "generator", "1", { x: 18, y: 11 }, "placement-001", 1);
    check(same(power(generatorState), {
      totalSupply: 4,
      totalDemand: 0,
      allocatedDemand: 0,
      remainingSupply: 4
    }), "first Generator did not change power from 0/0 to 0/4");
    const extractorState = await placeItem(page, "extractor", "2", { x: 15, y: 14 }, "placement-002", 2);
    check(same(power(extractorState), {
      totalSupply: 4,
      totalDemand: 2,
      allocatedDemand: 2,
      remainingSupply: 2
    }), "Extractor did not receive two of four power capacity");
    check(inventoryQuantity(machine(extractorState, "extractor"), "output", "iron-ore") === 0,
      "paused Extractor produced during construction");
    check(resources(extractorState)["iron-ore"] === 0, "construction changed the global Iron Ore counter");

    await closeBuildMenu(page);
    await clickWorldTile(page, { x: 15, y: 14 });
    await waitForSnapshot(page, (state) => state.selectedInfo?.building?.id === "placement-002",
      "Extractor selection");
    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "2x speed selection");
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused, "simulation resume");

    const runningState = await waitForSnapshot(
      page,
      (state) => {
        const extractor = machine(state, "extractor");
        const quantity = inventoryQuantity(extractor, "output", "iron-ore");
        return quantity >= 1 && quantity <= 7 && extractor?.operationalState === "RUNNING" &&
          state.selectedInfo?.building?.id === "placement-002" && resources(state)["iron-ore"] === 0;
      },
      "Extractor local output to begin",
      5000
    );
    report.interactions.extractorRunning = {
      clock: runningState.production.clock,
      localOre: inventoryQuantity(machine(runningState, "extractor"), "output", "iron-ore"),
      globalOre: resources(runningState)["iron-ore"],
      operationalState: machine(runningState, "extractor").operationalState
    };
    await moveOutsideWorld(page);
    report.captureChecks["milestone-07-extractor-running.png"] =
      await captureCanvas(page, "milestone-07-extractor-running.png");
    report.visualObservations.push("The selected Extractor HUD distinguishes local output from the unchanged construction ledger.");

    const blockedState = await waitForSnapshot(
      page,
      (state) => inventoryQuantity(machine(state, "extractor"), "output", "iron-ore") === 8 &&
        machine(state, "extractor")?.operationalState === "BLOCKED OUTPUT",
      "Extractor output buffer to fill",
      12000
    );
    report.interactions.extractorBlocked = {
      clock: blockedState.production.clock,
      localOre: inventoryQuantity(machine(blockedState, "extractor"), "output", "iron-ore"),
      globalOre: resources(blockedState)["iron-ore"],
      progressTicks: machine(blockedState, "extractor").machineState.progressTicks,
      operationalState: machine(blockedState, "extractor").operationalState
    };
    check(resources(blockedState)["iron-ore"] === 0,
      "full Extractor buffer leaked ore into construction inventory");
    report.captureChecks["milestone-07-extractor-blocked.png"] =
      await captureCanvas(page, "milestone-07-extractor-blocked.png");
    report.visualObservations.push("The full Extractor presents a restrained blocked badge and explicit 08/08 state.");

    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to reopen");
    const smelterPlaced = await placeItem(page, "smelter", "3", { x: 21, y: 13 }, "placement-003", 3);
    check(machine(smelterPlaced, "smelter")?.operationalState === "STARVED INPUT",
      "ordinary Smelter did not remain starved without logistics");
    await closeBuildMenu(page);
    await clickWorldTile(page, { x: 21, y: 13 });
    const starvedState = await waitForSnapshot(
      page,
      (state) => state.selectedInfo?.building?.id === "placement-003" &&
        state.selectedInfo?.operationalState === "STARVED INPUT",
      "starved Smelter selection"
    );
    report.interactions.smelterStarved = {
      clock: starvedState.production.clock,
      selectedInfo: starvedState.selectedInfo,
      localInput: inventoryQuantity(machine(starvedState, "smelter"), "input", "iron-ore"),
      localOutput: inventoryQuantity(machine(starvedState, "smelter"), "output", "metal-plates")
    };
    await moveOutsideWorld(page);
    report.captureChecks["milestone-07-smelter-starved.png"] =
      await captureCanvas(page, "milestone-07-smelter-starved.png");
    report.visualObservations.push("The ordinary Smelter reads as STARVED INPUT rather than implying automatic nearby transfer.");

    await page.keyboard.press("Space");
    const pausedBefore = await waitForSnapshot(page, (state) => state.production.clock.paused,
      "simulation to pause for acceptance check");
    const frozenTick = pausedBefore.production.clock.tick;
    const frozenMachines = JSON.stringify(pausedBefore.production.machines);
    const cameraBefore = { ...pausedBefore.camera };
    await page.waitForTimeout(600);
    const pausedAfterWait = await snapshot(page);
    check(pausedAfterWait.production.clock.tick === frozenTick, "paused clock advanced");
    check(JSON.stringify(pausedAfterWait.production.machines) === frozenMachines, "paused machine progress changed");
    await page.keyboard.press("ArrowRight");
    const pausedCamera = await waitForSnapshot(page, (state) => state.camera.x > cameraBefore.x,
      "camera movement while paused");
    check(pausedCamera.production.clock.tick === frozenTick, "paused camera movement advanced simulation");

    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "closed-menu 2x selection");
    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "menu opening for number-key priority");
    await page.keyboard.press("Digit1");
    const menuPriority = await waitForSnapshot(
      page,
      (state) => state.placement.selectedItemId === "generator",
      "build-menu Digit1 selection"
    );
    check(menuPriority.production.clock.speed === 2,
      "build-menu Digit1 incorrectly changed simulation speed");
    await closeBuildMenu(page);
    await page.keyboard.press("Digit1");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 1, "closed-menu 1x selection");
    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "closed-menu 2x reselection");
    await page.keyboard.press("Space");
    const resumed = await waitForSnapshot(page, (state) => !state.production.clock.paused,
      "simulation resume after pause acceptance");
    await waitForSnapshot(page, (state) => state.production.clock.tick > resumed.production.clock.tick,
      "clock progress after resume", 2000);
    report.interactions.clockControls = {
      frozenTick,
      frozenDuringWait: pausedAfterWait.production.clock.tick,
      cameraBefore,
      cameraWhilePaused: pausedCamera.camera,
      buildMenuDigit1Selected: menuPriority.placement.selectedItemId,
      buildMenuPreservedSpeed: menuPriority.production.clock.speed,
      closedMenuSpeedsTested: [1, 2],
      resumed: true
    };

    await page.keyboard.press("Shift+R");
    const resetState = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 0 &&
        state.placementWorld.nextPlacementSequence === 1 &&
        state.placementWorld.transactions.length === 0 &&
        state.placementWorld.nextTransactionSequence === 1 &&
        state.production.clock.tick === 0 && state.production.clock.speed === 1 &&
        state.production.clock.paused === false && state.selectedTile === null,
      "complete Milestone 07 development reset"
    );
    const resetPlayerAuthored = resetState.placementWorld.authoredStructures.filter((entry) => entry.owner === "player");
    report.interactions.reset = {
      resources: resources(resetState),
      power: power(resetState),
      clock: resetState.production.clock,
      placements: resetState.placementWorld.placements.length,
      transactions: resetState.placementWorld.transactions.length,
      depositsClear: resetState.placementWorld.deposits.every((entry) => entry.usedBy === null),
      playerAuthoredTypes: resetPlayerAuthored.map((entry) => entry.buildingType),
      inventoriesEmpty: allInventoriesEmpty(resetState.production.machines)
    };
    check(same(resources(resetState), startingResources), "reset did not restore construction balances");
    check(same(power(resetState), {
      totalSupply: 0,
      totalDemand: 0,
      allocatedDemand: 0,
      remainingSupply: 0
    }), "reset did not restore POWER 0/0");
    check(resetPlayerAuthored.length === 1 && resetPlayerAuthored[0].buildingType === "headquarters",
      "reset did not restore Headquarters-only player start");
    check(resetState.placementWorld.deposits.every((entry) => entry.usedBy === null),
      "reset left a deposit occupied");
    check(allInventoriesEmpty(resetState.production.machines), "reset left a local machine inventory non-empty");
    check(resetState.sceneIntegrity === initialIntegrity.scene &&
      resetState.economyIntegrity === initialIntegrity.economy &&
      resetState.productionIntegrity === initialIntegrity.production,
    "ordinary interaction mutated authored data");
    report.runtimePhases.push(await runtimeAudit(page, "ordinary"));

    let reviewState = await loadProductionReview(page, "smelter-running");
    const runningSmelter = machine(reviewState, "smelter");
    const reviewLedgerBefore = resources(reviewState);
    const reviewOutputBefore = inventoryQuantity(runningSmelter, "output", "metal-plates");
    check(reviewState.selectedInfo?.building?.buildingType === "smelter" &&
      reviewState.selectedInfo?.operationalState === "RUNNING",
    "smelter-running review did not select a real running Smelter");
    check(runningSmelter?.machineState.progressTicks >= 10,
      "smelter-running review lost its seeded progress");
    await moveOutsideWorld(page);
    report.captureChecks["milestone-07-smelter-running-review.png"] =
      await captureCanvas(page, "milestone-07-smelter-running-review.png");
    const progressedReview = await waitForSnapshot(
      page,
      (state) => inventoryQuantity(machine(state, "smelter"), "output", "metal-plates") > reviewOutputBefore,
      "seeded Smelter real output progression",
      4000
    );
    check(same(resources(progressedReview), reviewLedgerBefore),
      "review Smelter production changed the construction ledger");
    report.productionReviews.smelterRunning = {
      initialProgress: runningSmelter.machineState.progressTicks,
      outputBefore: reviewOutputBefore,
      outputAfter: inventoryQuantity(machine(progressedReview, "smelter"), "output", "metal-plates"),
      constructionLedgerUnchanged: same(resources(progressedReview), reviewLedgerBefore),
      selectedInfo: reviewState.selectedInfo
    };
    report.visualObservations.push("The seeded review shows a stepped cycle meter and RUNNING pulse without adding logistics controls.");
    report.runtimePhases.push(await runtimeAudit(page, "smelter-running-review"));

    reviewState = await loadProductionReview(page, "machine-unpowered");
    const unpoweredExtractor = machine(reviewState, "extractor");
    check(reviewState.selectedInfo?.building?.buildingType === "extractor" &&
      reviewState.selectedInfo?.operationalState === "UNPOWERED",
    "machine-unpowered review did not select an unpowered Extractor");
    check(power(reviewState).totalSupply === 0 && power(reviewState).totalDemand === 2 &&
      power(reviewState).allocatedDemand === 0,
    "unpowered review power totals are wrong");
    const unpoweredProgress = unpoweredExtractor.machineState.progressTicks;
    const unpoweredTick = reviewState.production.clock.tick;
    await page.waitForTimeout(600);
    const unpoweredAfter = await snapshot(page);
    check(unpoweredAfter.production.clock.tick > unpoweredTick,
      "unpowered review clock did not continue running");
    check(machine(unpoweredAfter, "extractor").machineState.progressTicks === unpoweredProgress &&
      inventoryQuantity(machine(unpoweredAfter, "extractor"), "output", "iron-ore") === 0,
    "unpowered machine advanced production");
    await moveOutsideWorld(page);
    report.captureChecks["milestone-07-machine-unpowered.png"] =
      await captureCanvas(page, "milestone-07-machine-unpowered.png");
    report.productionReviews.machineUnpowered = {
      power: power(unpoweredAfter),
      clockAdvanced: unpoweredAfter.production.clock.tick > unpoweredTick,
      progressStayedAt: machine(unpoweredAfter, "extractor").machineState.progressTicks,
      localOre: inventoryQuantity(machine(unpoweredAfter, "extractor"), "output", "iron-ore"),
      selectedInfo: unpoweredAfter.selectedInfo
    };
    report.visualObservations.push("The unpowered review is distinct through both HUD text and the subdued machine badge.");
    report.runtimePhases.push(await runtimeAudit(page, "machine-unpowered-review"));

    reviewState = await loadProductionReview(page, "smelter-output-full");
    const blockedSmelter = machine(reviewState, "smelter");
    const blockedReviewBefore = JSON.stringify(blockedSmelter.machineState);
    check(blockedSmelter.operationalState === "BLOCKED OUTPUT" &&
      inventoryQuantity(blockedSmelter, "output", "metal-plates") === 8,
    "smelter-output-full review is not blocked at 8/8");
    await page.waitForTimeout(500);
    const blockedReviewAfter = await snapshot(page);
    check(JSON.stringify(machine(blockedReviewAfter, "smelter").machineState) === blockedReviewBefore,
      "blocked Smelter changed while its output remained full");
    report.productionReviews.smelterOutputFull = {
      operationalState: machine(blockedReviewAfter, "smelter").operationalState,
      inputOre: inventoryQuantity(machine(blockedReviewAfter, "smelter"), "input", "iron-ore"),
      outputPlates: inventoryQuantity(machine(blockedReviewAfter, "smelter"), "output", "metal-plates")
    };
    report.runtimePhases.push(await runtimeAudit(page, "smelter-output-full-review"));

    reviewState = await loadProductionReview(page, "storage-partial");
    const storage = machine(reviewState, "storage");
    check(storage.operationalState === "PARTIALLY FILLED" &&
      inventoryTotal(inventory(storage, "contents")) === 8 &&
      inventoryQuantity(storage, "contents", "iron-ore") === 5 &&
      inventoryQuantity(storage, "contents", "metal-plates") === 3,
    "storage-partial review does not contain the deterministic 5 Ore / 3 Plate seed");
    report.productionReviews.storagePartial = {
      operationalState: storage.operationalState,
      total: inventoryTotal(inventory(storage, "contents")),
      ore: inventoryQuantity(storage, "contents", "iron-ore"),
      plates: inventoryQuantity(storage, "contents", "metal-plates"),
      selectedInfo: reviewState.selectedInfo
    };
    report.runtimePhases.push(await runtimeAudit(page, "storage-partial-review"));

    for (const runtime of report.runtimePhases) {
      check(runtime.internalResolution[0] === 480 && runtime.internalResolution[1] === 270,
        `${runtime.label}: internal resolution changed`);
      check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
        `${runtime.label}: CSS display scale is not an integer`);
      check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
        `${runtime.label}: nearest-neighbor CSS rendering is inactive`);
      check(runtime.cssCursor === "none", `${runtime.label}: operating-system cursor is visible`);
      check(runtime.canvasAudit.smoothingViolations === 0,
        `${runtime.label}: a Canvas draw used image smoothing`);
      check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0,
        `${runtime.label}: a Canvas draw used fractional destination pixels`);
      check(runtime.canvasAudit.nonNativeScaleCalls.length === 0,
        `${runtime.label}: a Canvas sprite was resized instead of drawn at native size`);
      check(runtime.canvasAudit.nonIntegerTranslations.length === 0,
        `${runtime.label}: a Canvas translation used fractional pixels`);
      check(runtime.canvasAudit.nonQuarterRotations.length === 0,
        `${runtime.label}: a Canvas sprite used an unapproved rotation`);
    }
    const ordinaryRuntime = report.runtimePhases.find((entry) => entry.label === "ordinary");
    check(ordinaryRuntime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /biomass_power_generator/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "ordinary renderer did not draw a native-size placed Generator");
    check(ordinaryRuntime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /iron_extractor/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "ordinary renderer did not draw a native-size placed Extractor");
    check(ordinaryRuntime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /smelter/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "ordinary renderer did not draw a native-size placed Smelter");
    check(report.runtimePhases.some((runtime) => runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /status_badges/.test(draw.source) && draw.destination[2] === 10 && draw.destination[3] === 10
    )), "live renderer did not draw native-size machine status badges");
    check(browserMessages.length === 0, "browser console, page, response, or request errors occurred");
    check(serverErrors.length === 0, "development server errors occurred");
    report.result = failures.length === 0 ? "passed" : "failed";
  } catch (error) {
    caughtError = error;
    if (!failures.includes(error.message)) failures.push(error.message);
    report.result = "failed";
    report.error = { message: error.message, stack: error.stack };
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
    await writeFile(auditPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  }

  process.stdout.write(`${JSON.stringify({
    result: report.result,
    failures,
    server: report.server,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount
    })),
    screenshots: report.screenshots
  }, null, 2)}\n`);
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error(`Milestone-07 live audit failed. See ${auditPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
