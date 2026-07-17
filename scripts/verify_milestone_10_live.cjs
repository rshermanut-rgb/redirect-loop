/* Exercise Milestone 10 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-10-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);

const authoredReviewIds = Object.freeze([
  "offer-locked",
  "offer-available",
  "contract-accepted",
  "station-loading",
  "station-ready",
  "packet-in-transit",
  "trade-completed",
  "insufficient-cargo",
  "paused-in-transit",
  "reset-offer-locked"
]);

const screenshotCases = Object.freeze({
  "offer-available": "milestone-10-offer-available.png",
  "contract-accepted": "milestone-10-contract-accepted.png",
  "station-loading": "milestone-10-station-loading.png",
  "station-ready": "milestone-10-station-ready.png",
  "packet-in-transit": "milestone-10-packet-in-transit.png",
  "trade-completed": "milestone-10-trade-completed.png",
  "reset-offer-locked": "milestone-10-reset-offer-locked.png"
});

const captureScenarioIds = Object.freeze(Object.keys(screenshotCases));
const screenshotNames = Object.freeze(Object.values(screenshotCases));
const startingResources = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

const expectedCases = Object.freeze({
  "offer-available": {
    status: "OFFER_AVAILABLE",
    cargo: 0,
    storage: 0,
    packet: 0,
    stations: 0,
    circuits: 3,
    walletPlates: 48,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    eventTypes: ["TRADE_OFFER_AVAILABLE"]
  },
  "contract-accepted": {
    status: "ACCEPTED/LOADING",
    cargo: 0,
    storage: 4,
    packet: 0,
    stations: 1,
    circuits: 3,
    walletPlates: 35,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    eventTypes: ["TRADE_OFFER_AVAILABLE", "TRADE_CONTRACT_ACCEPTED"]
  },
  "station-loading": {
    status: "ACCEPTED/LOADING",
    cargo: 2,
    storage: 1,
    packet: 0,
    stations: 1,
    circuits: 3,
    walletPlates: 35,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    physicalPlates: 1,
    physicalProgress: 5,
    eventTypes: ["TRADE_OFFER_AVAILABLE", "TRADE_CONTRACT_ACCEPTED"]
  },
  "station-ready": {
    status: "ACCEPTED/LOADING",
    cargo: 4,
    storage: 0,
    packet: 0,
    stations: 1,
    circuits: 3,
    walletPlates: 35,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    eventTypes: ["TRADE_OFFER_AVAILABLE", "TRADE_CONTRACT_ACCEPTED"]
  },
  "packet-in-transit": {
    status: "IN_TRANSIT",
    cargo: 0,
    storage: 0,
    packet: 15,
    stations: 1,
    circuits: 3,
    walletPlates: 35,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    externalRemovedPlates: 4,
    eventTypes: [
      "TRADE_OFFER_AVAILABLE",
      "TRADE_CONTRACT_ACCEPTED",
      "TRADE_CARGO_DISPATCHED"
    ]
  },
  "trade-completed": {
    status: "COMPLETED",
    cargo: 0,
    storage: 0,
    packet: 30,
    stations: 1,
    circuits: 5,
    walletPlates: 35,
    standing: 1,
    completionCount: 1,
    rewardTransactions: 1,
    externalRemovedPlates: 4,
    eventTypes: [
      "TRADE_OFFER_AVAILABLE",
      "TRADE_CONTRACT_ACCEPTED",
      "TRADE_CARGO_DISPATCHED",
      "TRADE_CONTRACT_COMPLETED"
    ]
  },
  "reset-offer-locked": {
    status: "LOCKED",
    cargo: 0,
    storage: 0,
    packet: 0,
    stations: 0,
    circuits: 3,
    walletPlates: 48,
    standing: 0,
    completionCount: 0,
    rewardTransactions: 0,
    eventTypes: [],
    reset: true
  }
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

function tradeState(state) {
  return state.trade ?? placementWorld(state).trade ?? null;
}

function tradeReviewState(state) {
  const trade = tradeState(state);
  return state.tradeReview ?? trade?.review ?? { active: false, scenarioId: null };
}

function clockState(state) {
  return state.production?.clock ?? placementWorld(state).clock ?? {};
}

function allStructures(state) {
  const world = placementWorld(state);
  return [...(world.authoredStructures ?? []), ...(world.placements ?? [])];
}

function playerStructures(state) {
  return allStructures(state).filter((entry) => ownerId(entry.ownerId ?? entry.owner) === "PLAYER");
}

function inventoryQuantity(structure, inventoryId, resourceId) {
  const entries = structure?.machineState?.inventories?.[inventoryId]?.entries ?? [];
  return entries.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

function tradeStations(state) {
  return playerStructures(state)
    .filter((entry) => entry.buildingType === "trade-station")
    .sort((first, second) => String(first.id).localeCompare(String(second.id)));
}

function stationCargo(state) {
  const summary = tradeState(state)?.summary;
  if (Number.isInteger(summary?.cargoQuantity)) return summary.cargoQuantity;
  return tradeStations(state).reduce((total, station) =>
    total + inventoryQuantity(station, "cargo", "metal-plates"), 0);
}

function storagePlates(state) {
  return playerStructures(state)
    .filter((entry) => entry.buildingType === "storage")
    .reduce((total, storage) => total + inventoryQuantity(storage, "contents", "metal-plates"), 0);
}

function physicalPlayerPlates(state) {
  return playerStructures(state)
    .filter((entry) => entry.buildingType === "conveyor")
    .map((entry) => entry.machineState?.item)
    .filter((item) => item?.resourceId === "metal-plates")
    .map((item) => ({
      id: item.id,
      ownerId: ownerId(item.ownerId),
      resourceId: item.resourceId,
      movementProgressTicks: item.movementProgressTicks
    }));
}

function resources(state) {
  return Object.fromEntries((placementWorld(state).resources ?? []).map((entry) => [entry.id, entry.quantity]));
}

function foundryEvents(state) {
  const log = state.foundry?.eventLog ?? placementWorld(state).foundry?.eventLog ?? [];
  return Array.isArray(log) ? log : log.entries ?? [];
}

function logisticsAudit(state) {
  return placementWorld(state).logisticsAudit ?? state.logistics?.audit ?? null;
}

function logisticsConservation(state) {
  return placementWorld(state).logisticsConservation ?? state.logistics?.conservation ?? null;
}

function summarizeTradeSnapshot(state) {
  const world = placementWorld(state);
  const trade = tradeState(state);
  const summary = trade?.summary ?? {};
  const playerResources = resources(state);
  const transactions = world.transactions ?? [];
  const plateItems = physicalPlayerPlates(state);
  const audit = logisticsAudit(state);
  const conservation = logisticsConservation(state);
  return {
    review: tradeReviewState(state),
    tick: clockState(state).tick,
    paused: clockState(state).paused,
    contractId: trade?.contract?.id ?? summary.contractId ?? null,
    status: trade?.status ?? summary.status ?? null,
    summaryStatus: summary.status ?? trade?.status ?? null,
    cargoQuantity: stationCargo(state),
    cargoRequired: summary.cargoRequired ?? trade?.contract?.requiredCargo?.quantity ?? null,
    storagePlates: storagePlates(state),
    stationIds: tradeStations(state).map((entry) => entry.id),
    physicalPlates: plateItems,
    resources: playerResources,
    standing: summary.standing ?? trade?.standingByFaction?.FOUNDRY ?? null,
    rewardQuantity: summary.rewardQuantity ?? trade?.contract?.reward?.quantity ?? null,
    packetProgressTicks: summary.packetProgressTicks ?? 0,
    packetDurationTicks: summary.packetDurationTicks ?? trade?.contract?.packetDurationTicks ?? null,
    completionCount: trade?.completionCount ?? 0,
    pendingRemovalIntent: trade?.pendingRemovalIntent ?? null,
    completedDispatch: trade?.completedDispatch ?? null,
    rewardTransactionId: trade?.rewardTransactionId ?? null,
    transactions,
    rewardTransactions: transactions.filter((entry) => entry.type === "trade-reward"),
    eventTypes: (trade?.eventLog ?? []).map((entry) => entry.type),
    foundryEventTypes: foundryEvents(state).map((entry) => entry.type),
    placementTypes: (world.placements ?? []).map((entry) => entry.buildingType),
    nextPlacementSequence: world.nextPlacementSequence,
    nextTransactionSequence: world.nextTransactionSequence,
    nextTradeEventSequence: trade?.nextEventSequence ?? null,
    nextDispatchSequence: trade?.nextDispatchSequence ?? null,
    externalRemovedPlates: audit?.externalRemoved?.["metal-plates"] ?? 0,
    logisticsConserved: conservation?.conserved ?? null
  };
}

async function serverIsHealthy() {
  try {
    const paths = ["", "data/trade.json", "data/trade-review.json"];
    const responses = await Promise.all(paths.map((entry) =>
      fetch(baseUrl + entry, { signal: AbortSignal.timeout(1500) })
    ));
    if (responses.some((response) => !response.ok)) return false;
    const html = await responses[0].text();
    const trade = await responses[1].json();
    const review = await responses[2].json();
    return html.includes("src/main.js") &&
      trade.contracts?.[0]?.id === "foundry-plates-01" &&
      same(review.scenarios?.map((entry) => entry.id), authoredReviewIds);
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
  throw new Error("Timed out waiting for " + label + ". Latest snapshot: " + JSON.stringify(latest));
}

async function settle(page, milliseconds = 50) {
  await page.evaluate(() => new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(resolve))
  ));
  if (milliseconds) await page.waitForTimeout(milliseconds);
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
    if (quality.width === 480 && quality.height === 270 &&
        quality.pureBlackRatio < 0.001 &&
        quality.maxBlackRowRatio < 0.25 &&
        quality.maxBlackColumnRatio < 0.25 &&
        quality.worldProjectBackgroundRatio < 0.05 &&
        quality.readableWorldRatio > 0.25 &&
        quality.maxWorldBackgroundRowRatio < 0.5 &&
        quality.maxWorldBackgroundColumnRatio < 0.5) return quality;
  }
  throw new Error("Canvas screenshot remained incomplete: " + name + " " + JSON.stringify(quality));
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

function attachPageDiagnostics(page, browserMessages) {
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
}

async function installCanvasAudit(page) {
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
      if (/trade_station|trade_packet|compact_|foundry|conveyor_directional|conveyor_items/.test(source) &&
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
}

async function loadFrozenTradeReview(page, scenarioId) {
  await page.goto(baseUrl + "?debug=1&review=trade&case=" + encodeURIComponent(scenarioId),
    { waitUntil: "load" });
  await page.waitForFunction((id) => document.querySelector("#status")?.textContent ===
    "Trade review ready: " + id + ".", scenarioId);
  await page.locator("#game").focus();
  const initial = await snapshot(page);
  if (!clockState(initial).paused) {
    await page.keyboard.press("Space");
    await waitForSnapshot(page, (state) => clockState(state).paused,
      scenarioId + " review capture pause");
  }
  await settle(page, 20);
  return waitForSnapshot(page, (state) => {
    const review = tradeReviewState(state);
    return review.active && review.scenarioId === scenarioId;
  }, scenarioId + " Trade review");
}

function validateTradeCase(scenarioId, summary, expected, check) {
  const prefix = scenarioId + ": ";
  check(summary.review.active === true, prefix + "review was not active");
  check(summary.review.scenarioId === scenarioId, prefix + "wrong review scenario");
  check(summary.contractId === "foundry-plates-01", prefix + "wrong contract ID");
  check(summary.status === expected.status && summary.summaryStatus === expected.status,
    prefix + "wrong authoritative trade status");
  check(summary.cargoRequired === 4, prefix + "cargo requirement changed");
  check(summary.rewardQuantity === 2, prefix + "reward quantity changed");
  check(summary.packetDurationTicks === 30, prefix + "packet duration changed");
  check(summary.cargoQuantity === expected.cargo, prefix + "wrong station cargo");
  if (scenarioId !== "contract-accepted" && scenarioId !== "station-loading") {
    check(summary.storagePlates === expected.storage, prefix + "wrong Storage Plate quantity");
  }
  check(summary.stationIds.length === expected.stations, prefix + "wrong Trade Station count");
  if (scenarioId === "packet-in-transit") {
    check(summary.tick === 256 || summary.tick === 257,
      prefix + "live capture exceeded the one-tick pause window");
    check(summary.packetProgressTicks === summary.tick - 241,
      prefix + "packet progress does not match deterministic dispatch time");
  } else {
    check(summary.packetProgressTicks === expected.packet, prefix + "wrong packet progress");
  }
  check(summary.resources.circuits === expected.circuits, prefix + "wrong Circuit reward total");
  check(summary.resources["metal-plates"] === expected.walletPlates,
    prefix + "construction wallet Plate total changed");
  check(summary.standing === expected.standing, prefix + "wrong Foundry standing");
  check(summary.completionCount === expected.completionCount, prefix + "wrong completion count");
  check(summary.rewardTransactions.length === expected.rewardTransactions,
    prefix + "wrong reward transaction count");
  check(same(summary.eventTypes, expected.eventTypes), prefix + "wrong trade event sequence");
  check(summary.logisticsConserved === true, prefix + "player logistics conservation failed");
  check(summary.physicalPlates.every((item) => item.ownerId === "PLAYER"),
    prefix + "a physical Plate lost player ownership");

  if (scenarioId === "contract-accepted") {
    check(summary.tick === 240 || summary.tick === 241,
      prefix + "live capture exceeded the one-tick pause window");
    check(summary.cargoQuantity + summary.storagePlates + summary.physicalPlates.length === 4,
      prefix + "accepted fixture did not conserve its four physical Plates");
    if (summary.tick === 240) {
      check(summary.storagePlates === 4 && summary.physicalPlates.length === 0,
        prefix + "wrong authored accepted seed");
    } else {
      check(summary.storagePlates === 3 && summary.physicalPlates.length === 1,
        prefix + "wrong one-tick accepted loading state");
      check(summary.physicalPlates[0]?.movementProgressTicks === 0,
        prefix + "wrong one-tick accepted Plate progress");
    }
  } else if (scenarioId === "station-loading") {
    check(summary.tick === 240 || summary.tick === 241,
      prefix + "live capture exceeded the one-tick pause window");
    check(summary.cargoQuantity + summary.storagePlates + summary.physicalPlates.length === 4,
      prefix + "loading fixture did not conserve its four physical Plates");
    if (summary.tick === 240) {
      check(summary.storagePlates === 1 && summary.physicalPlates.length === 1,
        prefix + "wrong authored loading seed");
      check(summary.physicalPlates[0]?.movementProgressTicks === 5,
        prefix + "wrong authored loading progress");
    } else {
      check(summary.storagePlates === 0 && summary.physicalPlates.length === 2,
        prefix + "wrong one-tick live loading state");
      check(same(summary.physicalPlates.map((item) => item.movementProgressTicks).sort((a, b) => a - b), [0, 6]),
        prefix + "wrong one-tick physical Plate progress");
    }
  } else if (expected.physicalPlates !== undefined) {
    check(summary.physicalPlates.length === expected.physicalPlates,
      prefix + "wrong physical Plate count");
    check(summary.physicalPlates[0]?.movementProgressTicks === expected.physicalProgress,
      prefix + "wrong physical Plate progress");
  } else {
    check(summary.physicalPlates.length === 0, prefix + "unexpected physical Plate remained");
  }

  if (expected.externalRemovedPlates !== undefined) {
    check(summary.externalRemovedPlates === expected.externalRemovedPlates,
      prefix + "external Plate removal was not audited");
    check(summary.completedDispatch?.quantity === 4,
      prefix + "completed dispatch did not record exactly four Plates");
  } else {
    check(summary.externalRemovedPlates === 0, prefix + "cargo was removed before dispatch");
    check(summary.completedDispatch === null, prefix + "dispatch appeared before transit");
  }
  check(summary.pendingRemovalIntent === null, prefix + "removal intent remained unresolved");

  if (scenarioId === "trade-completed") {
    check(typeof summary.rewardTransactionId === "string", prefix + "reward transaction ID is missing");
    check(summary.rewardTransactions[0]?.id === summary.rewardTransactionId,
      prefix + "reward transaction ID does not match the ledger");
  } else {
    check(summary.rewardTransactionId === null, prefix + "reward was granted too early");
  }

  if (expected.reset) {
    check(summary.tick === 0, prefix + "reset did not restore tick zero");
    check(summary.placementTypes.length === 0, prefix + "reset retained session structures");
    check(same(summary.resources, startingResources), prefix + "reset did not restore resources");
    check(summary.transactions.length === 0, prefix + "reset retained ledger transactions");
    check(summary.foundryEventTypes.length === 0, prefix + "reset retained Foundry events");
    check(summary.nextPlacementSequence === 1 && summary.nextTransactionSequence === 1,
      prefix + "reset did not restore placement/transaction IDs");
    check(summary.nextTradeEventSequence === 1 && summary.nextDispatchSequence === 1,
      prefix + "reset did not restore trade IDs");
  } else {
    check(summary.foundryEventTypes.includes("FOUNDRY_TRADE_READY"),
      prefix + "authoritative Foundry unlock signal is missing");
  }
}

function validateRuntime(runtime, check) {
  const prefix = runtime.label + ": ";
  const audit = runtime.canvasAudit;
  check(same(runtime.internalResolution, [480, 270]), prefix + "internal resolution changed");
  check(same(runtime.displayResolution, [960, 540]), prefix + "display resolution changed");
  check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
    prefix + "non-integer CSS scale");
  check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
    prefix + "nearest-neighbor CSS rendering inactive");
  check(runtime.cssCursor === "none", prefix + "operating-system cursor visible");
  check(audit.drawCallCount > 0, prefix + "no Canvas draw calls were observed");
  check(audit.smoothingViolations === 0, prefix + "Canvas smoothing violation");
  check(audit.nonIntegerDrawCalls.length === 0, prefix + "fractional Canvas draw");
  check(audit.nonNativeScaleCalls.length === 0, prefix + "non-native Canvas sprite scale");
  check(audit.nonIntegerTranslations.length === 0, prefix + "fractional Canvas translation");
  check(audit.nonQuarterRotations.length === 0, prefix + "non-quarter Canvas rotation");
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

    for (const scenarioId of captureScenarioIds) {
      const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
      attachPageDiagnostics(page, browserMessages);
      await installCanvasAudit(page);
      try {
        const state = await loadFrozenTradeReview(page, scenarioId);
        const summary = summarizeTradeSnapshot(state);
        report.reviews[scenarioId] = summary;
        validateTradeCase(scenarioId, summary, expectedCases[scenarioId], check);
        await moveOutsideWorld(page);
        report.captureChecks[screenshotCases[scenarioId]] = await captureCanvas(
          page,
          screenshotCases[scenarioId]
        );
        const runtime = await runtimeAudit(page, "review-" + scenarioId);
        report.runtimePhases.push(runtime);
        validateRuntime(runtime, check);

        if (expectedCases[scenarioId].stations > 0) {
          check(runtime.canvasAudit.milestoneAssetDraws.some((draw) => /trade_station/.test(draw.source)),
            scenarioId + ": Trade Station art was not drawn by the live renderer");
        }
        if (scenarioId === "packet-in-transit") {
          check(runtime.canvasAudit.milestoneAssetDraws.some((draw) => /trade_packet/.test(draw.source)),
            scenarioId + ": trade packet art was not drawn by the live renderer");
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
      "not all seven required screenshots were captured");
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
    reviewCount: captureScenarioIds.filter((id) => report.reviews[id] && !report.reviews[id].error).length,
    runtimePhases: report.runtimePhases.map((entry) => ({
      label: entry.label,
      drawCallCount: entry.canvasAudit.drawCallCount
    })),
    screenshots: report.screenshots
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length) throw new Error("Milestone-10 live audit failed. See " + auditPath);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
