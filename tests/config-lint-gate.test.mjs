// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Configuration-file lint gate: YAML, Markdown and TOML, hooks and CI on one release

/**
 * yamllint and pymarkdownlnt are frozen in `.pre-commit-config.yaml` and hash-locked for CI; both
 * must name one release each, or a file that passes locally can fail in CI. taplo's archive is
 * checked before it is unpacked, and each lint script takes every tracked file of its type from git.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");

const hookRelease = (repo) => {
  const pin = read(".pre-commit-config.yaml").match(
    new RegExp(`repo: https://github\\.com/${repo}\\n\\s+rev: [0-9a-f]{40}\\s+# frozen: v([0-9.]+)`),
  );
  assert.ok(pin, repo);
  return pin[1];
};
const locked = (name) => {
  const pin = read("requirements-ci-lint.txt").match(new RegExp(`^${name}==([0-9.]+) \\\\$`, "m"));
  assert.ok(pin, name);
  return pin[1];
};

test("the hooks and CI run the same linter releases", () => {
  assert.equal(hookRelease("adrienverge/yamllint"), locked("yamllint"));
  assert.equal(hookRelease("jackdewinter/pymarkdown"), locked("pymarkdownlnt"));
});

test("CI installs the lint tools from the hash-locked file and verifies taplo before unpacking", () => {
  const workflow = read(".github/workflows/ci-static-analysis.yml");
  assert.ok(workflow.includes("pip install --require-hashes -r requirements-ci-lint.txt"));
  const step = workflow.slice(workflow.indexOf("Install taplo"));
  assert.match(step, /echo "[0-9a-f]{64} {2}\$RUNNER_TEMP\/taplo\.gz"/);
  assert.ok(step.indexOf("sha256sum -c -") < step.indexOf("gunzip"));
});

test("each lint script takes every tracked file of its type", () => {
  const { scripts } = JSON.parse(read("package.json"));
  assert.match(scripts["lint:yaml"], /^git ls-files -z '\*\.yml' '\*\.yaml' \| xargs -0 yamllint --strict$/);
  assert.match(scripts["lint:markdown"], /^git ls-files -z '\*\.md' .*\| xargs -0 .*pymarkdown scan$/);
  assert.match(scripts["lint:toml"], /^git ls-files -z '\*\.toml' \| xargs -0 taplo fmt --check$/);
  assert.match(scripts["lint:shell"], /^git ls-files -z '\*\.sh' \| xargs -0 shellcheck$/);
  assert.ok(scripts["audit:python"].includes("-r requirements-ci-lint.txt"));
});
