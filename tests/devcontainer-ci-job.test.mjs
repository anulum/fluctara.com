// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The development container is built and used in CI as an editor uses it

/**
 * The development-container job must build the image from `.devcontainer`, run the
 * post-create command `devcontainer.json` declares as the user the image runs as, and then
 * run the environment check CONTRIBUTING.md names. If any of these drift apart, CI would
 * qualify a different environment from the one people open.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(ROOT, path), "utf8");
const config = JSON.parse(read(".devcontainer/devcontainer.json"));
const job = parse(read(".github/workflows/ci-unit-quality.yml")).jobs["development-container"];
const runs = job.steps.filter((step) => step.run).map((step) => step.run.split(/\s+/).join(" ")).join("\n");

test("the job builds the shipped container", () => {
  assert.ok(runs.includes("docker build --pull --tag fluctara-app-devcontainer .devcontainer"));
});

test("the post-create command runs as the image's user over the checkout", () => {
  const dockerfile = read(".devcontainer/Dockerfile");
  const user = dockerfile.match(/^USER (\d+):(\d+)$/m);
  assert.ok(user, "the Dockerfile ends on a numeric user");
  assert.equal(config.remoteUser, "node", "the node image's user is uid 1000");
  assert.equal(user[1], "1000");
  assert.ok(runs.includes(`sudo chown -R ${user[1]}:${user[2]} "$GITHUB_WORKSPACE"`));
  assert.ok(runs.includes(`--user ${user[1]}:${user[2]}`));
  assert.ok(runs.includes(`fluctara-app-devcontainer ${config.postCreateCommand.join(" ")}`));
});

test("the job runs the environment check CONTRIBUTING.md names, on the post-create environment", () => {
  assert.ok(read("CONTRIBUTING.md").includes("run `bash .devcontainer/check-environment.sh` in a container terminal"));
  assert.ok(runs.includes("fluctara-app-devcontainer bash .devcontainer/check-environment.sh"));
  const venv = config.remoteEnv.VIRTUAL_ENV.replace("${containerWorkspaceFolder}", "/workspace");
  assert.ok(runs.includes(`--env PATH=${venv}/bin:`));
});

test("the check script fails on the first failing command", () => {
  const script = read(".devcontainer/check-environment.sh");
  assert.match(script, /^set -euo pipefail$/m);
  for (const command of ["node --version", "pnpm --version", "python --version", "pnpm changelog:check"]) {
    assert.ok(script.includes(`\n${command}\n`), command);
  }
});
