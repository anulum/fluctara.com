// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Vitest failure screenshots stay ignored
//
// A browser failure writes an unlicensed PNG under `.vitest/attachments/`.
// The directory is gitignored, so git does not stage it and REUSE does not
// require a licence for it. The same bytes outside that directory fail REUSE.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const root = fileURLToPath(new URL("..", import.meta.url));
const plantedName = "vitest-ignore-planted.png";
const shot = join(root, ".vitest", "attachments", plantedName);
const exposed = join(root, "unlicensed-vitest-shot.png");
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * Run git in the repository and return the spawn result.
 *
 * @param {string[]} args Git arguments.
 * @returns {import("node:child_process").SpawnSyncReturns<string>}
 */
function git(args) {
  return spawnSync("git", args, { cwd: root, encoding: "utf8" });
}

/**
 * Remember which planted directories were missing, then remove only the planted file
 * and those directories when they are empty afterwards.
 *
 * @returns {() => void} Cleanup for the planted screenshot.
 */
function plantScreenshot() {
  const vitestDir = join(root, ".vitest");
  const attachments = join(root, ".vitest", "attachments");
  const vitestExisted = existsSync(vitestDir);
  const attachmentsExisted = existsSync(attachments);
  const shotExisted = existsSync(shot);
  if (!shotExisted) {
    mkdirSync(attachments, { recursive: true });
    writeFileSync(shot, png);
  }
  return () => {
    if (!shotExisted) rmSync(shot, { force: true });
    if (!attachmentsExisted && existsSync(attachments) && readdirSync(attachments).length === 0) {
      rmdirSync(attachments);
    }
    if (!vitestExisted && existsSync(vitestDir) && readdirSync(vitestDir).length === 0) {
      rmdirSync(vitestDir);
    }
  };
}

test("a Vitest failure screenshot is ignored and reuse lint stays green", () => {
  const cleanup = plantScreenshot();
  try {
    const ignored = git(["check-ignore", "-q", "--", `.vitest/attachments/${plantedName}`]);
    assert.equal(ignored.status, 0);
    const status = git(["status", "--porcelain", "--untracked-files=all"]);
    assert.equal(status.status, 0);
    assert.equal(status.stdout.includes(".vitest/"), false);
    const dryRun = git(["add", "-A", "--dry-run"]);
    assert.equal(dryRun.status, 0);
    assert.equal(dryRun.stdout.includes(".vitest/"), false);
    const reuse = spawnSync("reuse", ["lint"], { cwd: root, encoding: "utf8" });
    assert.equal(reuse.status, 0, `${reuse.stdout}\n${reuse.stderr}`);
  } finally {
    cleanup();
  }
});

test("browser-failure-evidence uploads the default Vitest attachment directory", () => {
  const workflow = parse(readFileSync(join(root, ".github/workflows/ci-unit-quality.yml"), "utf8"));
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps ?? []);
  const upload = steps.find((step) => step.with?.name === "browser-failure-evidence-${{ matrix.shard }}");
  assert.ok(upload, "browser-failure-evidence upload");
  const paths = String(upload.with.path).split("\n").map((line) => line.trim()).filter(Boolean);
  assert.deepEqual(paths, [
    "output/playwright/**/failure-screenshots/**",
    "output/playwright/*.json.log",
    ".vitest/attachments/**",
  ]);
  const suites = join(root, "config/test");
  const configs = readdirSync(suites).filter((name) => /^vitest\..+\.config\.ts$/.test(name) || name === "vitest.config.ts");
  const directed = configs.filter((name) => readFileSync(join(suites, name), "utf8").includes("attachmentsDir"));
  assert.deepEqual(directed.sort(), ["vitest.config.ts", "vitest.experience-bundles.config.ts"]);
  assert.equal(configs.length - directed.length, 11);
  for (const name of directed) {
    assert.match(readFileSync(join(suites, name), "utf8"), /attachmentsDir:\s*"output\/playwright\//);
  }
});

test("the same unlicensed screenshot outside .vitest fails reuse lint", () => {
  writeFileSync(exposed, png);
  try {
    const ignored = git(["check-ignore", "-q", "--", "unlicensed-vitest-shot.png"]);
    assert.notEqual(ignored.status, 0);
    const reuse = spawnSync("reuse", ["lint"], { cwd: root, encoding: "utf8" });
    assert.notEqual(reuse.status, 0);
    assert.match(`${reuse.stdout}\n${reuse.stderr}`, /unlicensed-vitest-shot\.png/);
  } finally {
    rmSync(exposed, { force: true });
  }
});
