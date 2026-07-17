/* Capture and audit the real running Canvas application with Playwright.
   This script launches the same development server used by `npm run dev`. */

const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const url = "http://127.0.0.1:4173/";
const screenshotPath = path.join(root, "screenshots", "milestone-01-live-canvas.png");
const auditPath = path.join(root, "work", "milestone-01-live-audit.json");
const edgePath = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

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
      window.__canvasAcceptanceAudit = { drawCalls: [], translations: [], rotations: [] };

      prototype.drawImage = function patchedDrawImage(image, ...args) {
        window.__canvasAcceptanceAudit.drawCalls.push({
          args,
          imageWidth: image.naturalWidth || image.width,
          imageHeight: image.naturalHeight || image.height,
          source: image.currentSrc || image.src || "canvas"
        });
        return originalDrawImage.call(this, image, ...args);
      };
      prototype.translate = function patchedTranslate(x, y) {
        window.__canvasAcceptanceAudit.translations.push([x, y]);
        return originalTranslate.call(this, x, y);
      };
      prototype.rotate = function patchedRotate(angle) {
        window.__canvasAcceptanceAudit.rotations.push(angle);
        return originalRotate.call(this, angle);
      };
    });

    await page.goto(url, { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent === "Visual foundation ready.");

    const audit = await page.evaluate(() => {
      const canvas = document.querySelector("#game");
      const context = canvas.getContext("2d");
      const rect = canvas.getBoundingClientRect();
      const drawCalls = window.__canvasAcceptanceAudit.drawCalls.map((call) => {
        let destination;
        let sourceSize;
        if (call.args.length === 2) {
          destination = [call.args[0], call.args[1], call.imageWidth, call.imageHeight];
          sourceSize = [call.imageWidth, call.imageHeight];
        } else if (call.args.length === 4) {
          destination = call.args;
          sourceSize = [call.imageWidth, call.imageHeight];
        } else {
          destination = call.args.slice(4, 8);
          sourceSize = [call.args[2], call.args[3]];
        }
        const scale = [destination[2] / sourceSize[0], destination[3] / sourceSize[1]];
        return {
          source: call.source.split("/").pop(),
          destination,
          sourceSize,
          scale,
          integerCoordinates: destination.every(Number.isInteger),
          integerScale: scale.every((value) => Number.isInteger(value) && value > 0)
        };
      });
      const cssScale = [rect.width / canvas.width, rect.height / canvas.height];
      return {
        status: document.querySelector("#status")?.textContent,
        internalResolution: [canvas.width, canvas.height],
        displayResolution: [rect.width, rect.height],
        cssScale,
        cssImageRendering: getComputedStyle(canvas).imageRendering,
        imageSmoothingEnabled: context.imageSmoothingEnabled,
        drawCallCount: drawCalls.length,
        nonIntegerDrawCalls: drawCalls.filter((call) => !call.integerCoordinates || !call.integerScale),
        nonIntegerTranslations: window.__canvasAcceptanceAudit.translations.filter((pair) => !pair.every(Number.isInteger)),
        nonQuarterRotations: window.__canvasAcceptanceAudit.rotations.filter((angle) => {
          const quarterTurns = angle / (Math.PI / 2);
          return Math.abs(quarterTurns - Math.round(quarterTurns)) > 1e-8;
        })
      };
    });

    audit.consoleMessages = browserMessages;
    audit.serverErrors = serverErrors;
    await page.screenshot({ path: screenshotPath, fullPage: false });
    await writeFile(auditPath, `${JSON.stringify(audit, null, 2)}\n`, "utf8");

    const passed =
      audit.status === "Visual foundation ready." &&
      audit.internalResolution[0] === 480 && audit.internalResolution[1] === 270 &&
      audit.cssScale.every((value) => Number.isInteger(value) && value > 0) &&
      ["pixelated", "crisp-edges"].includes(audit.cssImageRendering) &&
      audit.imageSmoothingEnabled === false &&
      audit.nonIntegerDrawCalls.length === 0 &&
      audit.nonIntegerTranslations.length === 0 &&
      audit.nonQuarterRotations.length === 0 &&
      browserMessages.length === 0;
    if (!passed) throw new Error(`Live Canvas audit failed. See ${auditPath}`);
    process.stdout.write(`${JSON.stringify(audit, null, 2)}\n`);
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});

