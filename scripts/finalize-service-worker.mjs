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

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_PLACEHOLDER = "fluctara-shell-build-placeholder";
const PRECACHE_PLACEHOLDER = 'const PRECACHE_ASSETS = ["/offline.html"];';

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

/** List, sorted and without duplicates, the public URLs of every exported file except the worker itself. */
export function collectPrecacheAssets(root) {
  const urls = walk(root)
    .map((path) => relative(root, path))
    .filter((name) => name !== "sw.js")
    .flatMap(publicUrls);
  return [...new Set(urls)].sort();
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

/** Fill the exported worker's cache name and precache list from the build, refusing a template without its placeholders. */
export function finalizeServiceWorker(root = join(projectRoot, "out")) {
  const workerPath = join(root, "sw.js");
  const source = readFileSync(workerPath, "utf8");
  if (!source.includes(CACHE_PLACEHOLDER) || !source.includes(PRECACHE_PLACEHOLDER)) {
    throw new Error("service-worker template placeholders are missing");
  }

  const assets = collectPrecacheAssets(root);
  const id = buildId(root, assets);
  const cacheName = `fluctara-shell-${id}`;
  const manifest = `const PRECACHE_ASSETS = ${JSON.stringify(assets)};`;
  const finalized = source
    .replace(CACHE_PLACEHOLDER, cacheName)
    .replace(PRECACHE_PLACEHOLDER, manifest);
  writeFileSync(workerPath, finalized);
  return { cacheName, buildId: id, assets: assets.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(finalizeServiceWorker(), null, 2)}\n`);
}
