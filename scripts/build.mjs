import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import {
  RELEASE_DATA_FILES,
  RELEASE_DIRECTORY,
  RELEASE_ROOT_FILES,
  RELEASE_RUNTIME_TREES,
  RELEASE_SOURCE_ENTRIES,
  assertReleasePath,
  isDevelopmentOnlyPath,
  portablePath
} from "./release-config.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const releaseRoot = resolve(projectRoot, RELEASE_DIRECTORY);
const stagingRoot = resolve(projectRoot, `${RELEASE_DIRECTORY}.__building`);
let buildRoot = stagingRoot;
const TEXT_EXTENSIONS = new Set([".css", ".html", ".js", ".json", ".mjs", ".txt"]);
const ABSOLUTE_WINDOWS_PATH = /(?:^|["'`(\s])(?:[A-Za-z]:\\|[A-Za-z]:\/)/m;

function assertSafeReleaseRoot() {
  for (const root of [releaseRoot, stagingRoot]) {
    if (dirname(root) !== projectRoot || root === projectRoot) {
      throw new Error(`Refusing to clean unsafe release directory: ${root}`);
    }
  }
}

function within(root, candidate) {
  const path = relative(root, candidate);
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !path.includes(`${sep}..${sep}`));
}

async function copyFile(relativePath) {
  const portable = assertReleasePath(relativePath);
  const source = resolve(projectRoot, portable);
  const destination = resolve(buildRoot, portable);
  if (!within(projectRoot, source) || !within(buildRoot, destination)) {
    throw new Error(`Release path escaped its root: ${portable}`);
  }
  if (!(await stat(source).catch(() => null))?.isFile()) {
    throw new Error(`Required release file is missing: ${portable}`);
  }
  await mkdir(dirname(destination), { recursive: true });
  await cp(source, destination, { force: true, preserveTimestamps: false });
}

async function copyRootRuntimeFile(relativePath) {
  if (portablePath(relativePath) !== "index.html") {
    await copyFile(relativePath);
    return;
  }
  const source = await readFile(resolve(projectRoot, "index.html"), "utf8");
  const developmentMarker = "data-build=\"development\"";
  const occurrences = source.split(developmentMarker).length - 1;
  if (occurrences !== 1) {
    throw new Error("index.html must contain exactly one data-build=\"development\" marker.");
  }
  const destination = resolve(buildRoot, "index.html");
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, source.replace(developmentMarker, "data-build=\"release\""), "utf8");
}

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

async function copyRuntimeTree({ path: relativeDirectory, extensions }) {
  const portableDirectory = assertReleasePath(relativeDirectory);
  const sourceDirectory = resolve(projectRoot, portableDirectory);
  if (!(await stat(sourceDirectory).catch(() => null))?.isDirectory()) {
    throw new Error(`Required release directory is missing: ${portableDirectory}`);
  }
  for (const source of await listFiles(sourceDirectory)) {
    const portable = portablePath(relative(projectRoot, source));
    if (!isDevelopmentOnlyPath(portable) && extensions.includes(extname(source).toLowerCase())) {
      await copyFile(portable);
    }
  }
}

function moduleImports(source) {
  const references = [];
  const patterns = [
    /from\s*["']([^"']+)["']/g,
    /import\s*\(\s*["']([^"']+)["']\s*\)/g,
    /import\s*["']([^"']+)["']/g
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) references.push(match[1].split(/[?#]/, 1)[0]);
  }
  return [...new Set(references)];
}

async function copySourceGraph(entries) {
  const pending = entries.map(assertReleasePath);
  const visited = new Set();
  while (pending.length) {
    pending.sort((left, right) => right.localeCompare(left));
    const portable = pending.pop();
    if (visited.has(portable)) continue;
    visited.add(portable);
    if (isDevelopmentOnlyPath(portable)) {
      throw new Error(`Runtime source still imports development-only code: ${portable}`);
    }
    const sourcePath = resolve(projectRoot, portable);
    const source = await readFile(sourcePath, "utf8").catch(() => null);
    if (source === null) throw new Error(`Required runtime source is missing: ${portable}`);
    await copyFile(portable);
    for (const reference of moduleImports(source)) {
      if (!reference.startsWith(".")) {
        throw new Error(`${portable} imports a non-local runtime module: ${reference}`);
      }
      const dependency = portablePath(relative(projectRoot, resolve(dirname(sourcePath), reference)));
      pending.push(assertReleasePath(dependency));
    }
  }
}

function localReference(reference) {
  return reference &&
    !reference.startsWith("data:") &&
    !reference.startsWith("http:") &&
    !reference.startsWith("https:") &&
    !reference.startsWith("#");
}

function referencesIn(relativePath, source) {
  const references = [];
  const extension = extname(relativePath);
  const pushMatches = (pattern, group = 1) => {
    for (const match of source.matchAll(pattern)) {
      if (localReference(match[group])) references.push(match[group].split(/[?#]/, 1)[0]);
    }
  };
  if (extension === ".html") {
    pushMatches(/(?:src|href)=["']([^"']+)["']/g);
  }
  if (extension === ".css") {
    pushMatches(/url\(\s*["']?([^"')]+)["']?\s*\)/g);
  }
  if (extension === ".js" || extension === ".mjs") {
    pushMatches(/from\s*["']([^"']+)["']/g);
    pushMatches(/import\s*\(\s*["']([^"']+)["']\s*\)/g);
    pushMatches(/import\s*["']([^"']+)["']/g);
    pushMatches(/fetch\(\s*["']([^"']+)["']/g);
    pushMatches(/["']((?:assets|audio)\/[^"']+)["']/g);
  }
  return references;
}

function resolveReference(relativeSource, reference) {
  const sourceDirectory = dirname(resolve(buildRoot, relativeSource));
  const documentRelativeRuntimePath = /^(?:assets|audio|data)\//.test(reference);
  const target = reference.startsWith("/") || documentRelativeRuntimePath ?
    resolve(buildRoot, reference.replace(/^[/\\]+/, "")) :
    resolve(sourceDirectory, reference);
  if (!within(buildRoot, target)) {
    throw new Error(`${relativeSource} references a path outside the release: ${reference}`);
  }
  return target;
}

async function validateRelease() {
  const releaseFiles = await listFiles(buildRoot);
  for (const file of releaseFiles) {
    const portable = portablePath(relative(buildRoot, file));
    if (isDevelopmentOnlyPath(portable)) {
      throw new Error(`Development-only output leaked into dist: ${portable}`);
    }
    const bytes = await readFile(file);
    if (ABSOLUTE_WINDOWS_PATH.test(bytes.toString("latin1"))) {
      throw new Error(`Absolute local Windows path found in release file: ${portable}`);
    }
    if (!TEXT_EXTENSIONS.has(extname(file))) continue;
    const source = bytes.toString("utf8");
    for (const reference of referencesIn(portable, source)) {
      const target = resolveReference(portable, reference);
      const targetPortable = portablePath(relative(buildRoot, target));
      if (isDevelopmentOnlyPath(targetPortable)) {
        throw new Error(`${portable} still depends on development-only content: ${reference}`);
      }
      if (!(await stat(target).catch(() => null))?.isFile()) {
        throw new Error(`${portable} references a missing release file: ${reference}`);
      }
    }
  }
  return releaseFiles.map((file) => portablePath(relative(buildRoot, file))).sort();
}

export async function buildRelease() {
  assertSafeReleaseRoot();
  buildRoot = stagingRoot;
  await rm(stagingRoot, { recursive: true, force: true });
  await mkdir(stagingRoot, { recursive: true });
  try {
    for (const path of RELEASE_ROOT_FILES) await copyRootRuntimeFile(path);
    for (const path of RELEASE_DATA_FILES) await copyFile(path);
    await copySourceGraph(RELEASE_SOURCE_ENTRIES);
    for (const path of RELEASE_RUNTIME_TREES) await copyRuntimeTree(path);

    const files = await validateRelease();
    await rm(releaseRoot, { recursive: true, force: true });
    await rename(stagingRoot, releaseRoot);
    return { directory: releaseRoot, files };
  } catch (error) {
    await rm(stagingRoot, { recursive: true, force: true });
    throw error;
  }
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  try {
    const result = await buildRelease();
    console.log(`Redirect Loop release built: ${result.directory}`);
    console.log(`${result.files.length} runtime files`);
  } catch (error) {
    console.error(`Release build failed: ${error.message}`);
    process.exitCode = 1;
  }
}
