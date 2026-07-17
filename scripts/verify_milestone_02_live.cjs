/* Exercise and capture the real milestone-02 Canvas application in Edge. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const url = "http://127.0.0.1:4173/?debug=1";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const screenshot = (name) => path.join(root, "screenshots", name);
const auditPath = path.join(root, "work", "milestone-02-live-audit.json");

async function waitForServer() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // The server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Development server did not become ready at ${url}`);
}

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(50);
}

async function snapshotState(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function holdKey(page, key, milliseconds) {
  await page.keyboard.down(key);
  await page.waitForTimeout(milliseconds);
  await page.keyboard.up(key);
  await settle(page);
  return snapshotState(page);
}

async function main() {
  const server = spawn(process.execPath, ["scripts/dev-server.mjs"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const serverErrors = [];
  server.stderr.on("data", (chunk) => serverErrors.push(chunk.toString()));

  let browser;
  try {
    await waitForServer();
    browser = await chromium.launch({
      executablePath: edgePath,
      headless: true,
      args: ["--disable-gpu", "--no-first-run"]
    });
    const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
    const browserMessages = [];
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
        nonIntegerTranslations: [],
        nonQuarterRotations: []
      };

      prototype.drawImage = function patchedDrawImage(image, ...args) {
        const audit = window.__canvasAcceptanceAudit;
        audit.drawCallCount += 1;
        if (this.imageSmoothingEnabled !== false) audit.smoothingViolations += 1;
        const imageWidth = image.naturalWidth || image.width;
        const imageHeight = image.naturalHeight || image.height;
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
        if ((!destination.every(Number.isInteger) || !scale.every((value) => Number.isInteger(value) && value > 0)) && audit.nonIntegerDrawCalls.length < 20) {
          audit.nonIntegerDrawCalls.push({ destination, sourceSize, scale });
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

    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Map navigation ready.");
    await settle(page);

    const canvas = page.locator("#game");
    const box = await canvas.boundingBox();
    const initial = await snapshotState(page);
    await page.screenshot({ path: screenshot("milestone-02-camera-start.png") });

    const pointForTile = (column, row, camera = initial.camera) => ({
      x: box.x + (16 + column * 16 - camera.x + 8) * 2,
      y: box.y + (16 + row * 16 - camera.y + 8) * 2
    });

    const hoverSamples = [];
    for (const tile of [[8, 8], [20, 13], [29, 10]]) {
      const point = pointForTile(tile[0], tile[1]);
      await page.mouse.move(point.x, point.y);
      await settle(page);
      hoverSamples.push((await snapshotState(page)).hoveredTile);
    }

    const terrainPoint = pointForTile(20, 13);
    await page.mouse.click(terrainPoint.x, terrainPoint.y);
    await settle(page);
    const terrainSelection = await snapshotState(page);

    const buildingPoint = pointForTile(17, 13);
    await page.mouse.click(buildingPoint.x, buildingPoint.y);
    await settle(page);
    const buildingSelection = await snapshotState(page);

    const depositPoint = pointForTile(16, 14);
    await page.mouse.click(depositPoint.x, depositPoint.y);
    await settle(page);
    const depositSelection = await snapshotState(page);

    await page.mouse.click(box.x + 200, box.y + 460);
    await settle(page);
    const hudClick = await snapshotState(page);

    await page.mouse.click(box.x + 480, box.y + 240);
    await page.keyboard.press("Escape");
    await settle(page);
    const keyboardPan = await holdKey(page, "d", 600);

    const dragStart = { x: box.x + 500, y: box.y + 250 };
    const dragEnd = { x: dragStart.x + 80, y: dragStart.y + 60 };
    await page.mouse.move(dragStart.x, dragStart.y);
    await page.mouse.down({ button: "middle" });
    const draggingState = await snapshotState(page);
    await page.mouse.move(dragEnd.x, dragEnd.y, { steps: 6 });
    await page.mouse.up({ button: "middle" });
    await settle(page);
    const dragComplete = await snapshotState(page);
    const cameraAfterRelease = { ...dragComplete.camera };
    await page.mouse.move(dragEnd.x + 80, dragEnd.y + 30);
    await settle(page);
    const afterReleasedMove = await snapshotState(page);
    await page.screenshot({ path: screenshot("milestone-02-camera-panned.png") });

    const leftBoundary = await holdKey(page, "a", 2400);
    const rightBoundary = await holdKey(page, "d", 2600);
    const topBoundary = await holdKey(page, "w", 2400);
    const bottomBoundary = await holdKey(page, "s", 2600);

    await page.keyboard.press("`");
    await settle(page);
    const overlayOn = await snapshotState(page);
    await page.keyboard.press("`");
    await settle(page);
    const overlayOff = await snapshotState(page);

    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Map navigation ready.");
    await settle(page);
    const reset = await snapshotState(page);
    const resetBox = await page.locator("#game").boundingBox();
    const selectedBuildingPoint = {
      x: resetBox.x + (16 + 17 * 16 - reset.camera.x + 8) * 2,
      y: resetBox.y + (16 + 13 * 16 - reset.camera.y + 8) * 2
    };
    await page.mouse.click(selectedBuildingPoint.x, selectedBuildingPoint.y);
    await settle(page);
    const finalSelection = await snapshotState(page);
    await page.screenshot({ path: screenshot("milestone-02-tile-selected.png") });

    const runtime = await page.evaluate(() => {
      const canvas = document.querySelector("#game");
      const rect = canvas.getBoundingClientRect();
      return {
        status: document.querySelector("#status")?.textContent,
        internalResolution: [canvas.width, canvas.height],
        displayResolution: [rect.width, rect.height],
        cssScale: [rect.width / canvas.width, rect.height / canvas.height],
        cssImageRendering: getComputedStyle(canvas).imageRendering,
        cssCursor: getComputedStyle(canvas).cursor,
        canvasAudit: window.__canvasAcceptanceAudit
      };
    });

    const failures = [];
    const check = (condition, message) => { if (!condition) failures.push(message); };
    check(initial.camera.x === 96 && initial.camera.y === 96, "initial camera did not preserve the accepted composition");
    check(hoverSamples.every(Boolean), "one or more hover samples failed");
    check(terrainSelection.selectedInfo?.occupied === false, "terrain selection was not reported as open");
    check(buildingSelection.selectedInfo?.building?.name === "Iron Extractor", "building footprint selection failed");
    check(depositSelection.selectedInfo?.deposit?.name === "Iron Deposit", "deposit selection failed");
    check(hudClick.selectedTile === null, "HUD click did not clear selection");
    check(keyboardPan.camera.x > initial.camera.x, "keyboard camera movement failed");
    check(draggingState.isDragging === true && dragComplete.isDragging === false, "middle-mouse dragging state did not start and stop correctly");
    check(cameraAfterRelease.x === afterReleasedMove.camera.x && cameraAfterRelease.y === afterReleasedMove.camera.y, "camera continued moving after drag release");
    check(leftBoundary.camera.x === 0, "left map boundary failed");
    check(rightBoundary.camera.x === 192, "right map boundary failed");
    check(topBoundary.camera.y === 0, "top map boundary failed");
    check(bottomBoundary.camera.y === 192, "bottom map boundary failed");
    check([initial, keyboardPan, dragComplete, leftBoundary, rightBoundary, topBoundary, bottomBoundary].every((state) => Number.isInteger(state.camera.x) && Number.isInteger(state.camera.y)), "a camera position became fractional");
    check(overlayOn.devOverlay === true && overlayOff.devOverlay === false, "development overlay toggle failed");
    check(finalSelection.selectedInfo?.building?.name === "Iron Extractor", "final selected-tile capture missed its building");
    check(runtime.internalResolution[0] === 480 && runtime.internalResolution[1] === 270, "internal resolution changed");
    check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0), "CSS display scale is not integer");
    check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering), "nearest-neighbor CSS rendering is inactive");
    check(runtime.cssCursor === "none", "operating-system cursor is still visible over the game");
    check(runtime.canvasAudit.smoothingViolations === 0, "a Canvas draw used image smoothing");
    check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0, "a sprite used fractional coordinates or non-integer scaling");
    check(runtime.canvasAudit.nonIntegerTranslations.length === 0, "a Canvas translation became fractional");
    check(runtime.canvasAudit.nonQuarterRotations.length === 0, "a sprite used an unapproved rotation");
    check(browserMessages.length === 0, "browser console warnings or errors occurred");
    check(serverErrors.length === 0, "development server errors occurred");

    const report = {
      result: failures.length ? "failed" : "passed",
      failures,
      runtime,
      interactions: {
        initialCamera: initial.camera,
        hoverSamples,
        terrainSelection: terrainSelection.selectedInfo,
        buildingSelection: buildingSelection.selectedInfo,
        depositSelection: depositSelection.selectedInfo,
        keyboardCamera: keyboardPan.camera,
        dragCamera: dragComplete.camera,
        boundaries: {
          left: leftBoundary.camera,
          right: rightBoundary.camera,
          top: topBoundary.camera,
          bottom: bottomBoundary.camera
        },
        finalSelection: finalSelection.selectedInfo
      },
      browserMessages,
      serverErrors
    };
    await writeFile(auditPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
    process.stdout.write(`${JSON.stringify({
      result: report.result,
      failures,
      drawCallCount: runtime.canvasAudit.drawCallCount,
      screenshots: [
        "screenshots/milestone-02-camera-start.png",
        "screenshots/milestone-02-camera-panned.png",
        "screenshots/milestone-02-tile-selected.png"
      ]
    }, null, 2)}\n`);
    if (failures.length) throw new Error(`Milestone-02 live audit failed. See ${auditPath}`);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
