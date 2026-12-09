// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Spelling gate: the hook and CI run one typos release over one configuration

/**
 * The pre-commit hook and the static-analysis job must run the same typos release, or a
 * commit that passes locally can fail in CI (or the reverse). The archive is verified before
 * it is unpacked, and the vocabulary only accepts words as they are spelt: an entry that maps a
 * word to another spelling would silently rewrite text instead of reporting it.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const workflow = read(".github/workflows/ci-static-analysis.yml");

test("the hook and CI run the same typos release", () => {
  const releases = [...workflow.matchAll(/crate-ci\/typos\/releases\/download\/v([0-9.]+)\//g)].map((m) => m[1]);
  assert.equal(new Set(releases).size, 1);
  const hook = read(".pre-commit-config.yaml").match(
    /repo: https:\/\/github\.com\/crate-ci\/typos\n\s+rev: ([0-9a-f]{40})\s+# frozen: v([0-9.]+)/,
  );
  assert.ok(hook);
  assert.equal(hook[2], releases[0]);
});

test("CI verifies the release archive before unpacking it", () => {
  const step = workflow.slice(workflow.indexOf("Install typos"));
  assert.match(step, /echo "[0-9a-f]{64} {2}\$RUNNER_TEMP\/typos\.tar\.gz"/);
  assert.ok(step.indexOf("sha256sum -c -") < step.indexOf("tar -xzf"));
});

test("the vocabulary only accepts words as spelt", () => {
  const section = read(".typos.toml").split("[default.extend-words]")[1];
  const entries = [...section.matchAll(/^([A-Za-z]+) = "([^"]+)"/gm)];
  assert.ok(entries.length > 0);
  for (const [, key, value] of entries) assert.equal(key, value);
});
