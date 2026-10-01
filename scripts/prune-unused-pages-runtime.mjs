// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exclude unreferenced Pages bootstrap from the App Router export

import { lstatSync, readdirSync, readFileSync, unlinkSync } from "node:fs";
import { basename, join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

function filesUnder(root, current = root) {
  return readdirSync(current, { withFileTypes: true }).flatMap((entry) => {
    const path = join(current, entry.name);
    if (entry.isDirectory()) return filesUnder(root, path);
    if (!entry.isFile()) throw new Error(`Export contains a non-file: ${relative(root, path)}`);
    return [path];
  });
}

/**
 * @typedef {object} RemovedRuntimeAsset A bundle excluded from the static App Router release.
 * @property {string} asset Root-relative URL of the removed Pages Router runtime bundle.
 * @property {number} removedBytes Exact byte length removed from the release.
 */

/**
 * Remove the two unused Pages Router bootstrap chunks from a real static build.
 * The App Router entry, empty Pages app, static error pages, lazy-load manifest
 * and every exported file must agree that neither chunk can be requested. Check
 * filenames and content hashes separately to detect split Webpack URL mappings.
 * All checks finish before any removal; call before service-worker finalisation.
 * @param {string} root Next.js static export directory.
 * @param {string} buildRoot Corresponding Next.js build directory with manifests.
 * @returns {RemovedRuntimeAsset[]} Exact removed bundles.
 */
export function pruneUnusedPagesRuntime(root, buildRoot) {
  const build = JSON.parse(readFileSync(join(buildRoot, "build-manifest.json"), "utf8"));
  if (!Array.isArray(build?.rootMainFiles) || !build.rootMainFiles.some((path) =>
    typeof path === "string" && /^static\/chunks\/main-app-[0-9a-f]{16}\.js$/.test(path))) {
    throw new Error("Build does not declare the App Router bootstrap");
  }
  const pages = Object.entries(build.pages ?? {});
  if (pages.length !== 1 || pages[0][0] !== "/_app" ||
    !Array.isArray(pages[0][1]) || pages[0][1].length !== 0) {
    throw new Error("Build declares an active Pages Router application");
  }
  const errorPages = JSON.parse(readFileSync(join(buildRoot, "server/pages-manifest.json"), "utf8"));
  if (Object.entries(errorPages).some(([route, file]) =>
    !["/404", "/500"].includes(route) || file !== `pages${route}.html`)) {
    throw new Error("Build declares a Pages Router page instead of static error HTML");
  }
  const lazy = JSON.parse(readFileSync(join(buildRoot, "react-loadable-manifest.json"), "utf8"));
  const files = filesUnder(root);
  const assets = files.filter((path) => /^(?:framework|main)-[0-9a-f]{16}\.js$/.test(basename(path)));
  if (assets.length !== 2 || new Set(assets.map((path) => basename(path).split("-")[0])).size !== 2) {
    throw new Error("Expected one framework and one Pages bootstrap chunk");
  }
  const manifest = Buffer.from(JSON.stringify([build, errorPages, lazy]));
  const outputs = assets.map((path) => {
    const asset = `/${relative(root, path).replaceAll("\\", "/")}`;
    if (!/^\/_next\/static\/chunks\/(?:framework|main)-[0-9a-f]{16}\.js$/.test(asset)) {
      throw new Error("Unused Pages candidate is outside the Next.js chunk directory");
    }
    const tokens = [basename(path), basename(path).split("-")[1].slice(0, -3)];
    if (tokens.some((token) => manifest.includes(token))) {
      throw new Error(`Build manifest references Pages candidate: ${asset}`);
    }
    for (const other of files) {
      if (assets.includes(other)) continue;
      const content = readFileSync(other);
      if (tokens.some((token) => content.includes(token))) {
        throw new Error(`Export references Pages candidate: ${relative(root, other)}`);
      }
    }
    return { path, asset, removedBytes: lstatSync(path).size };
  });
  for (const output of outputs) unlinkSync(output.path);
  return outputs.map(({ asset, removedBytes }) => ({ asset, removedBytes }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(pruneUnusedPagesRuntime(resolve(process.argv[2] ?? "out"), resolve(process.argv[3] ?? ".next")))}\n`);
}
