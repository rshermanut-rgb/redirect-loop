import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { buildRelease } from "../scripts/build.mjs";
import { createPreviewServer } from "../scripts/preview-server.mjs";
import {
  RELEASE_DATA_FILES,
  RELEASE_DIRECTORY,
  isDevelopmentOnlyPath,
  portablePath
} from "../scripts/release-config.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseRoot = resolve(projectRoot, RELEASE_DIRECTORY);
let files = [];
let firstFingerprint = "";
let secondFingerprint = "";
let server = null;
let previewOrigin = "";

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const result = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) result.push(...await listFiles(path));
    else if (entry.isFile()) result.push(path);
  }
  return result;
}

async function fingerprint(directory) {
  const hash = createHash("sha256");
  for (const file of await listFiles(directory)) {
    const portable = portablePath(relative(directory, file));
    hash.update(portable);
    hash.update("\0");
    hash.update(await readFile(file));
    hash.update("\0");
  }
  return hash.digest("hex");
}

before(async () => {
  await buildRelease();
  firstFingerprint = await fingerprint(releaseRoot);
  await buildRelease();
  secondFingerprint = await fingerprint(releaseRoot);
  files = (await listFiles(releaseRoot)).map((file) => portablePath(relative(releaseRoot, file)));

  server = createPreviewServer({ root: releaseRoot });
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  previewOrigin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!server) return;
  await new Promise((resolveClose, rejectClose) => {
    server.close((error) => error ? rejectClose(error) : resolveClose());
  });
});

test("release build is deterministic", () => {
  assert.equal(secondFingerprint, firstFingerprint);
});

test("release build contains the complete runtime allowlist", async () => {
  const required = [
    "index.html",
    "styles.css",
    "src/main.js",
    ...RELEASE_DATA_FILES,
    "assets/visual/ui/interface_frame.png",
    "assets/visual/ui/ending_signal_lost.png",
    "audio/music/factory_day_loop.wav",
    "audio/sfx/impact.wav"
  ];
  for (const path of required) {
    assert.ok(files.includes(path), `missing release runtime file: ${path}`);
    assert.ok((await stat(resolve(releaseRoot, path))).isFile());
  }
});

test("release build excludes development fixtures and production sources", () => {
  assert.equal(files.some(isDevelopmentOnlyPath), false);
  assert.equal(files.some((path) => path.startsWith("scripts/")), false);
  assert.equal(files.some((path) => path.endsWith(".md")), false);
  assert.equal(files.some((path) => /(?:^|\/)(?:screenshots|outputs|work|tests|references)(?:\/|$)/.test(path)), false);
  assert.equal(files.some((path) => /(?:^|\/)generated(?:\/|$)/.test(path)), false);
  assert.equal(files.some((path) => /(?:^|\/)prompts(?:\/|$)/.test(path)), false);
  assert.equal(files.some((path) => /-review\.(?:js|json)$/.test(path)), false);
});

test("release files contain no absolute local Windows paths", async () => {
  const absoluteWindowsPath = /(?:^|["'`(\s])(?:[A-Za-z]:\\|[A-Za-z]:\/)/m;
  for (const path of files) {
    const bytes = await readFile(resolve(releaseRoot, path));
    assert.doesNotMatch(bytes.toString("latin1"), absoluteWindowsPath, path);
  }
});

test("ordinary release entry has no review-fixture activation path", async () => {
  const index = await readFile(resolve(releaseRoot, "index.html"), "utf8");
  assert.match(index, /data-build=["']release["']/);
  assert.doesNotMatch(index, /data-build=["']development["']/);
  const main = await readFile(resolve(releaseRoot, "src/main.js"), "utf8");
  assert.doesNotMatch(main, /[?&]review=|searchParams\.(?:get|has)\(["']review["']\)/);
  assert.doesNotMatch(main, /(?:create|reset)[A-Za-z]+ReviewWorld|parse[A-Za-z]+ReviewRequest/);
  assert.match(main,
    /developmentEnabled\s*&&\s*searchParams\.get\(["']foundryTiming["']\)\s*===\s*["']accelerated["']/);
  const renderer = await readFile(resolve(releaseRoot, "src/rendering/renderer.js"), "utf8");
  assert.doesNotMatch(renderer, /dev-overlay/);
});

test("preview server starts the release page and runtime files", async () => {
  const page = await fetch(`${previewOrigin}/`);
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type"), /^text\/html/);
  assert.match(await page.text(), /<canvas\b[^>]*id=["']game["']/);

  const entry = await fetch(`${previewOrigin}/src/main.js`);
  assert.equal(entry.status, 200);
  assert.match(entry.headers.get("content-type"), /^text\/javascript/);

  const asset = await fetch(`${previewOrigin}/assets/visual/ui/interface_frame.png`);
  assert.equal(asset.status, 200);
  assert.equal(asset.headers.get("content-type"), "image/png");

  const missing = await fetch(`${previewOrigin}/tests/release-build.test.mjs`);
  assert.equal(missing.status, 404);
  assert.equal((await fetch(`${previewOrigin}/data/finale-review.json`)).status, 404);
  assert.equal((await fetch(`${previewOrigin}/src/development/review-runtime.js`)).status, 404);
});

test("release URLs stay inside a GitHub Pages project subpath", async () => {
  const base = new URL("https://example.github.io/redirect-loop/");
  const index = await readFile(resolve(releaseRoot, "index.html"), "utf8");
  const documentReferences = [...index.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map((match) => match[1])
    .filter((reference) => !reference.startsWith("data:"));

  for (const reference of documentReferences) {
    assert.equal(reference.startsWith("/"), false, `root-relative index URL: ${reference}`);
    assert.match(new URL(reference, base).pathname, /^\/redirect-loop\//);
  }

  for (const path of files.filter((entry) => entry.endsWith(".js"))) {
    const source = await readFile(resolve(releaseRoot, path), "utf8");
    const runtimeReferences = [...source.matchAll(/["'`]((?:assets|audio|data)\/[^"'`]+)["'`]/g)]
      .map((match) => match[1]);
    for (const reference of runtimeReferences) {
      assert.equal(reference.startsWith("/"), false, `root-relative runtime URL in ${path}`);
      assert.match(new URL(reference, base).pathname, /^\/redirect-loop\//);
    }
  }
});

test("GitHub Pages workflow tests and deploys only the deterministic release", async () => {
  const workflow = await readFile(resolve(projectRoot, ".github/workflows/pages.yml"), "utf8");
  assert.match(workflow, /branches:\s*\[main\]/);
  assert.match(workflow, /contents:\s*read/);
  assert.match(workflow, /pages:\s*write/);
  assert.match(workflow, /id-token:\s*write/);
  assert.match(workflow, /actions\/checkout@v4/);
  assert.match(workflow, /actions\/setup-node@v4/);
  assert.match(workflow, /actions\/configure-pages@v5/);
  assert.match(workflow, /run:\s*npm test/);
  assert.match(workflow, /run:\s*npm run build/);
  assert.match(workflow, /actions\/upload-pages-artifact@v4/);
  assert.match(workflow, /path:\s*dist/);
  assert.match(workflow, /actions\/deploy-pages@v4/);
});
