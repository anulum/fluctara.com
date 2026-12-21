// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Compare a complete mutation report with the measured baseline
//
//   node scripts/check-mutation.mjs            check the last report
//   node scripts/check-mutation.mjs --measure  print the baseline of the last report
//
// A mutant is caught when a test fails or times out on it. Per module, the caught share of
// all valid mutants may not fall below the baseline. A mutant that breaks the module or the
// test runner itself is not valid and is left out, as in the tool's own score. A silenced or
// unfinished mutant fails the run: it says nothing about the tests.

import { readFileSync } from "node:fs";

const CAUGHT = new Set(["Killed", "Timeout"]);
const MISSED = new Set(["Survived", "NoCoverage"]);
const INVALID = new Set(["RuntimeError", "CompileError"]);

/** Count the caught and valid mutants of every module in a mutation report. */
export function scores(report) {
  const result = {};
  for (const [path, { mutants }] of Object.entries(report.files).sort(([a], [b]) => a.localeCompare(b))) {
    let caught = 0;
    let valid = 0;
    for (const { id, status, location } of mutants) {
      if (INVALID.has(status)) continue;
      valid += 1;
      if (CAUGHT.has(status)) caught += 1;
      else if (!MISSED.has(status)) throw new Error(`${path}:${location.start.line}: mutant ${id} is ${status}`);
    }
    if (!valid) throw new Error(`${path}: the report holds no valid mutants`);
    result[path] = { caught, valid };
  }
  return result;
}

/** List every module whose caught share fell, went missing or has no baseline. */
export function regressions(measured, baseline) {
  const problems = [];
  for (const path of new Set([...Object.keys(baseline), ...Object.keys(measured)])) {
    const now = measured[path];
    const before = baseline[path];
    if (!now) problems.push(`${path}: missing from the mutation report`);
    else if (!before) problems.push(`${path}: no baseline; add ${JSON.stringify(now)} after review`);
    // Cross-multiplied, so neither share is rounded.
    else if (now.caught * before.valid < before.caught * now.valid) {
      problems.push(`${path}: caught ${now.caught}/${now.valid}, baseline ${before.caught}/${before.valid}`);
    }
  }
  return problems;
}

/** Run the command and return its exit code. */
export function main(args, read = (file) => JSON.parse(readFileSync(file, "utf8")), log = console) {
  const measured = scores(read("output/mutation/mutation.json"));
  if (args[0] === "--measure") {
    log.log(JSON.stringify(measured, null, 2));
    return 0;
  }
  const problems = regressions(measured, read("config/mutation-baseline.json"));
  for (const problem of problems) log.error(problem);
  if (!problems.length) {
    log.log(`Mutation ratchet passed: ${Object.entries(measured).map(([path, { caught, valid }]) => `${path} ${caught}/${valid}`).join(", ")}`);
  }
  return problems.length ? 1 : 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
