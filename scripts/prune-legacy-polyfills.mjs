// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Remove Next's nomodule-only bundle from the modern-browser export.

import { lstatSync, readdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function filesUnder(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Export contains a symlink: ${relative(root, path)}`);
    return entry.isDirectory() ? filesUnder(root, path) : [path];
  });
}

/**
 * @typedef {object} PruneResult Result of removing a verified nomodule-only asset.
 * @property {string} asset Root-relative URL of the removed hashed bundle.
 * @property {number} removedBytes Script-tag and bundle bytes removed before SW finalization.
 * @property {number} htmlFiles Number of HTML pages with the verified tag removed.
 */

/**
 * Remove only the exact Next.js nomodule script and its otherwise unused bundle.
 * Preflight every reference before changing the export; a changed Next.js output
 * shape must fail the build instead of silently discarding an active dependency.
 * @param {string} root Completed Next.js static export, before SW finalization.
 * @returns {PruneResult} Export reduction and affected page count.
 */
export function pruneLegacyPolyfills(root) {
  const files = filesUnder(root);
  const assets = files.filter((path) => /^polyfills-[0-9a-f]{16}\.js$/.test(basename(path)));
  if (assets.length !== 1) throw new Error(`Expected exactly one hashed nomodule polyfill, found ${assets.length}`);
  const asset = assets[0];
  const assetUrl = `/${relative(root, asset).replaceAll("\\", "/")}`;
  if (!/^\/_next\/static\/chunks\/polyfills-[0-9a-f]{16}\.js$/.test(assetUrl)) {
    throw new Error(`Unexpected nomodule polyfill location: ${assetUrl}`);
  }
  if (!lstatSync(asset).isFile()) throw new Error("Nomodule polyfill is not a regular file");
  const tag = `<script src="${assetUrl}" noModule=""></script>`;
  const replacements = [];
  for (const path of files) {
    if (path === asset) continue;
    const content = readFileSync(path);
    if (!content.includes(assetUrl)) continue;
    if (!path.endsWith(".html")) throw new Error(`Non-HTML asset references nomodule polyfill: ${relative(root, path)}`);
    const html = content.toString("utf8");
    if (html.split(tag).length !== 2 || html.split(assetUrl).length !== 2) {
      throw new Error(`Unexpected nomodule script reference: ${relative(root, path)}`);
    }
    replacements.push({ path, html: html.replace(tag, "") });
  }
  if (replacements.length === 0) throw new Error("No HTML page references the nomodule polyfill");
  const removedBytes = lstatSync(asset).size + replacements.length * Buffer.byteLength(tag);
  for (const { path, html } of replacements) writeFileSync(path, html);
  unlinkSync(asset);
  return { asset: assetUrl, removedBytes, htmlFiles: replacements.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(pruneLegacyPolyfills(resolve(process.argv[2] ?? "out")))}\n`);
}
