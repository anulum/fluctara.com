// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara Frontend — OSV-Scanner accepts exactly the reviewed pnpm audit exceptions, each with a near review date

/**
 * The accepted vulnerability findings live in two files that two scanners read:
 * `pnpm-workspace.yaml` (`audit.ignore`, for `pnpm audit`) and `osv-scanner.toml` (for OSV-Scanner).
 * They must name the same advisories, so an exception reviewed for one scanner is never silently
 * missing from or added to the other. Each OSV acceptance carries a reason and a review date at
 * most 183 days ahead, and the CI scan passes the file explicitly, because OSV-Scanner otherwise
 * reads it only beside each lockfile.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * Read the `[[IgnoredVulns]]` tables of `osv-scanner.toml`.
 *
 * The file is a flat list of tables with string and date values, so a line reader suffices and no
 * TOML dependency is added.
 *
 * @returns {Array<Record<string, string>>} One object per table, values as written.
 */
function osvAcceptances() {
  const entries = [];
  for (const line of readFileSync(join(ROOT, "osv-scanner.toml"), "utf8").split("\n")) {
    if (line.trim() === "[[IgnoredVulns]]") entries.push({});
    const match = /^(\w+)\s*=\s*"?(.*?)"?\s*$/.exec(line);
    if (match && entries.length) entries.at(-1)[match[1]] = match[2];
  }
  return entries;
}

test("OSV-Scanner accepts exactly the advisories that pnpm audit ignores", () => {
  const workspace = parse(readFileSync(join(ROOT, "pnpm-workspace.yaml"), "utf8"));
  const osv = osvAcceptances().map((entry) => entry.id);
  assert.ok(osv.length > 0);
  assert.equal(new Set(osv).size, osv.length);
  assert.deepEqual([...osv].sort(), [...workspace.audit.ignore].sort());
});

test("each OSV acceptance has a reason and a review date at most 183 days ahead", () => {
  const today = new Date(new Date().toISOString().slice(0, 10));
  const horizon = new Date(today.getTime() + 183 * 86_400_000);
  for (const entry of osvAcceptances()) {
    assert.deepEqual(Object.keys(entry).sort(), ["effectiveUntil", "id", "reason"], entry.id);
    assert.match(entry.id, /^GHSA(-[23456789cfghjmpqrvwx]{4}){3}$/);
    assert.ok(entry.reason.length >= 80, entry.id);
    assert.match(entry.effectiveUntil, /^\d{4}-\d{2}-\d{2}$/, entry.id);
    const until = new Date(entry.effectiveUntil);
    assert.ok(until > today && until <= horizon, `${entry.id} ${entry.effectiveUntil}`);
  }
});

test("the CI scan passes the configuration explicitly", () => {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  assert.equal(scripts["osv-scan"], "osv-scanner scan source --config osv-scanner.toml -r .");
  const workflow = readFileSync(join(ROOT, ".github/workflows/ci-security.yml"), "utf8");
  assert.ok(workflow.includes("run: pnpm osv-scan"));
});
