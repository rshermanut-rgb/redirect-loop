/* Exercise and capture the real milestone-04 placement-asset review in Edge. */

const { spawn } = require("node:child_process");
const { copyFile, writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const baseUrl = "http://127.0.0.1:4173/";
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const screenshot = (name) => path.join(root, "screenshots", name);
const auditPath = path.join(root, "work", "milestone-04-live-audit.json");

const requiredCases = [
  "menu-closed",
  "menu-open",
  "menu-hover",
  "menu-selected",
  "ghost-neutral",
  "generator-valid",
  "generator-invalid",
  "generator-occupied",
  "extractor-valid",
  "extractor-invalid",
  "conveyor-preview",
  "conveyor-invalid",
  "cancel-placement"
];

async function waitForServer() {
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Development server did not become ready at ${baseUrl}`);
}

async function settle(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.waitForTimeout(250);
}

async function snapshotState(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function gotoCase(page, caseId) {
  const url = `${baseUrl}?review=placement&case=${encodeURIComponent(caseId)}&debug=1`;
  await page.goto(url, { waitUntil: "load" });
  await page.waitForFunction((expected) => document.querySelector("#status")?.textContent === `Placement review ready: ${expected}.`, caseId);
  await settle(page);
  return snapshotState(page);
}

async function captureWithAlias(page, canonical, requestedAlias) {
  const canonicalPath = screenshot(canonical);
  // Edge occasionally exposes an incomplete first compositor readback after
  // navigating between Canvas-only states. This warm-up reads the same live
  // page once, then the saved frame is captured after another settled paint.
  await page.screenshot();
  await page.waitForTimeout(400);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.screenshot({ path: canonicalPath });
  await copyFile(canonicalPath, screenshot(requestedAlias));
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

    await page.goto(`${baseUrl}?debug=1`, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Map navigation ready.");
    await settle(page);
    const canvas = page.locator("#game");
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + 480, box.y + 240);
    const ordinary = await snapshotState(page);
    await page.keyboard.press("p");
    await settle(page);
    const toggledOn = await snapshotState(page);
    await page.keyboard.press("]");
    await settle(page);
    const cycled = await snapshotState(page);
    await page.keyboard.press("[");
    await settle(page);
    const cycledBack = await snapshotState(page);
    await page.keyboard.press("Escape");
    await settle(page);
    const toggledOff = await snapshotState(page);

    await page.keyboard.down("d");
    await page.waitForTimeout(350);
    await page.keyboard.up("d");
    await settle(page);
    const navigationSmoke = await snapshotState(page);

    const caseSnapshots = {};
    for (const caseId of requiredCases) caseSnapshots[caseId] = await gotoCase(page, caseId);
    const integrityValues = new Set(Object.values(caseSnapshots).map((state) => state.sceneIntegrity));

    await gotoCase(page, "menu-open");
    await captureWithAlias(page, "milestone-04-build-menu.png", "milestone-03-build-menu.png");
    await gotoCase(page, "generator-valid");
    await captureWithAlias(page, "milestone-04-valid-placement-preview.png", "milestone-03-valid-placement-preview.png");
    await gotoCase(page, "generator-invalid");
    await captureWithAlias(page, "milestone-04-invalid-placement-preview.png", "milestone-03-invalid-placement-preview.png");
    await gotoCase(page, "extractor-valid");
    await captureWithAlias(page, "milestone-04-extractor-deposit-preview.png", "milestone-03-extractor-deposit-preview.png");

    const finalState = await snapshotState(page);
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
    check(ordinary.placementReview.active === false, "ordinary application unexpectedly started in review mode");
    check(toggledOn.placementReview.active === true && toggledOn.placementReviewCase.id === "menu-open", "P did not open the placement review");
    check(cycled.placementReviewCase.id === "menu-hover", "right bracket did not advance the review case");
    check(cycledBack.placementReviewCase.id === "menu-open", "left bracket did not restore the prior review case");
    check(toggledOff.placementReview.active === false, "Escape did not close the development review");
    check(navigationSmoke.camera.x > ordinary.camera.x, "ordinary keyboard camera movement regressed");
    check(requiredCases.every((caseId) => caseSnapshots[caseId]?.placementReviewCase?.id === caseId), "one or more required visual cases failed to load");
    check(integrityValues.size === 1 && integrityValues.has(ordinary.sceneIntegrity), "a review case changed authored map or resource data");
    check(finalState.placementReviewCase.id === "extractor-valid", "final screenshot state is not the extractor deposit review");
    check(finalState.placementReviewItems.length === 5, "review catalog does not contain exactly five buildables");
    check(finalState.placementReviewLayout.menu.x + finalState.placementReviewLayout.menu.width <= 368, "build menu overlaps the fixed right HUD");
    check(finalState.placementReviewLayout.menu.y >= 208 && finalState.placementReviewLayout.menu.y + finalState.placementReviewLayout.menu.height <= 254, "build menu leaves the approved HUD band");
    check(runtime.internalResolution[0] === 480 && runtime.internalResolution[1] === 270, "internal resolution changed");
    check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0), "CSS display scale is not integer");
    check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering), "nearest-neighbor CSS rendering is inactive");
    check(runtime.cssCursor === "none", "operating-system cursor is visible over the game");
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
        reviewToggle: [toggledOn.placementReview, toggledOff.placementReview],
        cycledCase: cycled.placementReviewCase.id,
        navigationCamera: navigationSmoke.camera,
        reviewedCases: requiredCases,
        sceneIntegrityStable: integrityValues.size === 1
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
        "screenshots/milestone-04-build-menu.png",
        "screenshots/milestone-04-valid-placement-preview.png",
        "screenshots/milestone-04-invalid-placement-preview.png",
        "screenshots/milestone-04-extractor-deposit-preview.png"
      ]
    }, null, 2)}\n`);
    if (failures.length) throw new Error(`Milestone-04 live audit failed. See ${auditPath}`);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
