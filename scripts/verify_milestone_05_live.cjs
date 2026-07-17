/* Exercise Milestone 05 through the real index.html Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const debugUrl = `${baseUrl}?debug=1`;
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const auditPath = path.join(root, "work", "milestone-05-live-audit.json");
const screenshotPath = (name) => path.join(root, "screenshots", name);
const screenshotNames = [
  "milestone-05-generator-placed.png",
  "milestone-05-invalid-placement.png",
  "milestone-05-extractor-placed.png",
  "milestone-05-conveyors-placed.png",
  "milestone-05-new-building-selected.png"
];

async function serverIsHealthy() {
  try {
    const [pageResponse, catalogResponse] = await Promise.all([
      fetch(baseUrl, { signal: AbortSignal.timeout(1500) }),
      fetch(`${baseUrl}data/placement-review.json`, { signal: AbortSignal.timeout(1500) })
    ]);
    if (!pageResponse.ok || !catalogResponse.ok) return false;
    const [html, catalog] = await Promise.all([pageResponse.text(), catalogResponse.json()]);
    return html.includes("src/main.js") && html.includes("Interactive Building Placement") &&
      Array.isArray(catalog.items) && catalog.items.length === 5;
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
  const internalX = 16 + tile.x * tileSize - state.camera.x + tileSize / 2;
  const internalY = 16 + tile.y * tileSize - state.camera.y + tileSize / 2;
  return internalPoint(page, internalX, internalY);
}

async function clickWorldTile(page, tile) {
  const point = await worldTilePoint(page, tile);
  await page.mouse.click(point.x, point.y, { button: "left" });
}

async function moveOutsideCanvas(page) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("The live #game Canvas has no bounding box.");
  // Park on the final display pixel, outside the world aperture and build
  // menu. The authored pointer is consequently clipped by the Canvas edge.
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
      if (png.data[offset] <= 1 && png.data[offset + 1] <= 1 && png.data[offset + 2] <= 1 && png.data[offset + 3] > 0) {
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
    // Edge can expose an incomplete compositor readback for Canvas-only pages.
    // Warm the full live page, wait for its compositor, then capture #game.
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

function compactPlacement(placement) {
  return placement ? {
    id: placement.id,
    itemId: placement.itemId,
    buildingType: placement.buildingType,
    anchor: placement.anchor,
    footprint: placement.footprint,
    occupiedTiles: placement.occupiedTiles,
    requiredDeposit: placement.requiredDeposit,
    state: placement.state
  } : null;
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
        placementAssetDraws: []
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
        if (/biomass_power_generator|iron_extractor|conveyor_sections/.test(source) && audit.placementAssetDraws.length < 40) {
          const entry = { source, destination, sourceSize, scale };
          const duplicate = audit.placementAssetDraws.some((existing) =>
            existing.source === entry.source && JSON.stringify(existing.destination) === JSON.stringify(entry.destination) &&
            JSON.stringify(existing.sourceSize) === JSON.stringify(entry.sourceSize)
          );
          if (!duplicate) audit.placementAssetDraws.push(entry);
        }
        return originalDrawImage.call(this, image, ...args);
      };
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
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Building placement ready. Press B to build.");
    await page.locator("#game").focus();
    await settle(page);

    const initial = await snapshot(page);
    const initialSceneIntegrity = initial.sceneIntegrity;
    const initialCamera = { ...initial.camera };
    const initialAuthoredCount = initial.placementWorld.authoredStructureCount;
    report.interactions.initial = {
      camera: initialCamera,
      placement: initial.placement,
      authoredStructureCount: initialAuthoredCount,
      placementCount: initial.placementWorld.placements.length
    };

    await page.keyboard.press("KeyB");
    await waitForSnapshot(page, (state) => state.placement.menuOpen, "build menu to open");
    await page.keyboard.press("Digit1");
    await waitForSnapshot(page, (state) => state.placement.selectedItemId === "generator", "generator selection");
    await clickWorldTile(page, { x: 18, y: 11 });
    let generatorState = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 1,
      "generator placement"
    );
    const generator = generatorState.placementWorld.placements[0];
    await moveOutsideCanvas(page);
    generatorState = await waitForSnapshot(page, (state) => state.placement.feedback === null, "generator feedback to settle");
    report.captureChecks["milestone-05-generator-placed.png"] =
      await captureCanvas(page, "milestone-05-generator-placed.png");
    report.interactions.generatorPlacement = {
      placement: compactPlacement(generator),
      selectedItemId: generatorState.placement.selectedItemId,
      camera: generatorState.camera
    };

    await clickWorldTile(page, { x: 7, y: 7 });
    const invalidAttempt = await waitForSnapshot(
      page,
      (state) => state.placement.feedback?.kind === "invalid",
      "invalid water feedback"
    );
    const invalidReason = invalidAttempt.placement.feedback.reason;
    const invalidCount = invalidAttempt.placementWorld.placements.length;
    const invalidStable = await waitForSnapshot(
      page,
      (state) => state.placement.feedback === null && state.placementPresentation.validation?.reason === "water",
      "stable invalid water preview"
    );
    report.captureChecks["milestone-05-invalid-placement.png"] =
      await captureCanvas(page, "milestone-05-invalid-placement.png");
    report.interactions.invalidWater = {
      reason: invalidReason,
      status: invalidStable.placementPresentation.instruction,
      placementCount: invalidCount,
      previewTile: invalidStable.placementPresentation.preview?.tile
    };

    await page.keyboard.press("Digit2");
    await waitForSnapshot(page, (state) => state.placement.selectedItemId === "extractor", "extractor selection");
    await clickWorldTile(page, { x: 15, y: 14 });
    let extractorState = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 2,
      "extractor placement"
    );
    const extractor = extractorState.placementWorld.placements[1];
    const extractorDepositId = extractor.requiredDeposit?.id ?? null;
    const usedDeposit = extractorState.placementWorld.deposits.find((deposit) => deposit.id === extractorDepositId);

    await clickWorldTile(page, { x: 15, y: 14 });
    const reuseAttempt = await waitForSnapshot(
      page,
      (state) => state.placement.feedback?.kind === "invalid" && state.placementWorld.placements.length === 2,
      "deposit reuse rejection"
    );
    const reuseReason = reuseAttempt.placement.feedback.reason;
    const reuseDeposit = reuseAttempt.placementWorld.deposits.find((deposit) => deposit.id === extractorDepositId);
    await moveOutsideCanvas(page);
    extractorState = await waitForSnapshot(page, (state) => state.placement.feedback === null, "extractor feedback to settle");
    report.captureChecks["milestone-05-extractor-placed.png"] =
      await captureCanvas(page, "milestone-05-extractor-placed.png");
    report.interactions.extractorPlacement = {
      placement: compactPlacement(extractor),
      deposit: usedDeposit,
      camera: extractorState.camera
    };
    report.interactions.depositReuse = {
      rejected: reuseAttempt.placementWorld.placements.length === 2,
      reason: reuseReason,
      depositStillUsedBy: reuseDeposit?.usedBy ?? null
    };

    await page.keyboard.press("Digit5");
    await waitForSnapshot(page, (state) => state.placement.selectedItemId === "conveyor", "conveyor selection");
    const conveyorTiles = [
      { x: 19, y: 13 },
      { x: 20, y: 13 },
      { x: 20, y: 12 },
      { x: 21, y: 12 }
    ];
    for (let index = 0; index < conveyorTiles.length; index += 1) {
      await clickWorldTile(page, conveyorTiles[index]);
      await waitForSnapshot(
        page,
        (state) => state.placementWorld.placements.length === 3 + index,
        `conveyor ${index + 1} placement`
      );
    }
    await moveOutsideCanvas(page);
    let conveyorState = await waitForSnapshot(page, (state) => state.placement.feedback === null, "conveyor feedback to settle");
    report.captureChecks["milestone-05-conveyors-placed.png"] =
      await captureCanvas(page, "milestone-05-conveyors-placed.png");
    const conveyors = conveyorState.placementWorld.placements.filter((placement) => placement.itemId === "conveyor");
    report.interactions.conveyors = {
      placements: conveyors.map(compactPlacement),
      selectedItemId: conveyorState.placement.selectedItemId,
      camera: conveyorState.camera
    };

    const cameraBefore = { ...conveyorState.camera };
    await page.keyboard.press("ArrowRight");
    conveyorState = await waitForSnapshot(
      page,
      (state) => state.camera.x > cameraBefore.x,
      "camera movement during placement"
    );
    report.interactions.cameraDuringPlacement = {
      before: cameraBefore,
      after: conveyorState.camera,
      selectedItemId: conveyorState.placement.selectedItemId
    };

    await page.keyboard.press("Escape");
    const cancelled = await waitForSnapshot(
      page,
      (state) => state.placement.selectedItemId === null && state.placement.menuOpen,
      "active conveyor cancellation"
    );
    await page.keyboard.press("Escape");
    const menuClosed = await waitForSnapshot(page, (state) => !state.placement.menuOpen, "build menu to close");
    report.interactions.cancel = {
      feedbackKind: cancelled.placement.feedback?.kind ?? null,
      menuOpenAfterFirstEscape: cancelled.placement.menuOpen,
      menuOpenAfterSecondEscape: menuClosed.placement.menuOpen,
      placementCount: menuClosed.placementWorld.placements.length
    };

    const generatorFootprint = [
      { x: 18, y: 11 },
      { x: 19, y: 11 },
      { x: 18, y: 12 },
      { x: 19, y: 12 }
    ];
    const selectionChecks = [];
    for (const tile of generatorFootprint) {
      await clickWorldTile(page, tile);
      const selected = await waitForSnapshot(
        page,
        (state) => state.selectedTile?.x === tile.x && state.selectedTile?.y === tile.y,
        `selection at generator footprint ${tile.x},${tile.y}`
      );
      selectionChecks.push({ tile, buildingId: selected.selectedInfo?.building?.id ?? null });
    }
    await settle(page);
    const selectedBuildingState = await snapshot(page);
    report.captureChecks["milestone-05-new-building-selected.png"] =
      await captureCanvas(page, "milestone-05-new-building-selected.png");
    report.interactions.selectionAcrossFootprint = {
      checks: selectionChecks,
      finalSelectedTile: selectedBuildingState.selectedTile,
      finalBuildingId: selectedBuildingState.selectedInfo?.building?.id ?? null,
      camera: selectedBuildingState.camera
    };

    await page.keyboard.press("Shift+R");
    const resetState = await waitForSnapshot(
      page,
      (state) => state.placementWorld.placements.length === 0 &&
        state.placementWorld.nextPlacementSequence === 1 && state.selectedTile === null,
      "development placement reset"
    );
    report.interactions.developmentReset = {
      placements: resetState.placementWorld.placements.length,
      nextPlacementSequence: resetState.placementWorld.nextPlacementSequence,
      depositsClear: resetState.placementWorld.deposits.every((deposit) => deposit.usedBy === null),
      authoredStructureCount: resetState.placementWorld.authoredStructureCount,
      placementState: resetState.placement,
      selectedTile: resetState.selectedTile
    };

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

    const check = (condition, message) => { if (!condition) failures.push(message); };
    check(initial.placement.menuOpen === false && initial.placement.selectedItemId === null, "ordinary app did not start outside placement mode");
    check(generator?.id === "placement-001" && generator?.itemId === "generator", "generator placement was not deterministic");
    check(generatorState.placement.selectedItemId === "generator", "successful placement did not keep the generator active");
    check(invalidReason === "water" && invalidCount === 1, "invalid water attempt changed the world or reported the wrong reason");
    check(extractor?.id === "placement-002" && extractor?.itemId === "extractor", "extractor placement was not deterministic");
    check(Boolean(extractorDepositId) && usedDeposit?.usedBy === extractor?.id, "extractor did not claim its deposit");
    check(reuseAttempt.placementWorld.placements.length === 2 && reuseDeposit?.usedBy === extractor?.id, "deposit reuse was not rejected atomically");
    check(conveyors.length === conveyorTiles.length, "repeated conveyor placement count is wrong");
    check(conveyors.every((placement, index) => placement.id === `placement-00${index + 3}`), "conveyor IDs are not deterministic");
    check(conveyors.every((placement, index) =>
      placement.anchor.x === conveyorTiles[index].x && placement.anchor.y === conveyorTiles[index].y
    ), "a conveyor was placed at the wrong tile");
    check(conveyorState.placement.selectedItemId === "conveyor", "repeated conveyor mode did not remain active");
    check(report.interactions.cameraDuringPlacement.after.x > cameraBefore.x &&
      report.interactions.cameraDuringPlacement.selectedItemId === "conveyor", "camera movement cancelled active placement");
    check(menuClosed.placementWorld.placements.length === 6, "cancelling placement changed the world");
    check(selectionChecks.every((entry) => entry.buildingId === generator.id), "not every generator footprint tile selected the same building");
    check(resetState.placementWorld.deposits.every((deposit) => deposit.usedBy === null), "development reset left a deposit occupied");
    check(resetState.placementWorld.authoredStructureCount === initialAuthoredCount, "development reset removed authored structures");
    check(resetState.sceneIntegrity === initialSceneIntegrity, "interactive placement changed authored scene data");
    check(runtime.internalResolution[0] === 480 && runtime.internalResolution[1] === 270, "internal resolution changed");
    check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0), "CSS display scale is not an integer");
    check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering), "nearest-neighbor CSS rendering is inactive");
    check(runtime.cssCursor === "none", "operating-system cursor is visible over the game");
    check(runtime.canvasAudit.smoothingViolations === 0, "a Canvas draw used image smoothing");
    check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0, "a Canvas draw used fractional destination pixels");
    check(runtime.canvasAudit.nonNativeScaleCalls.length === 0, "a Canvas sprite was resized instead of drawn at native size");
    check(runtime.canvasAudit.nonIntegerTranslations.length === 0, "a Canvas translation used fractional pixels");
    check(runtime.canvasAudit.nonQuarterRotations.length === 0, "a Canvas sprite used an unapproved rotation");
    check(runtime.canvasAudit.placementAssetDraws.some((draw) =>
      /biomass_power_generator/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed generator");
    check(runtime.canvasAudit.placementAssetDraws.some((draw) =>
      /iron_extractor/.test(draw.source) && draw.destination[2] === 32 && draw.destination[3] === 32
    ), "live renderer did not draw a native-size placed extractor");
    check(runtime.canvasAudit.placementAssetDraws.some((draw) =>
      /conveyor_sections/.test(draw.source) && draw.destination[2] === 16 && draw.destination[3] === 16
    ), "live renderer did not draw a native-size conveyor");
    check(browserMessages.length === 0, "browser console warnings or page errors occurred");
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
  if (failures.length) throw new Error(`Milestone-05 live audit failed. See ${auditPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
