/* Exercise Milestone 06 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const debugUrl = `${baseUrl}?debug=1`;
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-06-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);
const screenshotNames = [
  "milestone-06-build-costs.png",
  "milestone-06-generator-power.png",
  "milestone-06-powered-chain.png",
  "milestone-06-insufficient-resources.png",
  "milestone-06-unpowered-building-selected.png"
];

const expectedEconomy = Object.freeze({
  generator: {
    cost: [
      { resourceId: "metal-plates", quantity: 8 },
      { resourceId: "biomass", quantity: 6 },
      { resourceId: "circuits", quantity: 2 }
    ],
    power: { supply: 4, demand: 0 }
  },
  extractor: {
    cost: [
      { resourceId: "metal-plates", quantity: 8 },
      { resourceId: "circuits", quantity: 1 }
    ],
    power: { supply: 0, demand: 2 }
  },
  smelter: {
    cost: [{ resourceId: "metal-plates", quantity: 8 }],
    power: { supply: 0, demand: 2 }
  },
  storage: {
    cost: [{ resourceId: "metal-plates", quantity: 6 }],
    power: { supply: 0, demand: 0 }
  },
  conveyor: {
    cost: [{ resourceId: "metal-plates", quantity: 1 }],
    power: { supply: 0, demand: 0 }
  }
});

async function serverIsHealthy() {
  try {
    const [pageResponse, catalogResponse, economyResponse] = await Promise.all([
      fetch(baseUrl, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/placement-review.json`, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/economy.json`, { signal: AbortSignal.timeout(1500) })
    ]);
    if (!pageResponse.ok || !catalogResponse.ok || !economyResponse.ok) return false;
    const [html, catalog, economy] = await Promise.all([
      pageResponse.text(),
      catalogResponse.json(),
      economyResponse.json()
    ]);
    return html.includes("src/main.js") &&
      Array.isArray(catalog.items) && catalog.items.length === 5 &&
      Array.isArray(economy.resources) && economy.resources.length === 4 &&
      Array.isArray(economy.buildingTypes) && economy.buildingTypes.length === 6;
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

async function moveOutsideCanvas(page) {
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

function resourceQuantities(state) {
  return Object.fromEntries(state.placementWorld.resources.map((entry) => [entry.id, entry.quantity]));
}

function compactPower(power) {
  return {
    totalSupply: power.totalSupply,
    totalDemand: power.totalDemand,
    allocatedDemand: power.allocatedDemand,
    remainingSupply: power.remainingSupply
  };
}

function compactPlacement(placement, power) {
  if (!placement) return null;
  return {
    id: placement.id,
    itemId: placement.itemId,
    anchor: placement.anchor,
    footprint: placement.footprint,
    operationalState: placement.operationalState,
    power: power.assignments.find((entry) => entry.structureId === placement.id) ?? null
  };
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

async function placeItem(page, itemId, shortcut, tile, expectedPlacementId, expectedCount) {
  await selectBuildItem(page, itemId, shortcut);
  await clickWorldTile(page, tile);
  return waitForSnapshot(
    page,
    (state) => state.placementWorld.placements.length === expectedCount &&
      state.placementWorld.placements.at(-1)?.id === expectedPlacementId &&
      state.placementWorld.placements.at(-1)?.itemId === itemId,
    `${itemId} ${expectedPlacementId} placement`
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
    runtime: null,
    interactions: {},
    captureChecks: {},
    screenshots: screenshotNames.map((name) => `screenshots/${name}`),
    browserMessages,
    serverErrors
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

      prototype.drawImage = function patchedDrawImage(image, ...args) {
        const audit = window.__canvasAcceptanceAudit;
        const imageWidth = image.naturalWidth || image.width;
        const imageHeight = image.naturalHeight || image.height;
        const source = image.currentSrc || image.src || (image instanceof HTMLCanvasElement ? "#canvas-buffer" : "#unknown");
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
        if (/biomass_power_generator|iron_extractor|smelter|storage|conveyor_sections|resource_|power/.test(source) &&
            audit.milestoneAssetDraws.length < 80) {
          const entry = { source, destination, sourceSize, scale };
          const duplicate = audit.milestoneAssetDraws.some((existing) =>
            existing.source === entry.source && sameArray(existing.destination, entry.destination) &&
            sameArray(existing.sourceSize, entry.sourceSize)
          );
          if (!duplicate) audit.milestoneAssetDraws.push(entry);
        }
        return originalDrawImage.call(this, image, ...args);
      };
      function sameArray(first, second) {
        return first.length === second.length && first.every((value, index) => value === second[index]);
      }
      prototype.translate = function patchedTranslate(x, y) {
        if ((!Number.isInteger(x) || !Number.isInteger(y)) && window.__canvasAcceptanceAudit.nonIntegerTranslations.length < 20) {
          window.__canvasAcceptanceAudit.nonIntegerTranslations.push([x, y]);
        }
        return originalTranslate.call(this, x, y);
      };
      prototype.rotate = function patchedRotate(angle) {
        const turns = angle / (Math.PI / 2);
        if (Math.abs(turns - Math.round(turns)) > 1e-8 && window.__canvasAcceptanceAudit.nonQuarterRotations.length < 20) {
          window.__canvasAcceptanceAudit.nonQuarterRotations.push(angle);
        }
        return originalRotate.call(this, angle);
      };
    });

    await page.goto(debugUrl, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent ===
      "Resources and power ready. Press B to build.");
    await page.locator("#game").focus();
    await settle(page);

    const check = (condition, message) => { if (!condition) failures.push(message); };
    const initial = await snapshot(page);
    const initialSceneIntegrity = initial.sceneIntegrity;
    const initialEconomyIntegrity = initial.economyIntegrity;
    const initialAuthoredCount = initial.placementWorld.authoredStructureCount;
    report.interactions.initial = {
      resources: resourceQuantities(initial),
      power: compactPower(initial.placementWorld.power),
      placementCount: initial.placementWorld.placements.length,
      transactionCount: initial.placementWorld.transactions.length
    };
    check(same(resourceQuantities(initial), {
      biomass: 8,
      "iron-ore": 0,
      "metal-plates": 48,
      circuits: 3
    }), "initial resource ledger is wrong");
    check(same(compactPower(initial.placementWorld.power), {
      totalSupply: 4,
      totalDemand: 4,
      allocatedDemand: 4,
      remainingSupply: 0
    }), "initial authored power state is wrong");
    check(initial.placementWorld.transactions.length === 0, "initial transaction ledger is not empty");

    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to open");
    const menuChecks = [];
    for (const [index, itemId] of Object.keys(expectedEconomy).entries()) {
      const state = await selectBuildItem(page, itemId, String(index + 1));
      const itemEconomy = state.placementPresentation.itemEconomy.find((entry) => entry.itemId === itemId);
      menuChecks.push({
        itemId,
        selectedItemId: state.placementPresentation.selectedItemId,
        cost: itemEconomy?.cost ?? null,
        power: itemEconomy?.power ?? null,
        affordable: itemEconomy?.affordable ?? null,
        unavailableItemIds: state.placementPresentation.unavailableItemIds
      });
      check(same(itemEconomy?.cost, expectedEconomy[itemId].cost), `${itemId} menu cost is wrong or out of order`);
      check(same(itemEconomy?.power, expectedEconomy[itemId].power), `${itemId} menu power metadata is wrong`);
      check(itemEconomy?.affordable === true, `${itemId} should be affordable initially`);
      check(state.placementPresentation.unavailableItemIds.length === 0,
        `${itemId} menu marked an initially affordable item unavailable`);
    }
    await selectBuildItem(page, "generator", "1");
    await moveOutsideCanvas(page);
    const costsState = await snapshot(page);
    report.captureChecks["milestone-06-build-costs.png"] =
      await captureCanvas(page, "milestone-06-build-costs.png");
    report.interactions.buildMenu = {
      checks: menuChecks,
      capturedItemId: costsState.placementPresentation.selectedItemId,
      capturedInstruction: costsState.placementPresentation.instruction
    };

    let generatorState = await placeItem(page, "generator", "1", { x: 18, y: 11 }, "placement-001", 1);
    generatorState = await waitForSnapshot(page, (state) => state.placement.feedback === null,
      "generator feedback to settle");
    await closeBuildMenu(page);
    await moveOutsideCanvas(page);
    report.captureChecks["milestone-06-generator-power.png"] =
      await captureCanvas(page, "milestone-06-generator-power.png");
    report.interactions.generator = {
      resources: resourceQuantities(generatorState),
      power: compactPower(generatorState.placementWorld.power),
      placement: compactPlacement(generatorState.placementWorld.placements[0], generatorState.placementWorld.power),
      transaction: generatorState.placementWorld.transactions[0]
    };
    check(same(resourceQuantities(generatorState), {
      biomass: 2,
      "iron-ore": 0,
      "metal-plates": 40,
      circuits: 1
    }), "generator cost was not deducted exactly once");
    check(same(compactPower(generatorState.placementWorld.power), {
      totalSupply: 8,
      totalDemand: 4,
      allocatedDemand: 4,
      remainingSupply: 4
    }), "generator did not add four units of capacity");
    check(generatorState.placementWorld.transactions[0]?.id === "transaction-001", "generator transaction ID is wrong");

    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to reopen after generator capture");
    const extractorState = await placeItem(page, "extractor", "2", { x: 15, y: 14 }, "placement-002", 2);
    check(same(resourceQuantities(extractorState), {
      biomass: 2,
      "iron-ore": 0,
      "metal-plates": 32,
      circuits: 0
    }), "extractor cost was not deducted exactly once");
    check(extractorState.placementWorld.power.allocatedDemand === 6 &&
      extractorState.placementWorld.power.totalDemand === 6,
    "extractor power demand was not allocated");

    const smelterState = await placeItem(page, "smelter", "3", { x: 20, y: 11 }, "placement-003", 3);
    check(resourceQuantities(smelterState)["metal-plates"] === 24, "first smelter cost is wrong");
    check(smelterState.placementWorld.power.allocatedDemand === 8 &&
      smelterState.placementWorld.power.totalDemand === 8,
    "first smelter did not fill available capacity");

    const storageState = await placeItem(page, "storage", "4", { x: 27, y: 14 }, "placement-004", 4);
    check(resourceQuantities(storageState)["metal-plates"] === 18, "storage cost is wrong");

    const conveyorTiles = [14, 15, 16, 17, 18, 19].map((x) => ({ x, y: 16 }));
    let chainState = storageState;
    for (let index = 0; index < conveyorTiles.length; index += 1) {
      chainState = await placeItem(
        page,
        "conveyor",
        "5",
        conveyorTiles[index],
        `placement-${String(index + 5).padStart(3, "0")}`,
        index + 5
      );
    }
    check(resourceQuantities(chainState)["metal-plates"] === 12, "six conveyor costs were not deducted exactly once");
    check(chainState.placementWorld.transactions.length === 10 &&
      chainState.placementWorld.nextTransactionSequence === 11,
    "construction transaction sequence is wrong after the powered chain");

    await closeBuildMenu(page);
    await clickWorldTile(page, { x: 20, y: 11 });
    const poweredSelection = await waitForSnapshot(
      page,
      (state) => state.selectedInfo?.building?.id === "placement-003" &&
        state.selectedInfo?.power?.status === "POWERED",
      "powered smelter selection"
    );
    await settle(page);
    report.captureChecks["milestone-06-powered-chain.png"] =
      await captureCanvas(page, "milestone-06-powered-chain.png");
    report.interactions.poweredChain = {
      resources: resourceQuantities(poweredSelection),
      power: compactPower(poweredSelection.placementWorld.power),
      selectedInfo: poweredSelection.selectedInfo,
      placements: poweredSelection.placementWorld.placements.map((placement) =>
        compactPlacement(placement, poweredSelection.placementWorld.power))
    };
    check(poweredSelection.selectedInfo.operationalState === "IDLE",
      "powered building did not remain honestly idle");
    check(resourceQuantities(poweredSelection)["iron-ore"] === 0,
      "iron ore changed even though production is out of scope");

    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to reopen");
    const secondSmelterState = await placeItem(page, "smelter", "3", { x: 14, y: 7 }, "placement-011", 11);
    const secondSmelterPower = secondSmelterState.placementWorld.power.assignments.find(
      (entry) => entry.structureId === "placement-011"
    );
    report.interactions.unpoweredPlacement = {
      resources: resourceQuantities(secondSmelterState),
      power: compactPower(secondSmelterState.placementWorld.power),
      assignment: secondSmelterPower
    };
    check(same(resourceQuantities(secondSmelterState), {
      biomass: 2,
      "iron-ore": 0,
      "metal-plates": 4,
      circuits: 0
    }), "second smelter cost is wrong");
    check(secondSmelterState.placementWorld.power.totalSupply === 8 &&
      secondSmelterState.placementWorld.power.totalDemand === 10 &&
      secondSmelterState.placementWorld.power.allocatedDemand === 8,
    "over-capacity power totals are wrong");
    check(secondSmelterPower?.status === "UNPOWERED" && secondSmelterPower.allocatedDemand === 0,
      "second smelter did not become fully unpowered");

    await selectBuildItem(page, "storage", "4");
    const beforeFailure = await snapshot(page);
    await clickWorldTile(page, { x: 24, y: 7 });
    const failedStorage = await waitForSnapshot(
      page,
      (state) => state.lastPlacementAttempt?.ok === false &&
        state.lastPlacementAttempt?.itemId === "storage" &&
        state.lastPlacementAttempt?.validation?.reason === "insufficient-resources",
      "insufficient-resource storage rejection"
    );
    await page.waitForTimeout(320);
    const stableFailure = await waitForSnapshot(
      page,
      (state) => state.placement.feedback === null &&
        state.placementPresentation.validation?.reason === "insufficient-resources",
      "stable insufficient-resource preview"
    );
    report.captureChecks["milestone-06-insufficient-resources.png"] =
      await captureCanvas(page, "milestone-06-insufficient-resources.png");
    report.interactions.insufficientResources = {
      resourcesBefore: resourceQuantities(beforeFailure),
      resourcesAfter: resourceQuantities(stableFailure),
      placementCountBefore: beforeFailure.placementWorld.placements.length,
      placementCountAfter: stableFailure.placementWorld.placements.length,
      transactionCountBefore: beforeFailure.placementWorld.transactions.length,
      transactionCountAfter: stableFailure.placementWorld.transactions.length,
      lastPlacementAttempt: stableFailure.lastPlacementAttempt,
      unavailableItemIds: stableFailure.placementPresentation.unavailableItemIds,
      instruction: stableFailure.placementPresentation.instruction
    };
    check(same(resourceQuantities(stableFailure), resourceQuantities(beforeFailure)),
      "failed storage attempt mutated resources");
    check(stableFailure.placementWorld.placements.length === beforeFailure.placementWorld.placements.length,
      "failed storage attempt created a placement");
    check(stableFailure.placementWorld.transactions.length === beforeFailure.placementWorld.transactions.length &&
      stableFailure.placementWorld.nextTransactionSequence === beforeFailure.placementWorld.nextTransactionSequence,
    "failed storage attempt mutated the transaction ledger");
    check(stableFailure.lastPlacementAttempt.validation.missingResources?.[0]?.resourceId === "metal-plates" &&
      stableFailure.lastPlacementAttempt.validation.missingResources?.[0]?.missing === 2,
    "storage shortage did not report a two-plate deficit");
    check(same(stableFailure.placementPresentation.unavailableItemIds,
      ["generator", "extractor", "smelter", "storage"]),
    "build menu affordability states are wrong after construction");

    await closeBuildMenu(page);
    await clickWorldTile(page, { x: 14, y: 7 });
    const unpoweredSelection = await waitForSnapshot(
      page,
      (state) => state.selectedInfo?.building?.id === "placement-011" &&
        state.selectedInfo?.power?.status === "UNPOWERED",
      "unpowered smelter selection"
    );
    await settle(page);
    report.captureChecks["milestone-06-unpowered-building-selected.png"] =
      await captureCanvas(page, "milestone-06-unpowered-building-selected.png");
    report.interactions.unpoweredSelection = {
      selectedInfo: unpoweredSelection.selectedInfo,
      power: compactPower(unpoweredSelection.placementWorld.power)
    };
    check(unpoweredSelection.selectedInfo.operationalState === "IDLE",
      "unpowered building did not remain honestly idle");

    await page.keyboard.press("Shift+R");
    const resetState = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 0 &&
        state.placementWorld.nextPlacementSequence === 1 &&
        state.placementWorld.transactions.length === 0 &&
        state.placementWorld.nextTransactionSequence === 1 &&
        state.selectedTile === null,
      "complete development reset"
    );
    report.interactions.developmentReset = {
      resources: resourceQuantities(resetState),
      power: compactPower(resetState.placementWorld.power),
      placements: resetState.placementWorld.placements.length,
      transactions: resetState.placementWorld.transactions.length,
      nextPlacementSequence: resetState.placementWorld.nextPlacementSequence,
      nextTransactionSequence: resetState.placementWorld.nextTransactionSequence,
      depositsClear: resetState.placementWorld.deposits.every((deposit) => deposit.usedBy === null),
      authoredStructureCount: resetState.placementWorld.authoredStructureCount
    };
    check(same(resourceQuantities(resetState), resourceQuantities(initial)),
      "development reset did not restore starting resources");
    check(same(compactPower(resetState.placementWorld.power), compactPower(initial.placementWorld.power)),
      "development reset did not restore authored power state");
    check(resetState.placementWorld.deposits.every((deposit) => deposit.usedBy === null),
      "development reset left a deposit occupied");
    check(resetState.placementWorld.authoredStructureCount === initialAuthoredCount,
      "development reset removed authored structures");
    check(resetState.sceneIntegrity === initialSceneIntegrity, "interactive construction changed authored scene data");
    check(resetState.economyIntegrity === initialEconomyIntegrity, "interactive construction changed authored economy data");

    const runtime = await page.evaluate(() => {
      const canvas = document.querySelector("#game");
      const rectangle = canvas.getBoundingClientRect();
      return {
        status: document.querySelector("#status")?.textContent,
        internalResolution: [canvas.width, canvas.height],
        displayResolution: [rectangle.width, rectangle.height],
        cssScale: [rectangle.width / canvas.width, rectangle.height / canvas.height],
        cssImageRendering: getComputedStyle(canvas).imageRendering,
        cssCursor: getComputedStyle(canvas).cursor,
        canvasAudit: window.__canvasAcceptanceAudit
      };
    });
    report.runtime = runtime;

    check(runtime.internalResolution[0] === 480 && runtime.internalResolution[1] === 270,
      "internal resolution changed");
    check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
      "CSS display scale is not an integer");
    check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
      "nearest-neighbor CSS rendering is inactive");
    check(runtime.cssCursor === "none", "operating-system cursor is visible over the game");
    check(runtime.canvasAudit.smoothingViolations === 0, "a Canvas draw used image smoothing");
    check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0,
      "a Canvas draw used fractional destination pixels");
    check(runtime.canvasAudit.nonNativeScaleCalls.length === 0,
      "a Canvas sprite was resized instead of drawn at native size");
    check(runtime.canvasAudit.nonIntegerTranslations.length === 0,
      "a Canvas translation used fractional pixels");
    check(runtime.canvasAudit.nonQuarterRotations.length === 0,
      "a Canvas sprite used an unapproved rotation");
    check(runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /biomass_power_generator/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed generator");
    check(runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /iron_extractor/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed extractor");
    check(runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /smelter/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed smelter");
    check(runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /storage/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed storage");
    check(runtime.canvasAudit.milestoneAssetDraws.some((draw) =>
      /conveyor_sections/.test(draw.source) && draw.destination[2] === 16 && draw.destination[3] === 16
    ), "live renderer did not draw a native-size conveyor");
    check(browserMessages.length === 0, "browser console, page, or request errors occurred");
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
    drawCallCount: report.runtime?.canvasAudit?.drawCallCount ?? 0,
    screenshots: report.screenshots
  }, null, 2)}\n`);
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error(`Milestone-06 live audit failed. See ${auditPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
