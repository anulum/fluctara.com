// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara Frontend — Compare a Semgrep scan with the reviewed findings

/**
 * Fail when a Semgrep scan holds a finding that nobody has reviewed.
 *
 * The public rule packs also match code that is safe for a reason the rule cannot see.
 * `config/semgrep-reviewed.json` lists each such match with its rule, file, number and reason. The
 * check fails on a finding outside that list, on one more match than was reviewed, and on an entry
 * that no longer matches, so the list can only follow the code.
 *
 * Usage: `node scripts/check-semgrep.mjs SCAN.json`, where the file is the engine's `--json` output.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** The findings that were read and accepted, each with its reason. */
export const REVIEWED = new URL("../config/semgrep-reviewed.json", import.meta.url);

/**
 * Compare a scan with the reviewed findings.
 *
 * @param {{ results: Array<{ check_id: string, path: string, start: { line: number } }>,
 *   errors: Array<{ path?: string }>, paths: { scanned: string[] } }} scan The engine's report.
 * @param {{ findings: Array<{ rule: string, path: string, count: number }> }} reviewed The accepted findings.
 * @returns {string[]} One line for each difference; none when every finding is reviewed.
 */
export function problems(scan, reviewed) {
  if (scan.paths.scanned.length === 0) return ["the scan covered no file"];
  const key = (rule, path) => `${path}: ${rule}`;
  const found = new Map();
  for (const { check_id: rule, path, start } of scan.results) {
    found.set(key(rule, path), [...(found.get(key(rule, path)) ?? []), start.line]);
  }
  const accepted = new Map(reviewed.findings.map((entry) => [key(entry.rule, entry.path), entry]));
  const report = [...found]
    .filter(([name, lines]) => lines.length > (accepted.get(name)?.count ?? 0))
    .map(([name, lines]) => `${name} matches lines ${lines.join(", ")}; ${accepted.get(name)?.count ?? 0} reviewed`);
  // The engine stops a rule that takes too long on a file, so a missing match there says nothing.
  const unfinished = new Set(scan.errors.map((error) => error.path));
  for (const [name, { path, count }] of accepted) {
    const matches = found.get(name)?.length ?? 0;
    if (matches < count && !unfinished.has(path)) {
      report.push(`${name} matches ${matches} times, but ${count} are listed as reviewed`);
    }
  }
  return report;
}

/* Run only as a command, so the test can import the comparison. */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const scan = JSON.parse(readFileSync(process.argv[2], "utf8"));
  const report = problems(scan, JSON.parse(readFileSync(REVIEWED, "utf8")));
  for (const error of scan.errors) console.log(`note: ${error.path}: ${String(error.message).trim().slice(0, 200)}`);
  for (const line of report) console.error(line);
  console.log(`${scan.paths.scanned.length} files, ${scan.results.length} findings`);
  process.exitCode = report.length === 0 ? 0 : 1;
}
