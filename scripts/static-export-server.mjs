// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Production-like static export server for deterministic web gates.

import { createReadStream, existsSync, globSync, readFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { pipeline } from "node:stream";
import { createGzip } from "node:zlib";
import {
  IMMUTABLE_WORKLET_PREFIX, LEGACY_MODULE_INTEGRITY_FILE, MODULE_INTEGRITY_FILE,
  VERIFIED_MODULES, WASM_ALIAS_DIR, WASM_MODULE,
} from "./write-module-integrity.mjs";
import { CSP_MANIFEST_FILE, INTERNAL_CSP_FILES } from "./generate-csp-hashes.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultRoot = join(projectRoot, "out");
const defaultPolicy = JSON.parse(
  readFileSync(join(projectRoot, "config", "web-baseline.json"), "utf8"),
);

const mutableRuntimePaths = new Set(
  [LEGACY_MODULE_INTEGRITY_FILE, MODULE_INTEGRITY_FILE, ...VERIFIED_MODULES].map((name) => `/${name}`),
);

const MIME = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".map", "application/json; charset=utf-8"],
  [".png", "image/png"],
  [".svg", "image/svg+xml"],
  [".txt", "text/plain; charset=utf-8"],
  [".wasm", "application/wasm"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);

function parseArgs(argv) {
  const values = { host: "127.0.0.1", port: 3100, root: defaultRoot };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    if (flag === "--host") values.host = argv[++index];
    else if (flag === "--port") values.port = Number(argv[++index]);
    else if (flag === "--root") values.root = resolve(argv[++index]);
    else if (flag === "--https") values.https = true;
    else throw new Error(`Unknown option: ${flag}`);
  }
  if (!Number.isInteger(values.port) || values.port < 1 || values.port > 65535) {
    throw new Error("--port must be an integer from 1 through 65535");
  }
  if (values.https && values.host !== "127.0.0.1") {
    throw new Error("--https is restricted to 127.0.0.1");
  }
  return values;
}

function safeCandidates(root, requestPath) {
  const decoded = decodeURIComponent(requestPath);
  if (decoded.includes("\0") || decoded.split("/").includes("..") || decoded.startsWith(`/${WASM_ALIAS_DIR}/`)) return [];
  const segments = decoded.split("/").filter(Boolean);
  if (segments.some((part) => INTERNAL_CSP_FILES.has(part))) return [];
  const route = decoded.replace(/^\/+/, "").replace(/\/+$/, "");
  const names = route === ""
    ? ["index.html"]
    : extname(route)
      ? [route]
      : [`${route}.html`, join(route, "index.html")];
  return names
    .map((name) => resolve(root, name))
    .filter((candidate) => candidate.startsWith(join(root, sep)));
}

function locate(root, requestPath) {
  for (const candidate of safeCandidates(root, requestPath)) {
    try {
      if (statSync(candidate).isFile()) return candidate;
    } catch {
      // A missing candidate is expected while resolving clean route URLs.
    }
  }
  return null;
}

/** Resolve the old WASM route from this export's current-alias marker. */
function locateWasmAlias(root) {
  const [marker] = globSync(`${WASM_ALIAS_DIR}/fluctara_wasm_bg.*.wasm`, { cwd: root });
  return marker ? locate(root, IMMUTABLE_WORKLET_PREFIX + basename(marker)) : null;
}

function cacheControl(policy, file, requestPath) {
  if (requestPath === "/sw.js") return policy.cacheControl.serviceWorker;
  if (extname(file) === ".html" || mutableRuntimePaths.has(requestPath)) return policy.cacheControl.html;
  if (requestPath.startsWith("/_next/static/")) return policy.cacheControl.immutableAssets;
  return policy.cacheControl.otherAssets;
}

/** Map each exported HTML file to its route CSP header from the release's CSP manifest, if any. */
function loadRouteCspMap(absoluteRoot) {
  const manifestPath = join(absoluteRoot, CSP_MANIFEST_FILE);
  if (!existsSync(manifestPath)) return new Map();
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  return new Map(Object.entries(manifest.routes).map(([rel, entry]) => [rel, entry.header]));
}

/** Generate a one-day loopback identity in memory for the local browser suite. */
function loopbackServer(listener) {
  const pem = execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1",
    "-keyout", "-", "-out", "-",
  ], { stdio: ["ignore", "pipe", "pipe"] });
  return createHttpsServer({ key: pem, cert: pem }, listener);
}

/** Serve public export files with cache/security headers and negotiated static text gzip. */
export function createStaticServer({ root = defaultRoot, policy = defaultPolicy, https = false } = {}) {
  const absoluteRoot = isAbsolute(root) ? root : resolve(root);
  const routeCspMap = loadRouteCspMap(absoluteRoot);
  const serve = https ? loopbackServer : createServer;
  return serve((request, response) => {
    let pathname;
    try {
      pathname = new URL(request.url, "http://static.invalid").pathname;
    } catch {
      response.writeHead(400, { "Cache-Control": "no-store" });
      response.end("Bad request");
      return;
    }

    let file;
    try {
      file = locate(absoluteRoot, pathname);
      if (!file && pathname === `/${WASM_MODULE}`) file = locateWasmAlias(absoluteRoot);
    } catch {
      response.writeHead(400, { "Cache-Control": "no-store" });
      response.end("Bad request");
      return;
    }
    if (!file) {
      response.writeHead(404, {
        ...policy.securityHeaders,
        "Cache-Control": "no-store",
        "Content-Type": "text/plain; charset=utf-8",
      });
      response.end("Not found");
      return;
    }

    const size = statSync(file).size;
    const relFile = relative(absoluteRoot, file).split(sep).join("/");
    const routeCsp = routeCspMap.get(relFile);
    const headers = {
      ...policy.securityHeaders,
      ...(routeCsp ? { "Content-Security-Policy": routeCsp } : {}),
      "Cache-Control": cacheControl(policy, file, pathname),
      "Content-Length": String(size),
      "Content-Type": MIME.get(extname(file).toLowerCase()) ?? "application/octet-stream",
    };
    // Compress public static text only; already compressed media stays byte-for-byte.
    const compressible = size >= 1024 && /^(?:text\/|application\/(?:json|manifest\+json)|image\/svg\+xml)/.test(headers["Content-Type"]);
    if (compressible) headers.Vary = "Accept-Encoding";
    const gzip = compressible && (request.headers["accept-encoding"] ?? "").split(",").some(
      (value) => /^gzip\s*(?:;\s*q=(?:0\.\d*[1-9]\d*|1(?:\.0*)?))?$/i.test(value.trim()),
    );
    if (gzip) {
      headers["Content-Encoding"] = "gzip";
      delete headers["Content-Length"];
    }
    if (pathname === "/sw.js") headers["Service-Worker-Allowed"] = "/";
    response.writeHead(200, headers);
    if (request.method === "HEAD") response.end();
    else {
      const source = createReadStream(file);
      const streams = gzip ? [source, createGzip({ level: 6 }), response] : [source, response];
      // pipeline destroys every stream on disconnect or read failure.
      pipeline(streams, () => {});
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const options = parseArgs(process.argv.slice(2));
  const server = createStaticServer(options);
  process.once("SIGTERM", () => server.close());
  server.listen(options.port, options.host, () => {
    process.stdout.write(
      `Fluctara static export listening on ${options.https ? "https" : "http"}://${options.host}:${options.port} from ${relative(projectRoot, options.root)}\n`,
    );
  });
}
