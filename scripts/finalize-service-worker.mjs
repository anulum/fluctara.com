// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deterministic static-export service-worker finalization.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  LEGACY_MODULE_INTEGRITY_FILE, MODULE_INTEGRITY_FILE, VERIFIED_MODULES, WASM_ALIAS_DIR,
} from "./write-module-integrity.mjs";
import { INTERNAL_CSP_FILES } from "./generate-csp-hashes.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_PLACEHOLDER = "fluctara-shell-build-placeholder";
const PRECACHE_PLACEHOLDER = 'const PRECACHE_ASSETS = ["/offline.html"];';
const DIGESTS_PLACEHOLDER = 'const PRECACHE_DIGESTS = "";';
const MUTABLE_FILES = new Set([
  "sw.js", MODULE_INTEGRITY_FILE, LEGACY_MODULE_INTEGRITY_FILE, ...VERIFIED_MODULES,
]);

function walk(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    return entry.isDirectory() ? walk(root, path) : [path];
  });
}

function publicUrls(name) {
  const url = `/${name.split(sep).join("/")}`;
  if (name === "index.html") return ["/"];
  if (!name.endsWith(".html") || name === "offline.html" || name === "404.html") return [url];
  return [url.slice(0, -5)];
}

/** Rank a URL in the download: what every page needs, then the pages and their data, then the start page. */
function rank(url) {
  if (url === "/") return 2;
  return url.startsWith("/_next/static/") ? 0 : 1;
}

/**
 * List the exported URLs eligible for precaching. Mutable runtime module names
 * revalidate at the origin while their content-hashed copies can be cached.
 * The worker stores them in this order, so "/" at the end proves a whole copy.
 */
export function collectPrecacheAssets(root) {
  const urls = walk(root)
    .map((path) => relative(root, path))
    .filter((name) => !MUTABLE_FILES.has(name) && !INTERNAL_CSP_FILES.has(name) && !name.startsWith(`${WASM_ALIAS_DIR}${sep}`))
    .flatMap(publicUrls);
  return [...new Set(urls)].sort().sort((left, right) => rank(left) - rank(right));
}

function sourcePath(root, asset) {
  if (asset === "/") return join(root, "index.html");
  const clean = asset.replace(/^\//, "");
  return join(root, clean.includes(".") ? clean : `${clean}.html`);
}

function buildId(root, assets) {
  const digest = createHash("sha256");
  for (const asset of assets) {
    digest.update(asset);
    digest.update("\0");
    digest.update(readFileSync(sourcePath(root, asset)));
    digest.update("\0");
  }
  return digest.digest("hex").slice(0, 16);
}

/** Join the first six base64 characters of the SHA-256 of each file, by which the worker knows the files of this build. */
export function precacheDigests(root, assets) {
  return assets
    .map((asset) => createHash("sha256").update(readFileSync(sourcePath(root, asset))).digest("base64").slice(0, 6))
    .join("");
}

/**
 * Fill the exported worker's cache name, precache list and file digests from the build,
 * refusing a template without its placeholders.
 */
export function finalizeServiceWorker(root = join(projectRoot, "out")) {
  const workerPath = join(root, "sw.js");
  const source = readFileSync(workerPath, "utf8");
  if (![CACHE_PLACEHOLDER, PRECACHE_PLACEHOLDER, DIGESTS_PLACEHOLDER].every((text) => source.includes(text))) {
    throw new Error("service-worker template placeholders are missing");
  }

  const assets = collectPrecacheAssets(root);
  const id = buildId(root, assets);
  const cacheName = `fluctara-shell-${id}`;
  const manifest = `const PRECACHE_ASSETS = ${JSON.stringify(assets)};`;
  const finalized = source
    .replace(CACHE_PLACEHOLDER, cacheName)
    .replace(PRECACHE_PLACEHOLDER, manifest)
    .replace(DIGESTS_PLACEHOLDER, `const PRECACHE_DIGESTS = "${precacheDigests(root, assets)}";`);
  writeFileSync(workerPath, finalized);
  return {
    /** Build-specific Cache Storage identifier (`fluctara-shell-<buildId>`). */
    cacheName,
    /** Sixteen-hex-character SHA-256 prefix computed across precached URLs and bytes. */
    buildId: id,
    /** Number of exported asset URLs written into `PRECACHE_ASSETS`. */
    assets: assets.length,
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(finalizeServiceWorker(), null, 2)}\n`);
}
