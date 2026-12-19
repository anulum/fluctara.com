// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Run every coverage suite and report every failure
//
// `test:cov` used to chain its suites with `&&`, so the first failing suite hid
// all later ones: on hosted CI the Studio export, experience and timeline suites
// did not run for weeks while the job was red for an unrelated reason. This runner
// starts each named package script in order, keeps going after a failure and
// exits non-zero when any suite failed, naming every one. Suites stay sequential
// because several of them start a backend on a fixed local port. A suite ended by
// SIGINT or SIGTERM stops the run, since an operator or the CI deadline asked for it.

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const STOPPING_SIGNALS = new Set(["SIGINT", "SIGTERM"]);

/**
 * @typedef {object} SuiteResult Outcome of one suite run.
 * @property {string} name Package script that was run.
 * @property {number | null} status Exit status, or null when a signal or launch error ended it.
 * @property {string | null} signal Terminating signal, if any.
 * @property {string | null} error Launch error message, if the package manager could not start.
 * @property {number} seconds Wall-clock duration of the suite.
 */

/**
 * @typedef {object} RunSummary What the run reports and decides on.
 * @property {string[]} lines One log line per suite, including suites that never ran.
 * @property {string[]} failed Suites that ended with a non-zero status, a signal or a launch error.
 * @property {string[]} notRun Suites skipped because a termination request stopped the run.
 */

/**
 * Return the requested suite names that `package.json` in `root` does not define.
 * @param {string} root Directory holding `package.json`.
 * @param {readonly string[]} names Requested package script names.
 * @returns {string[]} Names without a matching script, in request order.
 */
export function unknownSuites(root, names) {
  const scripts = JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
  return names.filter((name) => !Object.hasOwn(scripts, name));
}

/**
 * Run each suite in order through the package manager, continuing after failures.
 * @param {readonly string[]} names Package script names to run.
 * @param {{ root?: string, manager?: string }} [options] Working directory and package manager command.
 * @returns {SuiteResult[]} One result per suite that was started.
 */
export function runSuites(names, { root = process.cwd(), manager = "pnpm" } = {}) {
  /** @type {SuiteResult[]} */
  const results = [];
  for (const name of names) {
    const started = performance.now();
    const outcome = spawnSync(manager, ["run", name], { cwd: root, stdio: "inherit" });
    results.push({
      name,
      status: outcome.status,
      signal: outcome.signal,
      error: outcome.error ? outcome.error.message : null,
      seconds: (performance.now() - started) / 1000,
    });
    if (outcome.signal !== null && STOPPING_SIGNALS.has(outcome.signal)) break;
  }
  return results;
}

/**
 * Describe the run: one line per suite and the names that failed or never ran.
 * @param {readonly string[]} names Suites that were requested.
 * @param {readonly SuiteResult[]} results Suites that were started.
 * @returns {RunSummary} Summary for the log and the exit decision.
 */
export function summarise(names, results) {
  const lines = [];
  const failed = [];
  for (const result of results) {
    const duration = `${result.seconds.toFixed(1)} s`;
    if (result.status === 0) {
      lines.push(`ok    ${result.name} (${duration})`);
      continue;
    }
    failed.push(result.name);
    const reason = result.error ?? (result.signal ? `signal ${result.signal}` : `exit ${result.status}`);
    lines.push(`FAIL  ${result.name} (${reason}, ${duration})`);
  }
  const notRun = names.slice(results.length);
  for (const name of notRun) lines.push(`STOP  ${name} (not run: the run was stopped)`);
  return { lines, failed, notRun };
}

/**
 * Validate the requested suites, run them all and print the summary.
 * @param {readonly string[]} names Package script names from the command line.
 * @param {{ root?: string, manager?: string, write?: (line: string) => void }} [options] Overrides for tests.
 * @returns {number} 0 when every suite passed, 1 when any failed or did not run, 2 for a usage error.
 */
export function main(names, { root = process.cwd(), manager = "pnpm", write = console.log } = {}) {
  if (names.length === 0) {
    write("usage: run-suites.mjs <package-script> [<package-script> ...]");
    return 2;
  }
  const unknown = unknownSuites(root, names);
  if (unknown.length > 0) {
    write(`run-suites: no package script named ${unknown.join(", ")}; nothing was run`);
    return 2;
  }
  const { lines, failed, notRun } = summarise(names, runSuites(names, { root, manager }));
  write(`run-suites: ${names.length - failed.length - notRun.length}/${names.length} suites passed`);
  for (const line of lines) write(line);
  if (failed.length > 0) write(`run-suites: failed: ${failed.join(", ")}`);
  return failed.length > 0 || notRun.length > 0 ? 1 : 0;
}

/**
 * Partition the complete package command before starting any children.
 * Keep the main report intact and carry new specialised suites automatically.
 * @param {string[]} names Ordered suite names from the test:cov script.
 * @param {string | undefined} shard CI matrix value, absent in local preflight.
 * @returns {string[]} Suites owned by this runner.
 */
export function coverageShard(names, shard) {
  if (shard === undefined) return names;
  const primary = "test:cov:main";
  if (!["main", "specialised"].includes(shard) || !names.includes(primary) ||
      names.length < 2 || new Set(names).size !== names.length) {
    throw new Error("Invalid coverage shard or incomplete suite inventory");
  }
  return names.filter((name) => (name === primary) === (shard === "main"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const names = coverageShard(process.argv.slice(2), process.env.FLUCTARA_COVERAGE_SHARD);
  delete process.env.FLUCTARA_COVERAGE_SHARD;
  process.exitCode = main(names);
}
