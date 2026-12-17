// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-module digest manifest and immutable content-hashed runtime assets

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Logical file name of the main-thread WebAssembly runtime. */
export const WASM_MODULE = "fluctara_wasm_bg.wasm";

/** Logical file name of the slim AudioWorklet closed-loop WebAssembly runtime. */
export const WORKLET_WASM_MODULE = "fluctara_worklet_wasm_bg.wasm";

/** Export directory with the current hashed WASM filename for the legacy route. */
export const WASM_ALIAS_DIR = "runtime-wasm-current";

/** Runtime modules the app verifies before it compiles or registers them (src/lib/module-integrity.ts). */
export const VERIFIED_MODULES = [
  WASM_MODULE,
  WORKLET_WASM_MODULE,
  "ambient-worklet.js",
  "breath-mic-worklet.js",
  "closedloop-worklet.js",
  "loopback-worklet.js",
  "noise-worklet.js",
  "tactile-dose-worklet.js",
  "tonal-worklet.js",
  "vagal-worklet.js",
  "vocal-biofeedback-worklet.js",
];

/** Production public directory prefix for immutable content-hashed worklet modules (`/_next/static/*`). */
export const IMMUTABLE_WORKLET_PREFIX = "/_next/static/worklets/";

/** Development-only public directory prefix avoiding Next.js's reserved `public/_next` folder conflict. */
export const DEV_IMMUTABLE_WORKLET_PREFIX = "/worklets-dev/";

/** File name of the runtime manifest used by the current application. */
export const MODULE_INTEGRITY_FILE = "runtime-module-integrity.json";

/** Manifest path and shape consumed by application bundles published before hashed WASM. */
export const LEGACY_MODULE_INTEGRITY_FILE = "module-integrity.json";

/** Manifest schema; the app refuses any other. */
export const MODULE_INTEGRITY_SCHEMA = "fluctara.module-integrity.v2";
const LEGACY_MODULE_INTEGRITY_SCHEMA = "fluctara.module-integrity.v1";

/**
 * Derive the immutable content-addressed URL for a runtime module.
 * @param {string} modulePath Logical root-relative path such as `/closedloop-worklet.js`.
 * @param {string} sha256Hex Full 64-character lower-case SHA-256 hex digest.
 * @param {string} [prefix] Public URL directory prefix (production or development).
 * @returns {string} Immutable content-hashed URL under `prefix`.
 */
export function immutableModulePath(modulePath, sha256Hex, prefix = IMMUTABLE_WORKLET_PREFIX) {
  const extension = modulePath.lastIndexOf(".");
  const stem = modulePath.slice(1, extension);
  return `${prefix}${stem}.${sha256Hex.slice(0, 16)}${modulePath.slice(extension)}`;
}

/**
 * @typedef {object} RuntimeIntegrityManifest Integrity record for the published runtime modules.
 * @property {string} schema Manifest schema discriminator.
 * @property {string} build First 16 hex digits of the digest binding both path maps.
 * @property {Record<string, string>} modules Digest for each verified module path.
 * @property {Record<string, string>} immutable Content-addressed URL for each packaged runtime module.
 */

/**
 * Digest every verified module under `root` and return the manifest (without writing files).
 * @param {string} root Directory holding the modules (the static export `out`, or `public` for `next dev`).
 * @param {{ dev?: boolean }} [options] When `dev` is true, bind immutable URLs under `/worklets-dev/`.
 * @returns {RuntimeIntegrityManifest} Digests and immutable URLs for the runtime build.
 * @throws {Error} When a module is missing, a directory or a symbolic link.
 */
export function moduleIntegrityManifest(root, options = {}) {
  const prefix = options.dev ? DEV_IMMUTABLE_WORKLET_PREFIX : IMMUTABLE_WORKLET_PREFIX;
  const modules = {};
  const immutable = {};
  for (const name of VERIFIED_MODULES) {
    const path = join(root, name);
    if (!lstatSync(path).isFile()) throw new Error(`Runtime module is not a regular file: ${name}`);
    const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
    const modulePath = `/${name}`;
    modules[modulePath] = digest;
    immutable[modulePath] = immutableModulePath(modulePath, digest, prefix);
  }
  return bindManifest(modules, immutable);
}

/**
 * @param {Record<string, string>} modules Per-module digests.
 * @param {Record<string, string>} immutable Immutable URLs supported by the client manifest.
 * @param {string} [schema] Manifest schema accepted by this client generation.
 * @returns {RuntimeIntegrityManifest} Manifest with a build ID binding both maps.
 */
function bindManifest(modules, immutable, schema = MODULE_INTEGRITY_SCHEMA) {
  const build = createHash("sha256")
    .update(JSON.stringify({ modules, immutable }))
    .digest("hex")
    .slice(0, 16);
  return { schema, build, modules, immutable };
}

/**
 * Remove development-only generated integrity artifacts (the hashed copies and both manifests)
 * from `root` so a subsequent `next build` exports cleanly with zero development leftovers.
 * @param {string} root Development `public` directory.
 */
export function cleanDevModuleIntegrity(root) {
  rmSync(join(root, DEV_IMMUTABLE_WORKLET_PREFIX.slice(1)), { recursive: true, force: true });
  rmSync(join(root, MODULE_INTEGRITY_FILE), { force: true });
  rmSync(join(root, LEGACY_MODULE_INTEGRITY_FILE), { force: true });
}

/**
 * Write the immutable runtime modules and both manifest versions into `root`.
 * Production builds move every module to its content-hashed URL under `_next/static/worklets/`,
 * so the export ships each module once: the app registers modules only through
 * `verifyRuntimeModule`, which returns the immutable URL. Development (`--dev`) copies them under
 * `worklets-dev/`, keeping the `public` sources, to avoid Next.js's reserved `public/_next` folder.
 * @param {string} root Directory holding the modules.
 * @param {{ dev?: boolean }} [options] Set `dev: true` for `next dev` preparation against `public`.
 * @returns {RuntimeIntegrityManifest} The manifest written.
 */
export function writeModuleIntegrity(root, options = {}) {
  if (options.dev) {
    cleanDevModuleIntegrity(root);
  }
  const manifest = moduleIntegrityManifest(root, options);
  for (const [modulePath, immutablePath] of Object.entries(manifest.immutable)) {
    const srcPath = join(root, modulePath.slice(1));
    const dstPath = join(root, immutablePath.slice(1));
    mkdirSync(dirname(dstPath), { recursive: true });
    if (!options.dev && modulePath === `/${WASM_MODULE}`) {
      // The export carries one main-thread WASM binary. This directory is outside the
      // inherited static assets and names only this release's legacy target.
      const aliasDir = join(root, WASM_ALIAS_DIR);
      mkdirSync(aliasDir);
      renameSync(srcPath, dstPath);
      writeFileSync(join(aliasDir, basename(dstPath)), "");
    } else if (!options.dev) {
      // The slim worklet binary and every AudioWorklet module are fetched only through their
      // immutable content-hashed URLs; a second root copy would ship the same bytes twice.
      renameSync(srcPath, dstPath);
    } else {
      writeFileSync(dstPath, readFileSync(srcPath));
    }
  }
  writeFileSync(join(root, MODULE_INTEGRITY_FILE), `${JSON.stringify(manifest, null, 2)}\n`);

  // Existing bundles expect immutable URLs for worklets only, and older workers
  // can still return their cached response from this legacy path.
  const legacyUrls = Object.fromEntries(
    Object.entries(manifest.immutable).filter(([path]) => path.endsWith(".js")),
  );
  const legacy = bindManifest(manifest.modules, legacyUrls, LEGACY_MODULE_INTEGRITY_SCHEMA);
  writeFileSync(join(root, LEGACY_MODULE_INTEGRITY_FILE), `${JSON.stringify(legacy, null, 2)}\n`);
  return manifest;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const dev = args.includes("--dev");
  const cleanDev = args.includes("--clean-dev");
  const targetArg = args.find((arg) => !arg.startsWith("--"));
  const root = resolve(targetArg ?? (dev || cleanDev ? "public" : "out"));
  if (cleanDev) {
    cleanDevModuleIntegrity(root);
    process.stdout.write(`${JSON.stringify({ cleaned: true })}\n`);
  } else {
    const manifest = writeModuleIntegrity(root, { dev });
    process.stdout.write(
      `${JSON.stringify({ build: manifest.build, modules: Object.keys(manifest.modules).length })}\n`,
    );
  }
}
