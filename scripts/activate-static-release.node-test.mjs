// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Node filesystem integration tests for static release switching.

import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(projectRoot, "scripts", "activate-static-release.sh");

function run(...args) {
  const result = spawnSync("bash", [script, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
}

function release(root, stamp, asset) {
  const path = join(root, stamp);
  mkdirSync(join(path, "_next", "static", "chunks"), { recursive: true });
  writeFileSync(join(path, "index.html"), stamp);
  writeFileSync(join(path, "_next", "static", "chunks", asset), asset);
  return path;
}

test("activation migrates a legacy target and retains its hashed assets", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-release-"));
  const target = join(temporary, "frontend");
  const releaseRoot = `${target}-releases`;
  try {
    mkdirSync(join(target, "_next", "static", "chunks"), { recursive: true });
    writeFileSync(join(target, "index.html"), "legacy");
    writeFileSync(join(target, "_next", "static", "chunks", "old.js"), "old");
    const staleAsset = join(target, "_next", "static", "chunks", "stale.js");
    writeFileSync(staleAsset, "stale");
    const staleTime = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
    utimesSync(staleAsset, staleTime, staleTime);
    mkdirSync(releaseRoot);
    const candidate = release(releaseRoot, "20260830T010000Z", "new.js");

    const output = run("activate", target, candidate, "30");
    const previous = output.match(/PREVIOUS_RELEASE=(.+)/)?.[1];
    assert.ok(previous?.startsWith(`${releaseRoot}/legacy-`));
    assert.equal(resolve(dirname(target), readlinkSync(target)), candidate);
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "old.js"), "utf8"), "old");
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "new.js"), "utf8"), "new.js");
    assert.equal(existsSync(join(target, "_next", "static", "chunks", "stale.js")), false);

    run("rollback", target, previous);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), "legacy");
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("pruning keeps the active, protected, and newest governed releases", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-prune-"));
  const target = join(temporary, "frontend");
  const releaseRoot = `${target}-releases`;
  try {
    mkdirSync(releaseRoot);
    const oldest = release(releaseRoot, "20260830T010000Z", "one.js");
    const protectedRelease = release(releaseRoot, "20260830T020000Z", "two.js");
    const active = release(releaseRoot, "20260830T030000Z", "three.js");
    const newest = release(releaseRoot, "20260830T040000Z", "four.js");
    symlinkSync(active, target);

    const output = run("prune", target, "1", protectedRelease);
    assert.match(output, new RegExp(oldest.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.equal(readFileSync(join(active, "index.html"), "utf8"), "20260830T030000Z");
    assert.equal(readFileSync(join(protectedRelease, "index.html"), "utf8"), "20260830T020000Z");
    assert.equal(readFileSync(join(newest, "index.html"), "utf8"), "20260830T040000Z");
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

function runWith(env, ...args) {
  return spawnSync("bash", [script, ...args], { encoding: "utf8", env: { ...process.env, ...env } });
}

test("a release root beside the target serves the production layout", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-current-"));
  const target = join(temporary, "current");
  const releaseRoot = join(temporary, "releases");
  try {
    mkdirSync(releaseRoot);
    const live = release(releaseRoot, "20261117T225107Z", "live.js");
    symlinkSync("releases/20261117T225107Z", target);
    const candidate = release(releaseRoot, "20261118T090000Z", "next.js");

    const activated = runWith({ RELEASE_ROOT: releaseRoot }, "activate", target, candidate, "30");
    assert.equal(activated.status, 0, activated.stderr);
    assert.match(activated.stdout, new RegExp(`PREVIOUS_RELEASE=${live.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n`));
    assert.equal(readlinkSync(target), candidate);
    assert.equal(readFileSync(join(target, "_next", "static", "chunks", "live.js"), "utf8"), "live.js");
    assert.equal(existsSync(join(temporary, "current-releases")), false);

    const restored = runWith({ RELEASE_ROOT: releaseRoot }, "rollback", target, live);
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(readFileSync(join(target, "index.html"), "utf8"), "20261117T225107Z");

    const pruned = runWith({ RELEASE_ROOT: releaseRoot }, "prune", target, "1");
    assert.equal(pruned.status, 0, pruned.stderr);
    assert.equal(existsSync(live), true);
    assert.equal(existsSync(candidate), true);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});

test("a release outside the configured release root or an unsafe root is refused", () => {
  const temporary = mkdtempSync(join(tmpdir(), "fluctara-root-"));
  const target = join(temporary, "current");
  try {
    const stray = release(`${target}-releases`, "20261118T090000Z", "stray.js");
    const outside = runWith({ RELEASE_ROOT: join(temporary, "releases") }, "activate", target, stray);
    assert.equal(outside.status, 1);
    assert.match(outside.stderr, /release must be a direct child of .*\/releases/);
    for (const root of ["releases", "/", target]) {
      const refused = runWith({ RELEASE_ROOT: root }, "rollback", target, stray);
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /release root must be a specific absolute path other than the target/);
    }
    assert.equal(existsSync(target), false);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
