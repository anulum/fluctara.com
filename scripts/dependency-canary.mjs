// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Resolve and test the newest dependencies within the declared major versions
//
//   node scripts/dependency-canary.mjs resolve   widen every pin to its major and update
//   node scripts/dependency-canary.mjs test      run the unit tests that need no backend
//
// The scheduled canary runs both in a disposable checkout. Newer major versions are listed
// by `pnpm outdated` in the same job; they are adopted by review, not by this canary.

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { startsBackend } from "../tests/starts-backend.ts";

/** Allow every exactly pinned dependency to move within its major version. */
export function widen(manifest) {
  const result = structuredClone(manifest);
  for (const group of ["dependencies", "devDependencies"]) {
    for (const [name, range] of Object.entries(result[group] ?? {})) {
      if (/^\d+\.\d+\.\d+$/.test(range)) result[group][name] = `^${range}`;
    }
  }
  return result;
}

/**
 * List the unit tests that start no real backend, which the canary does not have.
 *
 * The files are named one by one because Vitest does not apply `--exclude` from the
 * command line to the projects of its configuration.
 */
export function plainTests(root) {
  return ["scripts", "src", "tests"]
    .filter((directory) => existsSync(join(root, directory)))
    .flatMap((directory) => readdirSync(join(root, directory), { recursive: true }).map((name) => join(directory, name)))
    .filter((name) => /(?<!\.browser)\.test\.(?:tsx?|mjs)$/.test(name))
    .filter((name) => !startsBackend(readFileSync(join(root, name), "utf8")))
    .sort();
}

/** Run one mode and return its exit code. */
export function main([mode], { root = process.cwd(), run = spawnSync } = {}) {
  const command = (name, args) => run(name, args, { cwd: root, stdio: "inherit" }).status ?? 1;
  if (mode === "resolve") {
    const path = join(root, "package.json");
    writeFileSync(path, `${JSON.stringify(widen(JSON.parse(readFileSync(path, "utf8"))), null, 2)}\n`);
    return command("pnpm", ["update"]);
  }
  if (mode === "test") {
    return command("pnpm", ["exec", "vitest", "run", "--project", "jsdom", ...plainTests(root)]);
  }
  console.error("usage: dependency-canary.mjs resolve|test");
  return 2;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
