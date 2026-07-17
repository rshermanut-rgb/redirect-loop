/* Exercise Milestone 08 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const ordinaryUrl = baseUrl + "?debug=1";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-08-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);
const screenshotNames = [
  "milestone-08-conveyor-placement-direction.png",
  "milestone-08-ore-on-conveyor.png",
  "milestone-08-smelter-receiving-ore.png",
  "milestone-08-plate-to-storage.png",
  "milestone-08-conveyor-blocked.png",
  "milestone-08-complete-production-chain.png"
];
const reviewScenarioIds = [
  "straight-eastbound",
  "northbound-line",
  "corner-path",
  "extractor-output",
  "conveyor-to-smelter",
  "smelter-to-storage",
  "blocked-destination",
  "full-smelter-input",
  "full-storage",
  "invalid-resource-smelter",
  "two-sources-one-destination",
  "complete-chain"
];
const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

async function serverIsHealthy() {
  try {
    const paths = [
      "",
      "data/placement-review.json",
      "data/economy.json",
      "data/production.json",
      "data/production-review.json",
      "data/logistics.json",
      "data/logistics-review.json"
    ];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(1500) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const logistics = await responses[5].json();
    const review = await responses[6].json();
    return html.includes("src/main.js") &&
      logistics.movementTicksPerTile === 10 &&
      Array.isArray(review.scenarios) &&
      review.scenarios.length === reviewScenarioIds.length;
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
  return {
    x: box.x + x * box.width / 480,
    y: box.y + y * box.height / 270
  };
}

async function worldTilePoint(page, tile) {
  const state = await snapshot(page);
  return internalPoint(
    page,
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
  await waitForSnapshot(page, (state) => state.hoveredTile === null, "pointer to leave the world");
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  let pureBlackPixels = 0;
  let projectBackgroundPixels = 0;
  let worldProjectBackgroundPixels = 0;
  let worldPixels = 0;
  const blackByRow = new Uint32Array(png.height);
  const blackByColumn = new Uint32Array(png.width);
  const worldBackgroundByRow = new Uint32Array(png.height);
  const worldBackgroundByColumn = new Uint32Array(png.width);
  const worldLeft = Math.floor(png.width * 16 / 480);
  const worldRight = Math.ceil(png.width * 464 / 480);
  const worldTop = Math.floor(png.height * 16 / 270);
  const worldBottom = Math.ceil(png.height * 208 / 270);
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      const offset = (y * png.width + x) * 4;
      const isProjectBackground = png.data[offset] === 8 &&
        png.data[offset + 1] === 11 && png.data[offset + 2] === 23 &&
        png.data[offset + 3] > 0;
      if (png.data[offset] <= 1 && png.data[offset + 1] <= 1 &&
          png.data[offset + 2] <= 1 && png.data[offset + 3] > 0) {
        pureBlackPixels += 1;
        blackByRow[y] += 1;
        blackByColumn[x] += 1;
      }
      if (isProjectBackground) projectBackgroundPixels += 1;
      if (x >= worldLeft && x < worldRight && y >= worldTop && y < worldBottom) {
        worldPixels += 1;
        if (isProjectBackground) {
          worldProjectBackgroundPixels += 1;
          worldBackgroundByRow[y] += 1;
          worldBackgroundByColumn[x] += 1;
        }
      }
    }
  }
  let maxWorldBackgroundRowRatio = 0;
  for (let y = worldTop; y < worldBottom; y += 1) {
    maxWorldBackgroundRowRatio = Math.max(
      maxWorldBackgroundRowRatio,
      worldBackgroundByRow[y] / (worldRight - worldLeft)
    );
  }
  let maxWorldBackgroundColumnRatio = 0;
  for (let x = worldLeft; x < worldRight; x += 1) {
    maxWorldBackgroundColumnRatio = Math.max(
      maxWorldBackgroundColumnRatio,
      worldBackgroundByColumn[x] / (worldBottom - worldTop)
    );
  }
  return {
    width: png.width,
    height: png.height,
    pureBlackPixels,
    pureBlackRatio: pureBlackPixels / (png.width * png.height),
    maxBlackRowRatio: Math.max(...blackByRow) / png.width,
    maxBlackColumnRatio: Math.max(...blackByColumn) / png.height,
    projectBackgroundPixels,
    projectBackgroundRatio: projectBackgroundPixels / (png.width * png.height),
    worldProjectBackgroundPixels,
    worldProjectBackgroundRatio: worldProjectBackgroundPixels / worldPixels,
    maxWorldBackgroundRowRatio,
    maxWorldBackgroundColumnRatio
  };
}

async function captureCanvas(page, name) {
  let quality = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    // Prime the browser compositor before writing the acceptance artifact. The
    // backing Canvas can be complete while a headless screenshot still holds
    // stale, project-background-colored tiles from a previous frame.
    await page.screenshot();
    await page.waitForTimeout(400);
    await settle(page, 0);
    const buffer = await page.screenshot({ path: screenshotPath(name) });
    quality = { attempt, ...screenshotQuality(buffer) };
    if (quality.pureBlackRatio < 0.001 &&
        quality.maxBlackRowRatio < 0.25 &&
        quality.maxBlackColumnRatio < 0.25 &&
        quality.worldProjectBackgroundRatio < 0.05 &&
        quality.maxWorldBackgroundRowRatio < 0.5 &&
        quality.maxWorldBackgroundColumnRatio < 0.5) return quality;
  }
  throw new Error("Canvas screenshot remained incomplete: " + name + " " + JSON.stringify(quality));
}

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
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
  return state.placementWorld.placements.find((entry) => entry.buildingType === buildingType) || null;
}

function conveyors(state) {
  return state.placementWorld.placements.filter((entry) => entry.buildingType === "conveyor");
}

function conveyorAt(state, x, y) {
  return conveyors(state).find((entry) => entry.anchor.x === x && entry.anchor.y === y) || null;
}

function inventory(machineState, inventoryId) {
  return machineState && machineState.machineState && machineState.machineState.inventories ?
    machineState.machineState.inventories[inventoryId] || null : null;
}

function inventoryQuantity(machineState, inventoryId, resourceId) {
  const value = inventory(machineState, inventoryId);
  const entry = value && value.entries.find((candidate) => candidate.resourceId === resourceId);
  return entry ? entry.quantity : 0;
}

function inventoryTotal(value) {
  return value ? value.entries.reduce((total, entry) => total + entry.quantity, 0) : 0;
}

async function selectBuildItem(page, itemId, shortcut) {
  await page.keyboard.press("Digit" + shortcut);
  return waitForSnapshot(
    page,
    (state) => state.placement.selectedItemId === itemId &&
      state.placementPresentation.selectedItemId === itemId,
    itemId + " selection"
  );
}

async function placeBuild(page, itemId, shortcut, tile, expectedId, expectedCount) {
  await selectBuildItem(page, itemId, shortcut);
  await moveWorldTile(page, tile);
  await waitForSnapshot(
    page,
    (state) => state.placementPresentation.validation &&
      state.placementPresentation.validation.valid,
    itemId + " valid preview"
  );
  await clickWorldTile(page, tile);
  return waitForSnapshot(
    page,
    (state) => state.placementWorld.placements.length === expectedCount &&
      state.placementWorld.placements.at(-1).id === expectedId &&
      state.placementWorld.placements.at(-1).itemId === itemId,
    itemId + " placement"
  );
}

async function placeActiveConveyor(page, tile, expectedId, expectedCount) {
  await moveWorldTile(page, tile);
  await waitForSnapshot(
    page,
    (state) => state.placement.selectedItemId === "conveyor" &&
      state.placementPresentation.preview &&
      state.placementPresentation.preview.direction === "EAST" &&
      state.placementPresentation.validation.valid,
    "eastbound Conveyor preview at " + tile.x + "," + tile.y
  );
  await clickWorldTile(page, tile);
  return waitForSnapshot(
    page,
    (state) => state.placementWorld.placements.length === expectedCount &&
      state.placementWorld.placements.at(-1).id === expectedId &&
      state.placementWorld.placements.at(-1).direction === "EAST",
    "eastbound Conveyor " + expectedId
  );
}

async function closeBuildMenu(page) {
  let state = await snapshot(page);
  if (state.placement.selectedItemId !== null) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(
      page,
      (candidate) => candidate.placement.selectedItemId === null,
      "active placement cancellation"
    );
  }
  if (state.placement.menuOpen) {
    await page.keyboard.press("Escape");
    state = await waitForSnapshot(page, (candidate) => !candidate.placement.menuOpen, "build menu close");
  }
  return state;
}

async function runtimeAudit(page, label) {
  return page.evaluate((phaseLabel) => {
    const canvas = document.querySelector("#game");
    const rectangle = canvas.getBoundingClientRect();
    return {
      label: phaseLabel,
      status: document.querySelector("#status") && document.querySelector("#status").textContent,
      internalResolution: [canvas.width, canvas.height],
      displayResolution: [rectangle.width, rectangle.height],
      cssScale: [rectangle.width / canvas.width, rectangle.height / canvas.height],
      cssImageRendering: getComputedStyle(canvas).imageRendering,
      cssCursor: getComputedStyle(canvas).cursor,
      canvasAudit: window.__canvasAcceptanceAudit
    };
  }, label);
}

async function loadLogisticsReview(page, scenarioId) {
  await page.goto(
    baseUrl + "?debug=1&review=logistics&case=" + encodeURIComponent(scenarioId),
    { waitUntil: "load" }
  );
  await page.waitForFunction(
    (id) => document.querySelector("#status") &&
      document.querySelector("#status").textContent === "Logistics review ready: " + id + ".",
    scenarioId
  );
  await page.locator("#game").focus();
  await settle(page, 20);
  return waitForSnapshot(
    page,
    (state) => state.logisticsReview.active &&
      state.logisticsReview.scenarioId === scenarioId,
    scenarioId + " logistics review"
  );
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
    serverErrors,
    visualObservations: [
      "Directional ghosts and fixed port markers remain inside the integrated retro HUD and world aperture.",
      "Ore and Plate sprites use the same native six-pixel item family while retaining distinct silhouettes.",
      "Moving items follow integer-quantized straight and corner paths without display interpolation."
    ]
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
      args: ["--disable-gpu", "--no-first-run"]
    });
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    page.on("console", (message) => {
      if (["error", "warning"].includes(message.type())) {
        browserMessages.push(message.type() + ": " + message.text());
      }
    });
    page.on("pageerror", (error) => browserMessages.push("pageerror: " + error.message));
    page.on("requestfailed", (request) => {
      browserMessages.push("requestfailed: " + request.url() + " " +
        ((request.failure() && request.failure().errorText) || "unknown"));
    });
    page.on("response", (response) => {
      if (response.status() >= 400) {
        browserMessages.push("response: " + response.status() + " " + response.url());
      }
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
        return first.length === second.length &&
          first.every((value, index) => value === second[index]);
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
        if (/conveyor_directional|conveyor_items|machine_ports|ghost_conveyor_directional/.test(source) &&
            audit.milestoneAssetDraws.length < 200) {
          const entry = { source, destination, sourceSize, scale };
          const duplicate = audit.milestoneAssetDraws.some((existing) =>
            existing.source === entry.source &&
            sameArray(existing.destination, entry.destination) &&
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

    await page.goto(ordinaryUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status") &&
      document.querySelector("#status").textContent === "Simulation ready at 1x. Press B to build.");
    await page.locator("#game").focus();
    await settle(page, 0);

    const initial = await snapshot(page);
    const initialIntegrity = {
      scene: initial.sceneIntegrity,
      economy: initial.economyIntegrity,
      production: initial.productionIntegrity,
      logistics: initial.logisticsIntegrity,
      logisticsReview: initial.logisticsReviewIntegrity
    };
    const playerAuthored = initial.placementWorld.authoredStructures.filter((entry) => entry.owner === "player");
    report.ordinary.initial = {
      playerAuthored: playerAuthored.map((entry) => entry.buildingType),
      resources: resources(initial),
      power: power(initial),
      clock: initial.production.clock,
      direction: initial.placement.conveyorDirection
    };
    check(playerAuthored.length === 1 && playerAuthored[0].buildingType === "headquarters",
      "ordinary game did not start Headquarters-only");
    check(initial.placementWorld.placements.length === 0, "ordinary game started with session structures");
    check(same(resources(initial), startingResources), "ordinary resources changed");
    check(same(power(initial), {
      totalSupply: 0,
      totalDemand: 0,
      allocatedDemand: 0,
      remainingSupply: 0
    }), "ordinary power did not start at 0/0");
    check(initial.placement.conveyorDirection === "EAST", "ordinary placement direction did not start EAST");
    check(initial.logistics.conservation.conserved, "ordinary initial logistics audit is not conserved");

    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => state.production.clock.paused, "pause before construction");
    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu open");

    await placeBuild(page, "generator", 1, { x: 18, y: 11 }, "placement-001", 1);
    await placeBuild(page, "extractor", 2, { x: 15, y: 14 }, "placement-002", 2);
    await placeBuild(page, "smelter", 3, { x: 21, y: 14 }, "placement-003", 3);
    await placeBuild(page, "storage", 4, { x: 27, y: 14 }, "placement-004", 4);
    await selectBuildItem(page, "conveyor", 5);
    await moveWorldTile(page, { x: 17, y: 15 });
    await waitForSnapshot(page, (state) =>
      state.placementPresentation.preview &&
      state.placementPresentation.preview.direction === "EAST",
    "initial EAST Conveyor ghost");
    await page.keyboard.press("KeyR");
    const rotated = await waitForSnapshot(page, (state) =>
      state.placement.conveyorDirection === "SOUTH" &&
      state.placementPresentation.preview.direction === "SOUTH",
    "clockwise Conveyor rotation");
    check(rotated.placementPresentation.conveyorDirection === "SOUTH",
      "rotated direction did not reach HUD presentation");
    report.captureChecks["milestone-08-conveyor-placement-direction.png"] =
      await captureCanvas(page, "milestone-08-conveyor-placement-direction.png");
    await page.keyboard.press("Shift+KeyR");
    await waitForSnapshot(page, (state) =>
      state.placement.conveyorDirection === "EAST" &&
      state.placementPresentation.preview.direction === "EAST",
    "counterclockwise Conveyor rotation back to EAST");

    const beltTiles = [
      { x: 17, y: 15 }, { x: 18, y: 15 }, { x: 19, y: 15 }, { x: 20, y: 15 },
      { x: 23, y: 15 }, { x: 24, y: 15 }, { x: 25, y: 15 }, { x: 26, y: 15 }
    ];
    for (let index = 0; index < beltTiles.length; index += 1) {
      await placeActiveConveyor(
        page,
        beltTiles[index],
        "placement-" + String(index + 5).padStart(3, "0"),
        index + 5
      );
    }
    let built = await closeBuildMenu(page);
    check(built.placementWorld.placements.length === 12, "ordinary complete chain has wrong placement count");
    check(conveyors(built).length === 8 && conveyors(built).every((entry) => entry.direction === "EAST"),
      "ordinary chain did not retain eight EAST Conveyors");
    check(same(power(built), {
      totalSupply: 4,
      totalDemand: 4,
      allocatedDemand: 4,
      remainingSupply: 0
    }), "ordinary chain did not allocate exact 4/4 power");
    check(resources(built)["metal-plates"] === 10, "ordinary chain construction cost changed");

    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "2x before production");
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused, "resume production");

    const movingOre = await waitForSnapshot(
      page,
      (state) => conveyors(state).some((entry) =>
        entry.machineState.item &&
        entry.machineState.item.resourceId === "iron-ore" &&
        entry.machineState.item.movementProgressTicks >= 2 &&
        entry.machineState.item.movementProgressTicks <= 8
      ),
      "Ore moving mid-belt",
      8000
    );
    const oreBelt = conveyors(movingOre).find((entry) =>
      entry.machineState.item &&
      entry.machineState.item.resourceId === "iron-ore" &&
      entry.machineState.item.movementProgressTicks >= 2 &&
      entry.machineState.item.movementProgressTicks <= 8
    );
    await clickWorldTile(page, oreBelt.anchor);
    await waitForSnapshot(page, (state) => state.selectedInfo &&
      state.selectedInfo.building &&
      state.selectedInfo.building.id === oreBelt.id,
    "moving Ore Conveyor selection");
    await page.keyboard.press("Space");
    const pausedOre = await waitForSnapshot(page, (state) =>
      state.production.clock.paused &&
      state.logistics.conveyors.some((entry) => entry.machineState.item &&
        entry.machineState.item.id === oreBelt.machineState.item.id),
    "pause with Ore mid-belt");
    const frozenTick = pausedOre.production.clock.tick;
    const frozenConveyors = JSON.stringify(pausedOre.logistics.conveyors);
    await page.waitForTimeout(450);
    const stillPaused = await snapshot(page);
    check(stillPaused.production.clock.tick === frozenTick, "pause advanced simulation tick");
    check(JSON.stringify(stillPaused.logistics.conveyors) === frozenConveyors,
      "pause changed a Conveyor item");
    report.captureChecks["milestone-08-ore-on-conveyor.png"] =
      await captureCanvas(page, "milestone-08-ore-on-conveyor.png");

    await page.keyboard.press("Digit1");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 1, "1x while paused");
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) =>
      !state.production.clock.paused && state.production.clock.tick > frozenTick,
    "1x resume");
    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.production.clock.speed === 2, "2x resume");

    const smelterReceiving = await waitForSnapshot(
      page,
      (state) => inventoryQuantity(machine(state, "smelter"), "input", "iron-ore") === 1,
      "Smelter to receive one physical Ore",
      10000
    );
    await page.keyboard.press("Space");
    const pausedSmelterReceiving = await waitForSnapshot(
      page,
      (state) => state.production.clock.paused &&
        inventoryQuantity(machine(state, "smelter"), "input", "iron-ore") === 1,
      "pause with one Ore in Smelter"
    );
    await clickWorldTile(page, { x: 21, y: 14 });
    await waitForSnapshot(page, (state) => state.selectedInfo &&
      state.selectedInfo.building &&
      state.selectedInfo.building.buildingType === "smelter",
    "Smelter selection");
    await moveOutsideWorld(page);
    report.captureChecks["milestone-08-smelter-receiving-ore.png"] =
      await captureCanvas(page, "milestone-08-smelter-receiving-ore.png");
    report.ordinary.smelterReceiving = {
      tick: pausedSmelterReceiving.production.clock.tick,
      inputOre: inventoryQuantity(machine(pausedSmelterReceiving, "smelter"), "input", "iron-ore")
    };
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused,
      "resume after Smelter receipt capture");

    const activeRecipe = await waitForSnapshot(
      page,
      (state) => machine(state, "smelter").machineState.cycleActive &&
        state.logistics.audit.recipeConsumed["iron-ore"] >= 2,
      "two-Ore Smelter cycle",
      10000
    );
    report.ordinary.recipe = {
      tick: activeRecipe.production.clock.tick,
      consumedOre: activeRecipe.logistics.audit.recipeConsumed["iron-ore"],
      cycleActive: machine(activeRecipe, "smelter").machineState.cycleActive
    };

    const movingPlate = await waitForSnapshot(
      page,
      (state) => conveyors(state).some((entry) =>
        entry.machineState.item &&
        entry.machineState.item.resourceId === "metal-plates"
      ),
      "Plate moving toward Storage",
      12000
    );
    await page.keyboard.press("Space");
    const pausedPlate = await waitForSnapshot(
      page,
      (state) => state.production.clock.paused && conveyors(state).some((entry) =>
        entry.machineState.item && entry.machineState.item.resourceId === "metal-plates"
      ),
      "pause with Plate on Conveyor"
    );
    const plateBelt = conveyors(pausedPlate).find((entry) =>
      entry.machineState.item && entry.machineState.item.resourceId === "metal-plates"
    );
    await clickWorldTile(page, plateBelt.anchor);
    await waitForSnapshot(page, (state) => state.selectedInfo &&
      state.selectedInfo.building &&
      state.selectedInfo.building.id === plateBelt.id,
    "moving Plate Conveyor selection");
    await moveOutsideWorld(page);
    report.captureChecks["milestone-08-plate-to-storage.png"] =
      await captureCanvas(page, "milestone-08-plate-to-storage.png");
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => !state.production.clock.paused,
      "resume after moving Plate capture");

    const stored = await waitForSnapshot(
      page,
      (state) => inventoryQuantity(machine(state, "storage"), "contents", "metal-plates") >= 1,
      "Plate to enter Storage",
      12000
    );
    await clickWorldTile(page, { x: 27, y: 14 });
    await waitForSnapshot(page, (state) => state.selectedInfo &&
      state.selectedInfo.building &&
      state.selectedInfo.building.buildingType === "storage",
    "Storage selection");
    await moveOutsideWorld(page);
    report.captureChecks["milestone-08-complete-production-chain.png"] =
      await captureCanvas(page, "milestone-08-complete-production-chain.png");
    report.ordinary.completeChain = {
      tick: stored.production.clock.tick,
      storedPlates: inventoryQuantity(machine(stored, "storage"), "contents", "metal-plates"),
      constructionResources: resources(stored),
      conservation: stored.logistics.conservation
    };
    check(stored.logistics.conservation.conserved, "ordinary complete chain failed conservation");
    check(same(resources(stored), resources(built)),
      "physical logistics changed the construction ledger");
    report.runtimePhases.push(await runtimeAudit(page, "ordinary-complete-chain"));

    await page.keyboard.press("Shift+KeyR");
    const reset = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 0 &&
        state.production.clock.tick <= 1 &&
        state.placement.conveyorDirection === "EAST",
      "ordinary deterministic reset"
    );
    report.ordinary.reset = {
      tick: reset.production.clock.tick,
      speed: reset.production.clock.speed,
      paused: reset.production.clock.paused,
      resources: resources(reset),
      power: power(reset),
      nextPlacementSequence: reset.placementWorld.nextPlacementSequence,
      nextTransactionSequence: reset.placementWorld.nextTransactionSequence,
      nextItemSequence: reset.placementWorld.nextItemSequence,
      direction: reset.placement.conveyorDirection,
      conservation: reset.logistics.conservation
    };
    check(reset.production.clock.speed === 1 && !reset.production.clock.paused,
      "ordinary reset did not restore 1x unpaused clock");
    check(same(resources(reset), startingResources), "ordinary reset did not restore resources");
    check(same(power(reset), {
      totalSupply: 0,
      totalDemand: 0,
      allocatedDemand: 0,
      remainingSupply: 0
    }), "ordinary reset did not restore POWER 0/0");
    check(reset.placementWorld.nextPlacementSequence === 1 &&
      reset.placementWorld.nextTransactionSequence === 1 &&
      reset.placementWorld.nextItemSequence === 1,
    "ordinary reset did not restore deterministic IDs");
    check(reset.placementWorld.deposits.every((entry) => entry.usedBy === null),
      "ordinary reset left a claimed deposit");
    check(reset.logistics.conveyors.length === 0, "ordinary reset left Conveyor state");
    check(reset.logistics.conservation.conserved, "ordinary reset audit is not conserved");
    check(reset.sceneIntegrity === initialIntegrity.scene &&
      reset.economyIntegrity === initialIntegrity.economy &&
      reset.productionIntegrity === initialIntegrity.production &&
      reset.logisticsIntegrity === initialIntegrity.logistics &&
      reset.logisticsReviewIntegrity === initialIntegrity.logisticsReview,
    "development reset mutated authored data");

    for (const scenarioId of reviewScenarioIds) {
      let review = await loadLogisticsReview(page, scenarioId);
      const startTick = review.production.clock.tick;
      review = await waitForSnapshot(
        page,
        (state) => state.production.clock.tick > startTick,
        scenarioId + " real simulation tick",
        3000
      );
      check(review.logisticsReviewScenario.id === scenarioId,
        scenarioId + " route did not expose authored scenario");
      check(review.placementWorld.placements.length > 0,
        scenarioId + " route has no real placements");
      check(review.logistics.conservation.conserved,
        scenarioId + " route failed conservation");
      check(conveyors(review).every((entry) =>
        ["NORTH", "EAST", "SOUTH", "WEST"].includes(entry.direction)),
      scenarioId + " route contains an invalid direction");

      if (scenarioId === "blocked-destination") {
        review = await waitForSnapshot(
          page,
          (state) => conveyors(state).some((entry) => entry.operationalState === "BLOCKED"),
          "blocked destination Conveyor state",
          4000
        );
        const blocked = conveyors(review).find((entry) => entry.operationalState === "BLOCKED");
        await clickWorldTile(page, blocked.anchor);
        await waitForSnapshot(page, (state) => state.selectedInfo &&
          state.selectedInfo.building &&
          state.selectedInfo.building.id === blocked.id,
        "blocked Conveyor selection");
        await moveOutsideWorld(page);
        report.captureChecks["milestone-08-conveyor-blocked.png"] =
          await captureCanvas(page, "milestone-08-conveyor-blocked.png");
      }

      report.reviews[scenarioId] = {
        tick: review.production.clock.tick,
        placements: review.placementWorld.placements.length,
        conveyors: conveyors(review).map((entry) => ({
          id: entry.id,
          direction: entry.direction,
          operationalState: entry.operationalState,
          item: entry.machineState.item
        })),
        conservation: review.logistics.conservation
      };
      report.runtimePhases.push(await runtimeAudit(page, "review-" + scenarioId));

      if (scenarioId === "blocked-destination") {
        await page.keyboard.press("Shift+KeyR");
        const reviewReset = await waitForSnapshot(
          page,
          (state) => state.logisticsReview.scenarioId === "blocked-destination" &&
            state.production.clock.tick <= 1 &&
            state.placementWorld.nextPlacementSequence === 3 &&
            state.placementWorld.nextItemSequence === 3,
          "logistics review deterministic reset"
        );
        report.reviews[scenarioId].reset = {
          tick: reviewReset.production.clock.tick,
          nextPlacementSequence: reviewReset.placementWorld.nextPlacementSequence,
          nextItemSequence: reviewReset.placementWorld.nextItemSequence,
          direction: reviewReset.placement.conveyorDirection
        };
        check(reviewReset.placement.conveyorDirection === "EAST",
          "logistics review reset did not restore placement direction EAST");
      }
    }

    await loadLogisticsReview(page, "complete-chain");
    await page.keyboard.press("BracketRight");
    await waitForSnapshot(page, (state) => state.logisticsReview.scenarioId === "straight-eastbound",
      "review cycling wrap forward");
    await page.keyboard.press("BracketLeft");
    await waitForSnapshot(page, (state) => state.logisticsReview.scenarioId === "complete-chain",
      "review cycling wrap backward");
    report.reviews.cycling = { forwardWrap: "straight-eastbound", backwardWrap: "complete-chain" };

    for (const runtime of report.runtimePhases) {
      check(same(runtime.internalResolution, [480, 270]), runtime.label + ": internal resolution changed");
      check(same(runtime.displayResolution, [960, 540]), runtime.label + ": display resolution changed");
      check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
        runtime.label + ": non-integer CSS scale");
      check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
        runtime.label + ": nearest-neighbor CSS rendering inactive");
      check(runtime.cssCursor === "none", runtime.label + ": operating-system cursor visible");
      check(runtime.canvasAudit.smoothingViolations === 0,
        runtime.label + ": Canvas smoothing violation");
      check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0,
        runtime.label + ": fractional Canvas draw");
      check(runtime.canvasAudit.nonNativeScaleCalls.length === 0,
        runtime.label + ": non-native Canvas sprite scale");
      check(runtime.canvasAudit.nonIntegerTranslations.length === 0,
        runtime.label + ": fractional Canvas translation");
      check(runtime.canvasAudit.nonQuarterRotations.length === 0,
        runtime.label + ": non-quarter Canvas rotation");
    }

    const allAssetDraws = report.runtimePhases.flatMap((entry) =>
      entry.canvasAudit.milestoneAssetDraws
    );
    check(allAssetDraws.some((draw) => /conveyor_directional/.test(draw.source) &&
      same(draw.sourceSize, [16, 16]) && same(draw.destination.slice(2), [16, 16])),
    "live renderer did not draw native directional Conveyor frames");
    check(allAssetDraws.some((draw) => /conveyor_items/.test(draw.source) &&
      same(draw.sourceSize, [6, 6]) && same(draw.destination.slice(2), [6, 6])),
    "live renderer did not draw native moving item sprites");
    check(allAssetDraws.some((draw) => /machine_ports/.test(draw.source) &&
      same(draw.sourceSize, [8, 8]) && same(draw.destination.slice(2), [8, 8])),
    "live renderer did not draw native machine port markers");
    check(allAssetDraws.some((draw) => /ghost_conveyor_directional/.test(draw.source) &&
      same(draw.sourceSize, [16, 16]) && same(draw.destination.slice(2), [16, 16])),
    "live renderer did not draw native directional Conveyor ghosts");
    check(Object.keys(report.captureChecks).length === screenshotNames.length,
      "not all six required screenshots were captured");
    check(browserMessages.length === 0,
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
    ordinary: report.ordinary,
    reviewCount: reviewScenarioIds.filter((id) => report.reviews[id]).length,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount
    })),
    screenshots: report.screenshots
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-08 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
