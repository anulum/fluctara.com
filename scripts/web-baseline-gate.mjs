// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Fail-closed static export, supply, cache, and security budget gate.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { collectPrecacheAssets, precacheDigests } from "./finalize-service-worker.mjs";
import { INTERNAL_CSP_FILES, scriptSrcAllowsUnsafeInline, verifyCspArtifacts } from "./generate-csp-hashes.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Read the committed web baseline (budgets, routes and security headers). */
export function loadConfig() {
  return JSON.parse(readFileSync(join(projectRoot, "config", "web-baseline.json"), "utf8"));
}

function walk(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    return entry.isDirectory() ? walk(root, path) : [{ path, name: relative(root, path) }];
  });
}

function routeCandidates(root, urlPath) {
  const pathname = decodeURIComponent(urlPath.split(/[?#]/, 1)[0]);
  const route = pathname.replace(/^\/+/, "").replace(/\/+$/, "");
  if (route === "") return [join(root, "index.html")];
  if (extname(route)) return [join(root, route)];
  return [join(root, `${route}.html`), join(root, route, "index.html")];
}

function existsRoute(root, urlPath) {
  return routeCandidates(root, urlPath).some((candidate) => {
    try {
      return statSync(candidate).isFile();
    } catch {
      return false;
    }
  });
}

function referencedAssets(root, files) {
  const refs = new Set();
  const patterns = [
    /<script\b[^>]*\bsrc=["']([^"']+)["']/gi,
    /<link\b[^>]*\b(?:href)=["']([^"']+)["']/gi,
  ];
  for (const file of files.filter((item) => extname(item.name) === ".html")) {
    const html = readFileSync(file.path, "utf8");
    for (const pattern of patterns) {
      pattern.lastIndex = 0;
      for (let match = pattern.exec(html); match; match = pattern.exec(html)) {
        const ref = match[1];
        if (ref.startsWith("/") && !ref.startsWith("//")) refs.add(ref);
      }
    }
  }
  return [...refs].filter((ref) => !existsRoute(root, ref));
}

/** List every missing or weakened security header and content-security-policy directive in the baseline. */
export function validateSecurityPolicy(config) {
  const errors = [];
  const headers = config.securityHeaders ?? {};
  const requiredHeaders = [
    "Content-Security-Policy",
    "Strict-Transport-Security",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Cross-Origin-Opener-Policy",
    "Cross-Origin-Embedder-Policy",
    "Cross-Origin-Resource-Policy",
  ];
  for (const header of requiredHeaders) {
    if (!headers[header]) errors.push(`missing security header policy: ${header}`);
  }
  // Cross-origin isolation (owner decision 2026-12-03): COOP same-origin with COEP require-corp,
  // the only pair that also gives Safari SharedArrayBuffer. A weaker value is a regression.
  for (const [header, value] of [
    ["Cross-Origin-Opener-Policy", "same-origin"],
    ["Cross-Origin-Embedder-Policy", "require-corp"],
  ]) {
    if (headers[header] && headers[header] !== value) {
      errors.push(`${header} must be ${value}, not ${headers[header]}`);
    }
  }
  // Under require-corp the app may load a no-cors API resource only when the API names its
  // site; a missing or cross-origin policy on the API host is refused.
  const apiCorp = config.apiSecurityHeaders?.["Cross-Origin-Resource-Policy"];
  if (apiCorp !== "same-site" && apiCorp !== "same-origin") {
    errors.push(`API Cross-Origin-Resource-Policy must be same-site or same-origin, not ${apiCorp ?? "missing"}`);
  }
  const csp = headers["Content-Security-Policy"] ?? "";
  for (const directive of [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    "script-src-attr 'none'",
    "connect-src 'self' https://api.fluctara.com wss://api.fluctara.com",
    "trusted-types default nextjs#bundler",
    "require-trusted-types-for 'script'",
  ]) {
    if (!csp.includes(directive)) errors.push(`CSP missing directive: ${directive}`);
  }
  if (csp.includes("'unsafe-eval'")) errors.push("CSP must not permit unsafe-eval");
  if (scriptSrcAllowsUnsafeInline(csp)) errors.push("CSP script-src must not permit unsafe-inline");
  return errors;
}

/** Return the cache name, precache list and file digests a built service worker declares; fail when one is missing. */
export function parseServiceWorkerManifest(worker) {
  const cacheName = worker.match(/const CACHE_NAME = "([^"]+)";/)?.[1];
  const manifest = worker.match(/const PRECACHE_ASSETS = (\[[\s\S]*?\]);/)?.[1];
  const digests = worker.match(/const PRECACHE_DIGESTS = "([^"]+)";/)?.[1];
  if (![cacheName, manifest, digests].every(Boolean)) throw new Error("service-worker build manifest is missing");
  return {
    /** Build-specific Cache Storage identifier extracted from `CACHE_NAME`. */
    cacheName,
    /** Parsed `PRECACHE_ASSETS` URL array declared by the finalised worker. */
    assets: JSON.parse(manifest),
    /** Six characters of the SHA-256 of each of these files, in the same order. */
    digests,
  };
}

/** Name what would keep the worker from ever completing its copy: a wrong order or a digest of other bytes. */
function precacheErrors(root, { assets, digests }) {
  const errors = [];
  if (assets.at(-1) !== "/") errors.push("service-worker precache must end with the start page");
  if (digests !== precacheDigests(root, assets)) errors.push("service-worker digests differ from the exported files");
  return errors;
}

/**
 * Measure an exported build against the baseline: size budgets, the assets its HTML and
 * worker shell reference, and the worker's cache name and precache list.
 */
export function assessBuild(root = join(projectRoot, "out"), config = loadConfig()) {
  const files = walk(root).filter((file) => !INTERNAL_CSP_FILES.has(file.name));
  const sized = files.map((file) => ({ ...file, bytes: statSync(file.path).size }));
  const javascript = sized.filter((file) => extname(file.name) === ".js");
  const css = sized.filter((file) => extname(file.name) === ".css");
  const html = sized.filter((file) => extname(file.name) === ".html");
  const sum = (items) => items.reduce((total, item) => total + item.bytes, 0);
  const maximum = (items) => Math.max(0, ...items.map((item) => item.bytes));
  const metrics = {
    /** Total byte size across all exported files excluding internal CSP artefacts. */
    totalBytes: sum(sized),
    /** Total byte size across all exported `.js` assets. */
    javascriptBytes: sum(javascript),
    /** Total byte size across all exported `.css` assets. */
    cssBytes: sum(css),
    /** Byte size of the single largest exported `.js` asset. */
    largestJavascriptBytes: maximum(javascript),
    /** Byte size of the single largest exported `.html` route document. */
    routeHtmlBytes: maximum(html),
  };
  const errors = validateSecurityPolicy(config);
  for (const [metric, actual] of Object.entries(metrics)) {
    const limit = config.budgets[metric];
    if (actual > limit) errors.push(`${metric} ${actual} exceeds budget ${limit}`);
  }

  const missingRefs = referencedAssets(root, files);
  for (const ref of missingRefs) errors.push(`HTML references missing asset: ${ref}`);
  for (const asset of config.serviceWorker.shellAssets) {
    if (!existsRoute(root, asset)) errors.push(`service-worker shell asset missing: ${asset}`);
  }

  const workerPath = join(root, "sw.js");
  const worker = readFileSync(workerPath, "utf8");
  if (!worker.includes(`const CACHE_PREFIX = "${config.serviceWorker.cachePrefix}"`)) {
    errors.push("service-worker cache prefix differs from baseline policy");
  }
  let workerManifest = { cacheName: "", assets: [] };
  try {
    workerManifest = parseServiceWorkerManifest(worker);
    const escapedPrefix = config.serviceWorker.cachePrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (!new RegExp(`^${escapedPrefix}[a-f0-9]{16}$`).test(workerManifest.cacheName)) {
      errors.push("service-worker cache name is not build-specific");
    }
    const manifestAssets = new Set(workerManifest.assets);
    const expectedAssets = collectPrecacheAssets(root);
    const expectedAssetSet = new Set(expectedAssets);
    for (const asset of expectedAssets) {
      if (!manifestAssets.has(asset)) errors.push(`service-worker precache missing exported asset: ${asset}`);
    }
    for (const asset of manifestAssets) {
      if (!expectedAssetSet.has(asset)) errors.push(`service-worker precache references missing asset: ${asset}`);
    }
    if (manifestAssets.size !== workerManifest.assets.length) {
      errors.push("service-worker precache contains duplicate assets");
    }
    errors.push(...precacheErrors(root, workerManifest));
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  errors.push(...verifyCspArtifacts(root, config));
  if (errors.length) throw new Error(errors.join("\n"));
  return {
    /** Web baseline configuration schema version. */
    schema: config.schema,
    /** Measured byte totals and per-class maxima for the static export. */
    metrics,
    /** Configured byte-budget ceilings from `config/web-baseline.json`. */
    budgets: config.budgets,
    /** Exported file counts overall and by asset extension. */
    counts: {
      /** Total number of exported files excluding internal CSP artefacts. */
      files: sized.length,
      /** Number of exported `.html` documents. */
      html: html.length,
      /** Number of exported `.js` files. */
      javascript: javascript.length,
      /** Number of exported `.css` stylesheets. */
      css: css.length,
    },
    /** Per-asset inventories used for budget diagnostics. */
    assets: {
      /** Relative path and byte length for every exported `.js` file. */
      javascript: javascript.map(({ name, bytes }) => ({
        /** Export-relative path of the JavaScript file. */
        path: name,
        /** File size in bytes. */
        bytes,
      })),
    },
    /** Summary of structural, service-worker and security-header checks passed. */
    verified: {
      /** True once every root-relative `<script>` and `<link>` target exists in `out/`. */
      localAssetReferences: true,
      /** Verified service-worker cache identifier and precached URL count. */
      serviceWorkerShell: {
        /** Build-specific Cache Storage identifier embedded in `sw.js`. */
        cacheName: workerManifest.cacheName,
        /** Number of precached asset URLs embedded in `sw.js`. */
        precacheAssets: workerManifest.assets.length,
      },
      /** True once baseline security headers, COOP/COEP/CORP and CSP directives pass. */
      securityPolicy: true,
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.stdout.write(`${JSON.stringify(assessBuild(), null, 2)}\n`);
}
