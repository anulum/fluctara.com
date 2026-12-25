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
  assert.match(scripts["lint:python-security"], /^git ls-files -z '\*\.py' \| xargs -0 bandit -q --severity-level medium$/);
  assert.ok(scripts["audit:python"].includes("-r requirements-ci-lint.txt"));
});

test("the development container can install its Python locks together", () => {
  const paths = [...read(".devcontainer/post-create.sh").matchAll(/-r (requirements-ci-[a-z]+\.txt)/g)].map((m) => m[1]);
  assert.equal(paths.length, 5);
  const first = new Map();
  for (const path of paths) {
    for (const [, name, version] of read(path).matchAll(/^([a-z0-9_.-]+)==([^ ]+) \\$/gm)) {
      const known = first.get(name) ?? { path, version };
      assert.equal(version, known.version, `${name} differs between ${known.path} and ${path}`);
      first.set(name, known);
    }
  }
});

test("Bandit is hash-locked, audited on its own and shares its dependencies' versions", () => {
  const { scripts } = JSON.parse(read("package.json"));
  assert.ok(scripts["audit:python"].endsWith("pip-audit --disable-pip --no-deps --require-hashes -r requirements-ci-bandit.txt"));
  assert.ok(read(".github/workflows/ci-security.yml").includes("pip install --require-hashes -r requirements-ci-bandit.txt"));
  assert.ok(read(".devcontainer/post-create.sh").includes("-r requirements-ci-bandit.txt"));
  const pins = (path) => new Map([...read(path).matchAll(/^([a-z0-9_.-]+)==([^ ]+) \\$/gm)].map((m) => [m[1], m[2]]));
  const bandit = pins("requirements-ci-bandit.txt");
  assert.equal(bandit.get("bandit"), "1.9.4");
  for (const path of ["requirements-ci-audit.txt", "requirements-ci-lint.txt"]) {
    for (const [name, version] of pins(path)) {
      if (bandit.has(name)) assert.equal(bandit.get(name), version, `${name} in ${path}`);
    }
  }
});
