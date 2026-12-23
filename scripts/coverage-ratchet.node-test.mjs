// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Main coverage log replay and patch acceptance

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { measuredFloors, proposal } from "./coverage-ratchet.mjs";

// GitHub Actions run 50547389942, job 155968548495.
const log = `2026-12-19T22:43:46.7729780Z Statements   : 95.66% ( 31172/32584 )
2026-12-19T22:43:46.7730160Z Branches     : 93.84% ( 21992/23435 )
2026-12-19T22:43:46.7730532Z Functions    : 95.48% ( 6495/6802 )
2026-12-19T22:43:46.7730920Z Lines        : 96.83% ( 26990/27873 )`;
const source = readFileSync(new URL("../config/test/vitest.config.ts", import.meta.url), "utf8");

test("a floor increase applies to the suite source behind the default command", () => {
  const full = log.replace(/\d+\/(\d+)/g, "$1/$1");
  const patch = proposal(source, full);
  if (patch) {
    assert.ok(patch.startsWith("--- a/config/test/vitest.config.ts\n+++ b/config/test/vitest.config.ts\n"));
    execFileSync("git", ["apply", "--check", "-"], { input: patch });
  } else {
    assert.match(source, /thresholds: \{(?:\s+\w+: 100(?:\.0+)?,){4}/);
  }
});

test("exact main totals produce an applicable patch and never reduce a higher floor", () => {
  assert.deepEqual(Object.fromEntries(measuredFloors(log)), {
    statements: 9566, branches: 9384, functions: 9548, lines: 9683,
  });
  const patch = proposal(source, log);
  if (patch) execFileSync("git", ["apply", "--check", "-"], { input: patch });
  const low = source.replace(/^(        \w+: )\d+(?:\.\d+)?,$/gm, "$10.01,");
  assert.match(proposal(low, log), /\+        branches: 93\.84,/);
  for (const top of ["100.00", "99.9", "100"]) {
    const high = source.replace(/^(        \w+: )\d+(?:\.\d+)?,$/gm, `$1${top},`);
    assert.equal(proposal(high, log), "");
  }
});

test("rounded percentages, incomplete evidence and duplicate jobs cannot inflate the gate", () => {
  assert.equal(measuredFloors(log.replace("31172/32584", "2/3")).get("statements"), 6666);
  for (const malformed of [log + "\n" + log, log.split("\n")[0], log.replace("6802", "0"),
    log.replace("26990", "99999")]) {
    assert.throws(() => measuredFloors(malformed));
  }
  assert.throws(() => proposal(source + source, log));
  assert.throws(() => proposal(source.replace("        statements:", "        other:"), log));
});
