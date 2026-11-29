// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-module digest manifest and immutable content-hashed worklet assets

import { createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** Runtime modules the app verifies before it compiles or registers them (src/lib/module-integrity.ts). */
export const VERIFIED_MODULES = [
  "fluctara_wasm_bg.wasm",
  "ambient-worklet.js",
  "breath-mic-worklet.js",
  "closedloop-worklet.js",
  "loopback-worklet.js",
  "noise-worklet.js",
  "tonal-worklet.js",
  "vagal-worklet.js",
];

/** Production public directory prefix for immutable content-hashed worklet modules (`/_next/static/*`). */
export const IMMUTABLE_WORKLET_PREFIX = "/_next/static/worklets/";

/** Development-only public directory prefix avoiding Next.js's reserved `public/_next` folder conflict. */
export const DEV_IMMUTABLE_WORKLET_PREFIX = "/worklets-dev/";

/** File name of the manifest, served at `/module-integrity.json`. */
export const MODULE_INTEGRITY_FILE = "module-integrity.json";

/** Manifest schema; the app refuses any other. */
export const MODULE_INTEGRITY_SCHEMA = "fluctara.module-integrity.v1";

/**
 * Derive the immutable content-addressed URL for a JavaScript AudioWorklet module.
 * @param {string} modulePath Logical root-relative path such as `/closedloop-worklet.js`.
 * @param {string} sha256Hex Full 64-character lower-case SHA-256 hex digest.
 * @param {string} [prefix] Public URL directory prefix (production or development).
 * @returns {string} Immutable content-hashed URL under `prefix`.
 */
export function immutableWorkletPath(modulePath, sha256Hex, prefix = IMMUTABLE_WORKLET_PREFIX) {
  const stem = modulePath.replace(/^\//, "").replace(/\.js$/, "");
  return `${prefix}${stem}.${sha256Hex.slice(0, 16)}.js`;
}

/**
 * @typedef {object} RuntimeIntegrityManifest Integrity record for the published runtime modules.
 * @property {string} schema Manifest schema discriminator.
 * @property {string} build First 16 hex digits of the digest binding both path maps.
 * @property {Record<string, string>} modules Digest for each verified module path.
 * @property {Record<string, string>} immutable Content-addressed URL for each packaged worklet.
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
    if (name.endsWith(".js")) {
      immutable[modulePath] = immutableWorkletPath(modulePath, digest, prefix);
    }
  }
  const build = createHash("sha256")
    .update(JSON.stringify({ modules, immutable }))
    .digest("hex")
    .slice(0, 16);
  return { schema: MODULE_INTEGRITY_SCHEMA, build, modules, immutable };
}

/**
 * Remove development-only generated integrity artifacts (`worklets-dev/` and `module-integrity.json`)
 * from `root` so a subsequent `next build` exports cleanly with zero development leftovers.
 * @param {string} root Development `public` directory.
 */
export function cleanDevModuleIntegrity(root) {
  rmSync(join(root, DEV_IMMUTABLE_WORKLET_PREFIX.slice(1)), { recursive: true, force: true });
  rmSync(join(root, MODULE_INTEGRITY_FILE), { force: true });
}

/**
 * Write immutable content-hashed worklet copies and `module-integrity.json` into `root`.
 * Production builds write under `_next/static/worklets/`; development (`--dev`) writes under
 * `worklets-dev/` to avoid Next.js's reserved `public/_next` folder conflict.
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
    const srcBytes = readFileSync(join(root, modulePath.slice(1)));
    const dstPath = join(root, immutablePath.slice(1));
    mkdirSync(dirname(dstPath), { recursive: true });
    writeFileSync(dstPath, srcBytes);
  }
  writeFileSync(join(root, MODULE_INTEGRITY_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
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
