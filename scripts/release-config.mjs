export const RELEASE_DIRECTORY = "dist";

// This is the release allowlist. Add a path here only when the ordinary game
// loads it. Development fixtures and asset-production sources deliberately do
// not have a wildcard route into dist/.
export const RELEASE_ROOT_FILES = Object.freeze([
  "index.html",
  "styles.css"
]);

export const RELEASE_DATA_FILES = Object.freeze([
  "data/demo-scene.json",
  "data/placement.json",
  "data/economy.json",
  "data/production.json",
  "data/logistics.json",
  "data/foundry.json",
  "data/trade.json",
  "data/research.json",
  "data/warnings.json",
  "data/finale.json"
]);

export const RELEASE_SOURCE_ENTRIES = Object.freeze([
  "src/main.js"
]);

export const RELEASE_RUNTIME_TREES = Object.freeze([
  Object.freeze({ path: "assets/visual", extensions: Object.freeze([".png"]) }),
  Object.freeze({ path: "audio/music", extensions: Object.freeze([".wav"]) }),
  Object.freeze({ path: "audio/sfx", extensions: Object.freeze([".wav"]) })
]);

export const DEVELOPMENT_ONLY_PATHS = Object.freeze([
  /^src\/review(?:\/|$)/,
  /^src\/development(?:\/|$)/,
  /^src\/input\/.*-review-input\.js$/,
  /^src\/simulation\/.*-review\.js$/,
  /^src\/.*\.md$/,
  /^data\/.*-review\.json$/,
  /^assets\/visual\/generated(?:\/|$)/,
  /^assets\/prompts(?:\/|$)/,
  /^audio\/prompts(?:\/|$)/,
  /^(?:screenshots|outputs|work|tests|references)(?:\/|$)/,
  /^scripts\/(?:extract|generate|render|verify|capture)[^/]*\.(?:js|cjs|mjs|py)$/,
  /^scripts\/__pycache__(?:\/|$)/
]);

export function portablePath(path) {
  return path.replaceAll("\\", "/").replace(/^\.\//, "");
}

export function isDevelopmentOnlyPath(path) {
  const portable = portablePath(path);
  return DEVELOPMENT_ONLY_PATHS.some((pattern) => pattern.test(portable));
}

export function assertReleasePath(path) {
  const portable = portablePath(path);
  if (!portable || portable.startsWith("/") || /^[A-Za-z]:\//.test(portable) ||
      portable.startsWith("../") || portable.includes("/../")) {
    throw new Error(`Release path escapes the project: ${path}`);
  }
  if (isDevelopmentOnlyPath(portable)) {
    throw new Error(`Development-only path is not allowed in the release: ${portable}`);
  }
  return portable;
}
