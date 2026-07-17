/*
 * Exercise Milestone 14 through the real development and release Canvas pages.
 *
 * The playthrough uses only the same keyboard and pointer events available to a
 * player. The development snapshot API is read-only and is used solely to
 * assert exact deterministic boundaries; production screenshots are captured
 * directly from the release Canvas.
 */

const { spawn } = require("node:child_process");
const { existsSync } = require("node:fs");
const { mkdir, readFile, writeFile } = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");

function requireAuditDependency(name) {
  try {
    return require(name);
  } catch (error) {
    const localAuditDependency = path.join(root, "work", "browser-runtime", "node_modules", name);
    if (!existsSync(localAuditDependency)) throw error;
    return require(localAuditDependency);
  }
}

const { chromium } = requireAuditDependency("playwright");
const { PNG } = requireAuditDependency("pngjs");

const DEV_URL = "http://127.0.0.1:4173/";
const RELEASE_URL = "http://127.0.0.1:4174/";
const EDGE_PATH = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const AUDIT_PATH = path.join(root, "work", "milestone-14-live-audit.json");
const SCREENSHOT_DIRECTORY = path.join(root, "screenshots", "milestone-14-release");

const SCREENSHOTS = Object.freeze({
  opening: "01-opening-screen.png",
  objective: "02-first-objective.png",
  factory: "03-functioning-factory.png",
  trade: "04-foundry-trade.png",
  research: "05-meridian-scan.png",
  warning: "06-warning-escalation.png",
  asteroid: "07-asteroid-visible.png",
  nearImpact: "08-near-impact.png",
  destroyed: "09-destroyed-world.png",
  ending: "10-ending-screen.png",
  accessibility: "11-pause-accessibility.png",
  reducedEnding: "12-ending-reduced-effects.png"
});

const TIMELINE = Object.freeze({
  SENSOR_PULSE: 4200,
  SKY_SHIFT: 4350,
  SHADOW_PASS: 4500,
  SIGNAL_BREAKUP: 4650,
  ASTEROID_VISIBLE: 4660,
  INCOMING_CONFIRMED: 4680,
  SYSTEM_FAILURE: 4700,
  NEAR_IMPACT: 4715,
  IMPACT: 4720,
  DESTROYED: 4724,
  ENDING: 4730
});

const WARNING_EVENTS = Object.freeze([
  ["SENSOR_PULSE", 4200, "WARNING_SENSOR_PULSE"],
  ["SKY_SHIFT", 4350, "WARNING_SKY_SHIFT"],
  ["SHADOW_PASS", 4500, "WARNING_SHADOW_PASS"],
  ["SIGNAL_BREAKUP", 4650, "WARNING_SIGNAL_BREAKUP"]
]);

const FINALE_EVENTS = Object.freeze([
  ["ASTEROID_VISIBLE", 4660, "FINALE_ASTEROID_VISIBLE"],
  ["INCOMING_CONFIRMED", 4680, "FINALE_INCOMING_CONFIRMED"],
  ["SYSTEM_FAILURE", 4700, "FINALE_SYSTEM_FAILURE"],
  ["NEAR_IMPACT", 4715, "FINALE_NEAR_IMPACT"],
  ["IMPACT", 4720, "FINALE_IMPACT"],
  ["DESTROYED", 4724, "FINALE_DESTROYED"],
  ["ENDING", 4730, "FINALE_ENDING"]
]);

const STARTING_RESOURCES = Object.freeze({
  biomass: 8,
  "iron-ore": 0,
  "metal-plates": 48,
  circuits: 3
});

const REQUIRED_PLAYED_AUDIO = Object.freeze([
  "audio/music/factory_day_loop.wav",
  "audio/music/anomaly_layer.wav",
  "audio/sfx/sensor_ping.wav",
  "audio/sfx/warning_rumble.wav",
  "audio/sfx/faction_communication.wav",
  "audio/sfx/meridian_scan.wav",
  "audio/music/asteroid_approach.wav",
  "audio/music/finale_escalation.wav",
  "audio/sfx/impact.wav",
  "audio/sfx/terminal_signal_loss.wav"
]);

function same(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function comparableCleanWorld(value) {
  const world = clone(value);
  if (world?.clock) {
    world.clock.tick = 0;
    world.clock.accumulatorMicroseconds = 0;
  }
  return world;
}

function worldOf(state) {
  return state?.placementWorld ?? {};
}

function clockOf(state) {
  return worldOf(state).clock ?? state?.production?.clock ?? {};
}

function resourcesOf(state) {
  return Object.fromEntries((worldOf(state).resources ?? []).map((entry) => [entry.id, entry.quantity]));
}

function inventoryQuantity(inventory, resourceId) {
  return inventory?.entries?.find((entry) => entry.resourceId === resourceId)?.quantity ?? 0;
}

function playerMachine(state, buildingType) {
  return (worldOf(state).placements ?? []).find((entry) => entry.buildingType === buildingType) ?? null;
}

function stationCargo(state) {
  return inventoryQuantity(playerMachine(state, "trade-station")?.machineState?.inventories?.cargo,
    "metal-plates");
}

function screenshotPath(name) {
  return path.join(SCREENSHOT_DIRECTORY, name);
}

async function runChild(script, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: root,
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"]
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.once("error", reject);
    child.once("exit", (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${label} failed with exit code ${code}: ${stderr || stdout}`));
    });
  });
}

async function serverIsHealthy(baseUrl, release) {
  try {
    const [rootResponse, mainResponse, sceneResponse] = await Promise.all([
      fetch(baseUrl, { signal: AbortSignal.timeout(2000) }),
      fetch(baseUrl + "src/main.js", { signal: AbortSignal.timeout(2000) }),
      fetch(baseUrl + "data/demo-scene.json", { signal: AbortSignal.timeout(2000) })
    ]);
    if (![rootResponse, mainResponse, sceneResponse].every((response) => response.ok)) return false;
    const [html, main, scene] = await Promise.all([
      rootResponse.text(), mainResponse.text(), sceneResponse.json()
    ]);
    return html.includes(`data-build="${release ? "release" : "development"}"`) &&
      main.includes("createPlacementWorldState") && same(scene.internalResolution, [480, 270]);
  } catch {
    return false;
  }
}

async function waitForServer(baseUrl, release) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    if (await serverIsHealthy(baseUrl, release)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`Server did not become ready at ${baseUrl}`);
}

async function ensureServer({ baseUrl, release, script, envName, report }) {
  if (await serverIsHealthy(baseUrl, release)) {
    report.reused = true;
    return null;
  }
  const server = spawn(process.execPath, [script], {
    cwd: root,
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, [envName]: String(new URL(baseUrl).port) }
  });
  report.startedByAudit = true;
  server.stdout.on("data", (chunk) => report.stdout.push(chunk.toString()));
  server.stderr.on("data", (chunk) => report.stderr.push(chunk.toString()));
  await waitForServer(baseUrl, release);
  return server;
}

async function stopServer(server) {
  if (!server) return;
  server.kill();
  await new Promise((resolve) => {
    if (server.exitCode !== null) resolve();
    else {
      server.once("exit", resolve);
      setTimeout(resolve, 1500);
    }
  });
}

function attachDiagnostics(page, label, diagnostics) {
  page.on("console", (message) => {
    if (message.type() === "error") diagnostics.errors.push(`${label} console: ${message.text()}`);
    if (message.type() === "warning") diagnostics.warnings.push(`${label} console: ${message.text()}`);
  });
  page.on("pageerror", (error) => diagnostics.errors.push(`${label} pageerror: ${error.message}`));
  page.on("requestfailed", (request) => {
    const detail = `${label} requestfailed: ${request.url()} ${request.failure()?.errorText ?? "unknown"}`;
    if (request.resourceType() === "media" && request.failure()?.errorText === "net::ERR_ABORTED") {
      diagnostics.warnings.push(detail);
    } else {
      diagnostics.errors.push(detail);
    }
  });
  page.on("response", (response) => {
    const entry = {
      label,
      url: response.url(),
      status: response.status(),
      resourceType: response.request().resourceType()
    };
    diagnostics.responses.push(entry);
    if (entry.status >= 400) diagnostics.errors.push(`${label} response: ${entry.status} ${entry.url}`);
  });
}

async function installRuntimeAudit(page) {
  await page.addInitScript(() => {
    let firstPlayerInput = false;
    document.addEventListener("keydown", () => { firstPlayerInput = true; }, true);
    document.addEventListener("pointerdown", () => { firstPlayerInput = true; }, true);

    const mediaPrototype = HTMLMediaElement.prototype;
    const nativePlay = mediaPrototype.play;
    const nativePause = mediaPrototype.pause;
    const NativeAudio = window.Audio;
    window.__m14AudioElements = [];
    function AuditedAudio(source) {
      const element = new NativeAudio(source);
      window.__m14AudioElements.push(element);
      element.addEventListener("error", () => {
        window.__m14AudioAudit?.mediaErrors.push({
          src: element.currentSrc || element.src || "",
          code: element.error?.code ?? null,
          message: element.error?.message ?? "media error"
        });
      });
      return element;
    }
    Object.setPrototypeOf(AuditedAudio, NativeAudio);
    AuditedAudio.prototype = NativeAudio.prototype;
    window.Audio = AuditedAudio;
    window.__m14AudioAudit = {
      playCalls: [],
      pauseCalls: [],
      playBeforeFirstInput: 0,
      mediaErrors: []
    };
    mediaPrototype.play = function auditedPlay() {
      const entry = {
        src: this.currentSrc || this.src || "",
        loop: this.loop === true,
        volume: this.volume,
        playbackRate: this.playbackRate,
        beforeFirstInput: !firstPlayerInput,
        status: "pending",
        error: null
      };
      window.__m14AudioAudit.playCalls.push(entry);
      if (entry.beforeFirstInput) window.__m14AudioAudit.playBeforeFirstInput += 1;
      try {
        const result = nativePlay.call(this);
        if (result && typeof result.then === "function") {
          result.then(
            () => { entry.status = "resolved"; },
            (error) => {
              entry.status = "rejected";
              entry.error = error?.message ?? String(error);
            }
          );
        } else {
          entry.status = "resolved";
        }
        return result;
      } catch (error) {
        entry.status = "threw";
        entry.error = error?.message ?? String(error);
        throw error;
      }
    };
    mediaPrototype.pause = function auditedPause() {
      window.__m14AudioAudit.pauseCalls.push({ src: this.currentSrc || this.src || "" });
      return nativePause.call(this);
    };

    const assets = [
      ["conveyorItems", /conveyor_items\.png/],
      ["tradeStation", /\/buildings\/trade_station\.png/],
      ["researchSensorSweep", /research_sensor_sweep\.png/],
      ["warningLight", /warning_light\.png/],
      ["movingShadow", /moving_shadow\.png/],
      ["glitchStrips", /glitch_strips\.png/],
      ["asteroidEntry", /asteroid_entry\.png/],
      ["finalDebris", /final_debris\.png/],
      ["impactSequence", /impact_sequence\.png/],
      ["destroyedWorld", /destroyed_world\.png/],
      ["endingSignalLost", /ending_signal_lost\.png/]
    ];
    const contextPrototype = CanvasRenderingContext2D.prototype;
    const nativeDrawImage = contextPrototype.drawImage;
    const nativeTranslate = contextPrototype.translate;
    window.__m14CanvasAudit = {
      drawCallCount: 0,
      smoothingViolations: 0,
      nonIntegerDrawCalls: [],
      nonNativeScaleCalls: [],
      nonIntegerTranslations: [],
      assets: Object.fromEntries(assets.map(([id]) => [id, { count: 0, first: null, last: null }]))
    };
    contextPrototype.drawImage = function auditedDrawImage(image, ...args) {
      const audit = window.__m14CanvasAudit;
      const source = image.currentSrc || image.src ||
        (image instanceof HTMLCanvasElement ? "#canvas-buffer" : "#unknown");
      const imageWidth = image.naturalWidth || image.width;
      const imageHeight = image.naturalHeight || image.height;
      const destination = args.length === 2 ? [args[0], args[1], imageWidth, imageHeight] :
        args.length === 4 ? args : args.slice(4, 8);
      const sourceRectangle = args.length < 8 ? [0, 0, imageWidth, imageHeight] : args.slice(0, 4);
      const scale = [
        destination[2] / sourceRectangle[2],
        destination[3] / sourceRectangle[3]
      ];
      audit.drawCallCount += 1;
      if (this.imageSmoothingEnabled !== false) audit.smoothingViolations += 1;
      if (![...sourceRectangle, ...destination].every(Number.isInteger) &&
          audit.nonIntegerDrawCalls.length < 40) {
        audit.nonIntegerDrawCalls.push({ source, sourceRectangle, destination, scale });
      }
      if (!scale.every((value) => value === 1) && audit.nonNativeScaleCalls.length < 40) {
        audit.nonNativeScaleCalls.push({ source, sourceRectangle, destination, scale });
      }
      const matched = assets.find(([, expression]) => expression.test(source));
      if (matched) {
        const record = audit.assets[matched[0]];
        const sample = { source, sourceRectangle, destination, scale, drawCall: audit.drawCallCount };
        record.count += 1;
        if (!record.first) record.first = sample;
        record.last = sample;
      }
      return nativeDrawImage.call(this, image, ...args);
    };
    contextPrototype.translate = function auditedTranslate(x, y) {
      if ((!Number.isInteger(x) || !Number.isInteger(y)) &&
          window.__m14CanvasAudit.nonIntegerTranslations.length < 40) {
        window.__m14CanvasAudit.nonIntegerTranslations.push([x, y]);
      }
      return nativeTranslate.call(this, x, y);
    };
  });
}

async function snapshot(page) {
  return page.evaluate(() => window.__redirectLoop.getSnapshot());
}

async function waitForSnapshot(page, predicate, label, timeout = 300000) {
  const deadline = Date.now() + timeout;
  let latest = null;
  while (Date.now() < deadline) {
    latest = await snapshot(page);
    if (predicate(latest)) return latest;
    await page.waitForTimeout(10);
  }
  throw new Error(`Timed out waiting for ${label}. Latest: ${JSON.stringify(latest)}`);
}

async function waitForTick(page, tick, label = `tick ${tick}`) {
  return waitForSnapshot(page, (state) => clockOf(state).tick >= tick, label);
}

async function waitForCanvasAsset(page, assetId, predicate = () => true, timeout = 300000) {
  await page.waitForFunction(
    ({ id, predicateSource }) => {
      const record = window.__m14CanvasAudit?.assets?.[id];
      if (!record?.last) return false;
      const check = Function("record", `return (${predicateSource})(record);`);
      return check(record);
    },
    { id: assetId, predicateSource: predicate.toString() },
    { polling: 10, timeout }
  );
}

async function waitForAudioElement(page, relativePath, predicate = () => true, timeout = 300000) {
  await page.waitForFunction(
    ({ pathSuffix, predicateSource }) => {
      const element = window.__m14AudioElements?.find((candidate) =>
        String(candidate.currentSrc || candidate.src || "").replaceAll("\\", "/").endsWith(pathSuffix)
      );
      if (!element) return false;
      const check = Function("element", `return (${predicateSource})(element);`);
      return check(element);
    },
    { pathSuffix: relativePath, predicateSource: predicate.toString() },
    { polling: 10, timeout }
  );
}

async function settle(page, milliseconds = 35) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve())));
  if (milliseconds > 0) await page.waitForTimeout(milliseconds);
}

function screenshotQuality(buffer) {
  const png = PNG.sync.read(buffer);
  const colors = new Set();
  let opaque = 0;
  let readable = 0;
  for (let offset = 0; offset < png.data.length; offset += 4) {
    const red = png.data[offset];
    const green = png.data[offset + 1];
    const blue = png.data[offset + 2];
    const alpha = png.data[offset + 3];
    if (alpha > 0) opaque += 1;
    if (alpha > 0 && Math.max(red, green, blue) >= 24) readable += 1;
    if (alpha > 0 && colors.size < 4096) colors.add(`${red},${green},${blue},${alpha}`);
  }
  const pixels = png.width * png.height;
  return {
    width: png.width,
    height: png.height,
    opaqueRatio: opaque / pixels,
    readableRatio: readable / pixels,
    distinctOpaqueColors: colors.size
  };
}

async function canvasBuffer(page) {
  const dataUrl = await page.locator("#game").evaluate((canvas) => canvas.toDataURL("image/png"));
  return Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
}

async function captureCanvas(page, name, report) {
  await settle(page, 0);
  const buffer = await canvasBuffer(page);
  await writeFile(screenshotPath(name), buffer);
  const quality = screenshotQuality(buffer);
  if (quality.width !== 480 || quality.height !== 270 || quality.opaqueRatio < 0.999 ||
      quality.readableRatio < 0.12 || quality.distinctOpaqueColors < 8) {
    throw new Error(`Live release Canvas screenshot failed quality checks: ${name} ${JSON.stringify(quality)}`);
  }
  report[name] = quality;
  return buffer;
}

async function captureWhenCanvasAsset(page, assetId, predicate, name, report) {
  await waitForCanvasAsset(page, assetId, predicate);
  return captureCanvas(page, name, report);
}

async function captureWhenAudioState(page, relativePath, predicate, name, report) {
  await waitForAudioElement(page, relativePath, predicate);
  return captureCanvas(page, name, report);
}

async function runtimeAudit(page, label) {
  return page.evaluate((phaseLabel) => {
    const canvas = document.querySelector("#game");
    const rectangle = canvas.getBoundingClientRect();
    return {
      label: phaseLabel,
      status: document.querySelector("#status")?.textContent ?? "",
      internalResolution: [canvas.width, canvas.height],
      displayResolution: [rectangle.width, rectangle.height],
      cssScale: [rectangle.width / canvas.width, rectangle.height / canvas.height],
      cssImageRendering: getComputedStyle(canvas).imageRendering,
      cssCursor: getComputedStyle(canvas).cursor,
      imageSmoothingEnabled: canvas.getContext("2d").imageSmoothingEnabled,
      canvasAudit: window.__m14CanvasAudit,
      audioAudit: window.__m14AudioAudit
    };
  }, label);
}

function validateRuntime(runtime, check) {
  const prefix = `${runtime.label}: `;
  check(same(runtime.internalResolution, [480, 270]), prefix + "internal resolution changed");
  check(runtime.cssScale.every((value) => Number.isInteger(value) && value > 0),
    prefix + "Canvas display scale is not a positive integer");
  check(["pixelated", "crisp-edges"].includes(runtime.cssImageRendering),
    prefix + "nearest-neighbor CSS rendering is inactive");
  check(runtime.cssCursor === "none", prefix + "operating-system cursor is visible over the game");
  check(runtime.imageSmoothingEnabled === false, prefix + "visible Canvas smoothing is enabled");
  check(runtime.canvasAudit.drawCallCount > 0, prefix + "no real Canvas draws were observed");
  check(runtime.canvasAudit.smoothingViolations === 0,
    prefix + "a Canvas draw occurred while smoothing was enabled");
  check(runtime.canvasAudit.nonIntegerDrawCalls.length === 0,
    prefix + "fractional Canvas draw geometry was observed");
  check(runtime.canvasAudit.nonNativeScaleCalls.length === 0,
    prefix + "a sprite was resized away from native pixels");
  check(runtime.canvasAudit.nonIntegerTranslations.length === 0,
    prefix + "a fractional Canvas translation was observed");
  check(runtime.audioAudit.playBeforeFirstInput === 0,
    prefix + "audio attempted autoplay before the first player interaction");
  check(runtime.audioAudit.mediaErrors.length === 0,
    prefix + "a required browser media element reported a decode/playback error");
}

async function press(page, key, delay = 30) {
  await page.locator("#game").focus();
  await page.keyboard.press(key);
  if (delay > 0) await page.waitForTimeout(delay);
}

async function clickInternal(page, x, y, delay = 30) {
  const box = await page.locator("#game").boundingBox();
  if (!box) throw new Error("Canvas bounding box is unavailable.");
  const scaleX = box.width / 480;
  const scaleY = box.height / 270;
  if (!Number.isInteger(scaleX) || !Number.isInteger(scaleY) || scaleX !== scaleY) {
    throw new Error(`Canvas pointer scale is not integer and uniform: ${scaleX} x ${scaleY}`);
  }
  await page.mouse.click(box.x + (x + 0.5) * scaleX, box.y + (y + 0.5) * scaleY);
  if (delay > 0) await page.waitForTimeout(delay);
}

function tileCenter(tile) {
  return {
    x: 16 + tile.x * 16 - 96 + 8,
    y: 16 + tile.y * 16 - 96 + 8
  };
}

async function clickTile(page, tile, delay = 30) {
  const point = tileCenter(tile);
  await clickInternal(page, point.x, point.y, delay);
}

async function openBuildAndPlace(page, shortcut, tile) {
  await press(page, "KeyB");
  await press(page, `Digit${shortcut}`);
  await clickTile(page, tile);
  await press(page, "Escape");
  await press(page, "Escape");
}

async function placeFactoryLine(page) {
  await press(page, "KeyB");
  await press(page, "Digit3");
  await clickTile(page, { x: 18, y: 13 });
  await press(page, "Digit5");
  await press(page, "KeyR");
  await press(page, "Shift+KeyR");
  await clickTile(page, { x: 17, y: 14 });
  await press(page, "Digit4");
  await clickTile(page, { x: 21, y: 13 });
  await press(page, "Digit5");
  await clickTile(page, { x: 20, y: 14 });
  await press(page, "Escape");
  await press(page, "Escape");
}

async function placeTradeLine(page) {
  await press(page, "KeyB");
  await press(page, "Digit5");
  await clickTile(page, { x: 23, y: 14 });
  await press(page, "Digit6");
  await clickTile(page, { x: 24, y: 13 });
  await press(page, "Escape");
  await press(page, "Escape");
}

async function openControlsAndReturn(page) {
  await press(page, "ArrowDown");
  await press(page, "Enter");
  await press(page, "Escape");
}

async function exerciseAudioMenu(page, { retainReducedEffects = false, inspect = null } = {}) {
  await press(page, "ArrowDown");
  await press(page, "ArrowDown");
  await press(page, "Enter");

  await press(page, "ArrowLeft");
  await press(page, "ArrowLeft");
  if (inspect) await inspect("music-muted");
  await press(page, "ArrowRight");
  await press(page, "ArrowRight");
  await press(page, "ArrowDown");
  await press(page, "ArrowLeft");
  await press(page, "ArrowLeft");
  await press(page, "ArrowLeft");
  if (inspect) await inspect("effects-muted");
  await press(page, "ArrowRight");
  await press(page, "ArrowRight");
  await press(page, "ArrowRight");
  await press(page, "ArrowDown");
  await press(page, "Enter");
  await press(page, "ArrowDown");
  await press(page, "Enter");
  if (inspect) await inspect("reduced-effects-enabled");
  if (!retainReducedEffects) {
    await press(page, "Enter");
    await press(page, "ArrowUp");
    await press(page, "Enter");
  }
  await press(page, "Escape");
}

async function pauseMenuRestart(page, { captureAccessibility = null, verifyPaused = null } = {}) {
  await press(page, "Space");
  if (verifyPaused) await verifyPaused();
  if (captureAccessibility) {
    await press(page, "ArrowDown");
    await press(page, "ArrowDown");
    await press(page, "Enter");
    await press(page, "ArrowDown");
    await press(page, "ArrowDown");
    await press(page, "Enter");
    await press(page, "ArrowDown");
    await press(page, "Enter");
    await captureAccessibility();
    await press(page, "Enter");
    await press(page, "ArrowUp");
    await press(page, "Enter");
    await press(page, "Escape");
  }
  await press(page, "ArrowDown");
  await press(page, "Enter", 0);
  await press(page, "Escape");
  await press(page, "ArrowDown");
  await press(page, "ArrowDown");
  await press(page, "ArrowDown");
  await press(page, "Enter");
  await press(page, "ArrowUp");
  await press(page, "Enter");
}

async function loadGamePage(browser, url, label, diagnostics, debug = false) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  attachDiagnostics(page, label, diagnostics);
  await installRuntimeAudit(page);
  await page.goto(url + (debug ? "?debug=1" : ""), { waitUntil: "load" });
  await page.waitForFunction(() => document.querySelector("#game")?.width === 480 &&
    document.querySelector("#game")?.height === 270 &&
    document.querySelector("#status")?.textContent?.includes("Redirect Loop"), null,
  { polling: 20, timeout: 15000 });
  if (debug) {
    await page.waitForFunction(() => Boolean(window.__redirectLoop?.getSnapshot), null,
      { polling: 20, timeout: 15000 });
  }
  await page.locator("#game").focus();
  await settle(page);
  return page;
}

async function verifyOpeningFlow(page, {
  debug = false,
  retainReducedEffects = false,
  captureOpening = null,
  captureAccessibility = null,
  check
}) {
  if (captureOpening) await captureOpening();
  if (debug) {
    const opening = await snapshot(page);
    check(opening.releaseShell?.screen === "OPENING", "development did not begin on the opening screen");
    check(clockOf(opening).tick === 0, "opening shell advanced the development clock");
  }
  await openControlsAndReturn(page);
  if (debug) {
    const returned = await snapshot(page);
    check(returned.releaseShell?.screen === "OPENING", "development controls did not return to opening");
    check(clockOf(returned).tick === 0, "controls screen advanced the development clock");
  }
  await exerciseAudioMenu(page, {
    retainReducedEffects,
    inspect: debug ? async (stage) => {
      const inspected = await snapshot(page);
      check(clockOf(inspected).tick === 0, `${stage} settings advanced the development clock`);
      if (stage === "music-muted") {
        check(inspected.options?.musicVolume === 0 && inspected.options?.sfxVolume === 75,
          "music mute changed the wrong independent audio channel");
      } else if (stage === "effects-muted") {
        check(inspected.options?.musicVolume === 50 && inspected.options?.sfxVolume === 0,
          "effects mute changed the wrong independent audio channel");
      } else {
        check(inspected.options?.reducedFlash === true && inspected.options?.reducedMotion === true,
          "combined reduced-flash and reduced-motion settings did not apply");
      }
    } : null
  });
  if (debug) {
    const options = (await snapshot(page)).options;
    check(options.musicVolume === 50 && options.sfxVolume === 75,
      "development audio controls did not restore independent default volumes");
    check(options.reducedFlash === retainReducedEffects && options.reducedMotion === retainReducedEffects,
      "development accessibility toggles did not match the requested state");
  }
  await press(page, "Enter");
  if (debug) {
    const started = await snapshot(page);
    check(started.releaseShell?.screen === "PLAYING", "New Game did not enter development gameplay");
    check(clockOf(started).tick === 0 && clockOf(started).speed === 1,
      "New Game did not create the exact canonical development clock");
  }
  await pauseMenuRestart(page, {
    captureAccessibility,
    verifyPaused: debug ? async () => {
      const before = await snapshot(page);
      await page.waitForTimeout(180);
      const after = await snapshot(page);
      check(before.releaseShell?.screen === "PAUSED" && clockOf(before).paused === true,
        "development pause menu did not pause the authoritative clock");
      check(clockOf(after).tick === clockOf(before).tick,
        "authoritative development time advanced while the pause menu was open");
    } : null
  });
  if (debug) {
    const restarted = await snapshot(page);
    check(restarted.releaseShell?.screen === "PLAYING", "pause restart did not return to gameplay");
    check(clockOf(restarted).tick === 0 && clockOf(restarted).speed === 1 &&
      clockOf(restarted).paused === false,
    "pause-menu restart did not reconstruct the exact clean clock");
  }
}

function validateCleanWorld(state, baseline, check, prefix) {
  const world = worldOf(state);
  check(same(comparableCleanWorld(world), comparableCleanWorld(baseline)),
    prefix + "world did not return to the exact tick-zero state outside sub-tick frame residue");
  check(world.clock?.tick >= 0 && world.clock?.tick <= 1 &&
    world.clock?.speed === 1 && world.clock?.paused === false,
  prefix + "clock was not observed near tick zero at 1x and running");
  check(same(resourcesOf(state), STARTING_RESOURCES), prefix + "starting resources were not restored");
  check(world.placements?.length === 0 && world.nextPlacementSequence === 1,
    prefix + "structures or placement IDs persisted");
  check(world.transactions?.length === 0 && world.nextTransactionSequence === 1,
    prefix + "construction transactions or IDs persisted");
  check(world.trade?.status === "LOCKED" && world.trade?.standingByFaction?.FOUNDRY === 0 &&
    world.trade?.eventLog?.length === 0,
  prefix + "trade state or standing persisted");
  check(world.research?.status === "MONITORING" && world.research?.eventLog?.length === 0,
    prefix + "Research state persisted");
  check(world.warnings?.status === "CALM" && world.warnings?.eventLog?.length === 0,
    prefix + "warning state persisted");
  check(world.finale?.status === "DORMANT" && world.finale?.eventLog?.length === 0,
    prefix + "finale state persisted");
}

async function verifyReleaseIsolation(browser, diagnostics, check) {
  const fixturePaths = [
    "data/finale-review.json",
    "src/development/review-runtime.js",
    "src/simulation/finale-review.js"
  ];
  const responses = await Promise.all(fixturePaths.map((entry) => fetch(RELEASE_URL + entry)));
  fixturePaths.forEach((entry, index) => {
    check(responses[index].status === 404, `release exposed development fixture: ${entry}`);
  });

  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  attachDiagnostics(page, "release-fixture-isolation", diagnostics);
  try {
    await page.goto(RELEASE_URL + "?debug=1&review=finale&case=ending", { waitUntil: "load" });
    await page.waitForFunction(() => document.querySelector("#status")?.textContent?.includes("Redirect Loop"),
      null, { polling: 20, timeout: 15000 });
    const isolation = await page.evaluate(() => ({
      debugApi: typeof window.__redirectLoop,
      status: document.querySelector("#status")?.textContent ?? ""
    }));
    check(isolation.debugApi === "undefined", "ordinary release exposed the development snapshot API");
    check(isolation.status.includes("Redirect Loop"),
      "development query parameters changed the ordinary release opening");
    await settle(page, 0);
    const beforeBackquote = await canvasBuffer(page);
    await page.locator("#game").focus();
    await page.keyboard.press("Backquote");
    await page.waitForTimeout(60);
    check((await page.locator("#status").textContent()).includes("Redirect Loop"),
      "ordinary release keyboard input activated a development route");
    const afterBackquote = await canvasBuffer(page);
    check(afterBackquote.equals(beforeBackquote),
      "ordinary release Backquote input changed the Canvas through a leaked development overlay");
  } finally {
    await page.close();
  }
}

async function verifyDevelopmentFixture(browser, diagnostics, check) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 });
  attachDiagnostics(page, "development-fixture-availability", diagnostics);
  await installRuntimeAudit(page);
  try {
    await page.goto(DEV_URL + "?debug=1&review=finale&case=ending", { waitUntil: "load" });
    await page.waitForFunction(() => Boolean(window.__redirectLoop?.getSnapshot), null,
      { polling: 20, timeout: 15000 });
    const state = await snapshot(page);
    check(state.finaleReview?.active === true && state.finaleReview?.scenarioId === "ending",
      "development finale review fixture was not available behind the explicit debug route");
    check(clockOf(state).tick === 4730 && clockOf(state).paused === true &&
      state.finale?.currentStageId === "ENDING",
    "development ending fixture did not load its exact frozen state");
    await settle(page, 0);
    const audit = await runtimeAudit(page, "development-fixture-availability");
    check(audit.canvasAudit.assets.endingSignalLost?.count > 0,
      "development ending fixture did not render through the real Canvas page");
    return {
      scenarioId: state.finaleReview.scenarioId,
      tick: clockOf(state).tick,
      stageId: state.finale.currentStageId,
      paused: clockOf(state).paused
    };
  } finally {
    await page.close();
  }
}

async function main() {
  const failures = [];
  const diagnostics = { errors: [], warnings: [], responses: [] };
  const check = (condition, message) => { if (!condition) failures.push(message); };
  const report = {
    result: "failed",
    failures,
    build: null,
    servers: {
      development: { reused: false, startedByAudit: false, stdout: [], stderr: [] },
      release: { reused: false, startedByAudit: false, stdout: [], stderr: [] }
    },
    browser: { product: "Microsoft Edge", executablePath: EDGE_PATH },
    milestones: [],
    exactTimeline: null,
    playthrough: null,
    developmentFixture: null,
    runtime: {},
    screenshots: Object.values(SCREENSHOTS).map((name) =>
      path.posix.join("screenshots", "milestone-14-release", name)),
    screenshotChecks: {},
    diagnostics
  };
  let devServer = null;
  let releaseServer = null;
  let browser = null;
  let devPage = null;
  let releasePage = null;
  let reducedPage = null;
  let caughtError = null;

  try {
    await mkdir(path.dirname(AUDIT_PATH), { recursive: true });
    await mkdir(SCREENSHOT_DIRECTORY, { recursive: true });
    const build = await runChild("scripts/build.mjs", [], "release build");
    report.build = { stdout: build.stdout.trim(), stderr: build.stderr.trim() };

    if (!existsSync(EDGE_PATH)) throw new Error(`Microsoft Edge executable was not found: ${EDGE_PATH}`);
    devServer = await ensureServer({
      baseUrl: DEV_URL,
      release: false,
      script: "scripts/dev-server.mjs",
      envName: "PORT",
      report: report.servers.development
    });
    releaseServer = await ensureServer({
      baseUrl: RELEASE_URL,
      release: true,
      script: "scripts/preview-server.mjs",
      envName: "PREVIEW_PORT",
      report: report.servers.release
    });

    browser = await chromium.launch({
      executablePath: EDGE_PATH,
      headless: true,
      args: [
        "--no-first-run",
        "--mute-audio",
        "--disable-background-timer-throttling",
        "--disable-backgrounding-occluded-windows",
        "--disable-renderer-backgrounding"
      ]
    });

    [devPage, releasePage] = await Promise.all([
      loadGamePage(browser, DEV_URL, "development-ui-smoke", diagnostics, true),
      loadGamePage(browser, RELEASE_URL, "release-ui-smoke", diagnostics, false)
    ]);
    const smokeBaselineWorld = clone(worldOf(await snapshot(devPage)));
    await Promise.all([
      verifyOpeningFlow(devPage, { debug: true, check }),
      verifyOpeningFlow(releasePage, {
        check,
        captureOpening: () => captureCanvas(
          releasePage, SCREENSHOTS.opening, report.screenshotChecks
        ),
        captureAccessibility: () => captureCanvas(
          releasePage, SCREENSHOTS.accessibility, report.screenshotChecks
        )
      })
    ]);
    validateCleanWorld(await snapshot(devPage), smokeBaselineWorld, check, "pause restart: ");
    await Promise.all([devPage.close(), releasePage.close()]);
    devPage = null;
    releasePage = null;
    report.developmentFixture = await verifyDevelopmentFixture(browser, diagnostics, check);

    [devPage, releasePage, reducedPage] = await Promise.all([
      loadGamePage(browser, DEV_URL, "development-uninterrupted", diagnostics, true),
      loadGamePage(browser, RELEASE_URL, "release-uninterrupted", diagnostics, false),
      loadGamePage(browser, RELEASE_URL, "release-reduced-effects", diagnostics, false)
    ]);
    const baselineState = await snapshot(devPage);
    const baselineWorld = clone(worldOf(baselineState));
    check(clockOf(baselineState).tick === 0 && clockOf(baselineState).paused === false,
      "fresh uninterrupted development page was not the exact tick-zero opening world");

    await exerciseAudioMenu(reducedPage, { retainReducedEffects: true });
    const openingToEndingStarted = Date.now();
    await Promise.all([
      press(devPage, "Enter", 0),
      press(releasePage, "Enter", 0),
      press(reducedPage, "Enter", 0)
    ]);
    const startedState = await snapshot(devPage);
    check(startedState.releaseShell?.screen === "PLAYING" &&
      clockOf(startedState).tick >= 0 && clockOf(startedState).tick <= 1 &&
      clockOf(startedState).speed === 1 && clockOf(startedState).paused === false,
    "fresh NEW GAME did not begin the canonical uninterrupted development run");
    const firstObjectiveBuffer = await captureCanvas(
      releasePage, SCREENSHOTS.objective, report.screenshotChecks
    );

    const initialCamera = clone(startedState.camera);
    await Promise.all([devPage, releasePage, reducedPage].map(async (page) => {
      await press(page, "ArrowRight");
      await press(page, "ArrowLeft");
    }));
    check(same((await snapshot(devPage)).camera, initialCamera),
      "camera keyboard controls did not return to the exact initial integer position");
    await Promise.all([devPage, releasePage, reducedPage].map(async (page) => {
      await press(page, "KeyG");
      await press(page, "KeyG");
    }));
    check((await snapshot(devPage)).objective?.hidden === false,
      "objective hide/show control did not restore visible guidance");

    await Promise.all([devPage, releasePage, reducedPage].map((page) => press(page, "Digit2")));
    check(clockOf(await snapshot(devPage)).speed === 2,
      "public speed control did not select the supported 2x rate");
    const playthroughStarted = Date.now();
    const productionCaptures = {
      research: captureWhenCanvasAsset(
        releasePage,
        "researchSensorSweep",
        (record) => record.last.sourceRectangle[0] === 160,
        SCREENSHOTS.research,
        report.screenshotChecks
      ),
      warning: captureWhenCanvasAsset(
        releasePage,
        "warningLight",
        (record) => record.last.sourceRectangle[0] === 448,
        SCREENSHOTS.warning,
        report.screenshotChecks
      ),
      asteroid: captureWhenCanvasAsset(
        releasePage,
        "asteroidEntry",
        () => true,
        SCREENSHOTS.asteroid,
        report.screenshotChecks
      ),
      nearImpact: captureWhenAudioState(
        releasePage,
        "audio/music/finale_escalation.wav",
        (element) => element.playbackRate === 1.1,
        SCREENSHOTS.nearImpact,
        report.screenshotChecks
      ),
      destroyed: captureWhenCanvasAsset(
        releasePage,
        "destroyedWorld",
        () => true,
        SCREENSHOTS.destroyed,
        report.screenshotChecks
      ),
      ending: captureWhenCanvasAsset(
        releasePage,
        "endingSignalLost",
        () => true,
        SCREENSHOTS.ending,
        report.screenshotChecks
      ),
      reducedEnding: captureWhenCanvasAsset(
        reducedPage,
        "endingSignalLost",
        () => true,
        SCREENSHOTS.reducedEnding,
        report.screenshotChecks
      )
    };

    await waitForTick(devPage, 600);
    await Promise.all([devPage, releasePage, reducedPage].map((page) =>
      openBuildAndPlace(page, 1, { x: 18, y: 11 })));
    let state = await snapshot(devPage);
    check(playerMachine(state, "generator") !== null, "public UI did not place the Biomass Generator");
    report.milestones.push({ id: "generator-placed", tick: clockOf(state).tick });

    await waitForTick(devPage, 1200);
    await Promise.all([devPage, releasePage, reducedPage].map((page) =>
      openBuildAndPlace(page, 2, { x: 15, y: 13 })));
    state = await snapshot(devPage);
    check(playerMachine(state, "extractor") !== null, "public UI did not place the Iron Extractor");
    report.milestones.push({ id: "extractor-placed", tick: clockOf(state).tick });

    await waitForTick(devPage, 1800);
    await Promise.all([devPage, releasePage, reducedPage].map(placeFactoryLine));
    state = await waitForSnapshot(devPage, (candidate) => {
      const storage = playerMachine(candidate, "storage");
      return inventoryQuantity(storage?.machineState?.inventories?.contents, "metal-plates") > 0;
    }, "functioning player factory");
    check(inventoryQuantity(
      playerMachine(state, "storage")?.machineState?.inventories?.contents,
      "metal-plates"
    ) > 0, "the physical production line did not deliver a Metal Plate to Storage");
    check(state.objective?.highestIndex >= 4,
      "authoritative objectives did not recognize the functioning factory");
    report.milestones.push({ id: "factory-functioning", tick: clockOf(state).tick });
    await waitForCanvasAsset(releasePage, "conveyorItems");
    await captureCanvas(releasePage, SCREENSHOTS.factory, report.screenshotChecks);

    state = await waitForSnapshot(devPage,
      (candidate) => candidate.trade?.status === "OFFER_AVAILABLE" &&
        candidate.foundry?.phase === 4,
      "Foundry trade offer");
    check(state.trade?.offeredTick === 2400, "Foundry offer did not unlock at tick 2400");
    await Promise.all([devPage, releasePage, reducedPage].map((page) => page.waitForTimeout(300)));
    await Promise.all([devPage, releasePage, reducedPage].map((page) => clickTile(page, { x: 28, y: 8 })));
    await Promise.all([devPage, releasePage, reducedPage].map((page) => press(page, "KeyT")));
    state = await waitForSnapshot(devPage, (candidate) => candidate.trade?.status === "ACCEPTED/LOADING",
      "accepted Foundry contract");
    check(state.trade?.acceptedTick >= 2400, "Foundry contract accepted before it was offered");
    report.milestones.push({ id: "foundry-contract-accepted", tick: state.trade.acceptedTick });

    await waitForTick(devPage, 3000);
    await Promise.all([devPage, releasePage, reducedPage].map(placeTradeLine));
    state = await waitForSnapshot(devPage,
      (candidate) => stationCargo(candidate) >= 2 || candidate.trade?.status === "IN_TRANSIT" ||
        candidate.trade?.status === "COMPLETED",
      "physical Trade Station cargo");
    await Promise.all([devPage, releasePage, reducedPage].map((page) => clickTile(page, { x: 24, y: 13 })));
    report.milestones.push({ id: "trade-cargo-visible", tick: clockOf(state).tick, cargo: stationCargo(state) });
    await waitForCanvasAsset(releasePage, "tradeStation",
      (record) => record.last.sourceRectangle[0] >= 64);
    await captureCanvas(releasePage, SCREENSHOTS.trade, report.screenshotChecks);

    state = await waitForSnapshot(devPage, (candidate) => candidate.trade?.status === "COMPLETED",
      "completed Foundry contract");
    check(state.trade?.completedDispatch?.quantity === 4,
      "Foundry transfer packet did not carry exactly four Plates");
    check(state.trade?.standingByFaction?.FOUNDRY === 1,
      "Foundry standing reward was not exactly +1");
    check(resourcesOf(state).circuits === 2, "Foundry reward was not exactly two Circuits");
    check(state.trade?.eventLog?.filter((event) => event.type === "TRADE_CONTRACT_COMPLETED").length === 1,
      "Foundry trade completed more than once");
    report.milestones.push({
      id: "foundry-contract-completed",
      tick: state.trade.completedTick,
      standing: state.trade.standingByFaction.FOUNDRY,
      circuits: resourcesOf(state).circuits
    });

    state = await waitForSnapshot(devPage,
      (candidate) => candidate.research?.status === "UNUSUAL_READING",
      "Meridian anomaly detection");
    check(state.research?.detectedTick === 3600, "Meridian detection did not occur at tick 3600");
    check(state.research?.eventLog?.length === 1,
      "Meridian detection event did not occur exactly once");
    check(state.objective?.highestIndex >= 8,
      "authoritative objectives did not reach SENSOR ARRAY ACTIVE");
    report.milestones.push({ id: "meridian-detected", tick: state.research.detectedTick });
    await Promise.all([devPage, releasePage, reducedPage].map((page) => clickTile(page, { x: 22, y: 8 })));
    await productionCaptures.research;

    state = await waitForTick(devPage, TIMELINE.SHADOW_PASS, "warning escalation");
    check(state.warnings?.status === "SHADOW_PASS", "warning escalation missed SHADOW_PASS at tick 4500");
    await productionCaptures.warning;

    state = await waitForTick(devPage, TIMELINE.ASTEROID_VISIBLE, "asteroid visible");
    check(state.finale?.currentStageId === "ASTEROID_VISIBLE",
      "asteroid was not visible at exact tick 4660");
    await productionCaptures.asteroid;

    state = await waitForTick(devPage, TIMELINE.NEAR_IMPACT, "near impact");
    check(state.finale?.currentStageId === "NEAR_IMPACT", "near-impact stage missed exact tick 4715");
    await productionCaptures.nearImpact;

    state = await waitForTick(devPage, TIMELINE.DESTROYED, "destroyed world");
    check(state.finale?.currentStageId === "DESTROYED", "destroyed stage missed exact tick 4724");
    await productionCaptures.destroyed;

    const ending = await waitForSnapshot(devPage,
      (candidate) => clockOf(candidate).tick === 4730 && candidate.finale?.currentStageId === "ENDING",
      "terminal ending");
    await Promise.all([productionCaptures.ending, productionCaptures.reducedEnding]);
    const playthroughEnded = Date.now();

    check(clockOf(ending).paused === true && ending.finale?.gameplayStoppedTick === 4720 &&
      ending.finale?.destroyedTick === 4724 && ending.finale?.endingTick === 4730,
    "terminal freeze boundaries changed");
    check(ending.warningAudio?.handledEventCount === 4,
      "warning audio did not handle all four authoritative events");
    check(ending.finaleAudio?.handledEventCount === 7,
      "finale audio did not handle all seven authoritative events");
    check(ending.communicationAudio?.handledEventCount === 8,
      "faction communication and Meridian scan audio did not handle the eight intended cues");

    check(same(
      ending.warnings?.eventLog?.map((event) => [event.stageId, event.tick, event.type]),
      WARNING_EVENTS
    ), "warning events changed from the exact canonical sequence");
    check(same(
      ending.finale?.eventLog?.map((event) => [event.stageId, event.tick, event.type]),
      FINALE_EVENTS
    ), "finale events changed from the exact canonical sequence");
    report.exactTimeline = {
      warnings: ending.warnings.eventLog.map((event) => ({
        id: event.id, stageId: event.stageId, tick: event.tick, type: event.type
      })),
      finale: ending.finale.eventLog.map((event) => ({
        id: event.id, stageId: event.stageId, tick: event.tick, type: event.type
      }))
    };
    report.playthrough = {
      speed: 2,
      elapsedMilliseconds: playthroughEnded - playthroughStarted,
      elapsedMinutes: Number(((playthroughEnded - playthroughStarted) / 60000).toFixed(2)),
      openingToEndingElapsedMilliseconds: playthroughEnded - openingToEndingStarted,
      endingTick: clockOf(ending).tick,
      developmentReachedEnding: true,
      productionReachedEnding: true,
      reducedEffectsProductionReachedEnding: true
    };

    report.runtime.development = await runtimeAudit(devPage, "development-full-playthrough");
    report.runtime.release = await runtimeAudit(releasePage, "release-full-playthrough");
    report.runtime.reducedRelease = await runtimeAudit(reducedPage, "release-reduced-effects");
    Object.values(report.runtime).forEach((runtime) => validateRuntime(runtime, check));
    check(!same(
      report.runtime.release.canvasAudit.assets.asteroidEntry?.last?.destination,
      report.runtime.reducedRelease.canvasAudit.assets.asteroidEntry?.last?.destination
    ), "reduced-motion release did not change the live asteroid presentation");
    check(
      report.runtime.release.canvasAudit.assets.impactSequence?.first?.sourceRectangle?.[0] === 0 &&
      report.runtime.reducedRelease.canvasAudit.assets.impactSequence?.first?.sourceRectangle?.[0] >= 448,
      "combined reduced-flash/reduced-motion release did not skip the intense opening impact frames"
    );
    for (const relativePath of REQUIRED_PLAYED_AUDIO) {
      check(report.runtime.release.audioAudit.playCalls.some((entry) =>
        entry.src.replaceAll("\\", "/").endsWith(relativePath) && entry.status === "resolved"),
      `production playthrough did not successfully start required audio: ${relativePath}`);
    }
    for (const [id] of [
      ["conveyorItems"], ["tradeStation"], ["researchSensorSweep"], ["warningLight"],
      ["movingShadow"], ["asteroidEntry"], ["impactSequence"], ["destroyedWorld"],
      ["endingSignalLost"]
    ]) {
      check(report.runtime.release.canvasAudit.assets[id]?.count > 0,
        `production playthrough never rendered required asset family: ${id}`);
    }

    await Promise.all([devPage, releasePage, reducedPage].map((page) => press(page, "Enter", 0)));
    const restarted = await waitForSnapshot(devPage,
      (candidate) => clockOf(candidate).tick <= 1 && candidate.finale?.status === "DORMANT",
      "terminal clean restart", 5000);
    validateCleanWorld(restarted, baselineWorld, check, "terminal restart: ");
    await settle(releasePage, 0);
    const releaseRestartBuffer = await canvasBuffer(releasePage);
    check(releaseRestartBuffer.equals(firstObjectiveBuffer),
      "production terminal restart did not visually reconstruct the exact clean tick-zero game");
    check((await releasePage.locator("#status").textContent()).includes("Simulation ready at 1x"),
      "production terminal restart did not restore the ordinary 1x clock");

    await verifyReleaseIsolation(browser, diagnostics, check);

    check(Object.keys(report.screenshotChecks).length === Object.keys(SCREENSHOTS).length,
      "not all twelve requested production Canvas screenshots were captured");
    check(diagnostics.errors.length === 0,
      "browser console, page, request, response, asset, or audio errors occurred");
    check(report.servers.development.stderr.length === 0 && report.servers.release.stderr.length === 0,
      "a locally launched server wrote an error");
    report.result = failures.length === 0 ? "passed" : "failed";
  } catch (error) {
    caughtError = error;
    if (!failures.includes(error.message)) failures.push(error.message);
    report.error = { message: error.message, stack: error.stack };
  } finally {
    for (const page of [devPage, releasePage, reducedPage]) {
      if (page && !page.isClosed()) await page.close().catch(() => {});
    }
    if (browser) await browser.close().catch(() => {});
    await stopServer(devServer);
    await stopServer(releaseServer);
    report.result = failures.length === 0 && !caughtError ? "passed" : "failed";
    await mkdir(path.dirname(AUDIT_PATH), { recursive: true });
    await writeFile(AUDIT_PATH, JSON.stringify(report, null, 2) + "\n", "utf8");
  }

  process.stdout.write(JSON.stringify({
    result: report.result,
    failures,
    playthrough: report.playthrough,
    milestoneCount: report.milestones.length,
    screenshotCount: Object.keys(report.screenshotChecks).length,
    screenshots: report.screenshots,
    developmentServer: report.servers.development,
    releaseServer: report.servers.release,
    browserErrorCount: diagnostics.errors.length,
    browserWarningCount: diagnostics.warnings.length,
    responseCount: diagnostics.responses.length,
    auditPath: path.relative(root, AUDIT_PATH).replaceAll("\\", "/")
  }, null, 2) + "\n");
  if (caughtError) throw caughtError;
  if (failures.length > 0) throw new Error(`Milestone-14 live audit failed. See ${AUDIT_PATH}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
