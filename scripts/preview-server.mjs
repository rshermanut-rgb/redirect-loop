import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, normalize, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { RELEASE_DIRECTORY } from "./release-config.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultRoot = resolve(projectRoot, RELEASE_DIRECTORY);
const contentTypes = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".wav": "audio/wav"
};

function within(root, candidate) {
  const path = relative(root, candidate);
  return path === "" || (!path.startsWith(`..${sep}`) && path !== ".." && !path.includes(`${sep}..${sep}`));
}

function requestedFile(root, requestUrl) {
  const requested = decodeURIComponent((requestUrl || "/").split("?", 1)[0]);
  const relativePath = requested === "/" ? "index.html" : requested.replace(/^[/\\]+/, "");
  const file = resolve(root, normalize(relativePath));
  return within(root, file) ? file : null;
}

export function createPreviewServer({ root = defaultRoot } = {}) {
  const resolvedRoot = resolve(root);
  if (!existsSync(resolvedRoot) || !statSync(resolvedRoot).isDirectory()) {
    throw new Error(`Release directory does not exist. Run npm run build first: ${resolvedRoot}`);
  }
  return createServer((request, response) => {
    let file;
    try {
      file = requestedFile(resolvedRoot, request.url);
    } catch {
      file = null;
    }
    if (!file || !existsSync(file) || statSync(file).isDirectory()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Cache-Control": "no-store",
      "Content-Type": contentTypes[extname(file)] || "application/octet-stream",
      "X-Content-Type-Options": "nosniff"
    });
    createReadStream(file).pipe(response);
  });
}

const invokedDirectly = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  const requestedPort = process.env.PREVIEW_PORT ?? process.env.PORT ?? "4174";
  const port = Number(requestedPort);
  const host = process.env.HOST || "127.0.0.1";
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error(`Invalid preview port: ${requestedPort}`);
  }
  const server = createPreviewServer();
  server.listen(port, host, () => {
    const address = server.address();
    console.log(`Redirect Loop release preview: http://${host}:${address.port}`);
  });
}
