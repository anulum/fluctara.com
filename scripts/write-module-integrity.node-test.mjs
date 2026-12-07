// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Runtime-module digest manifest: digests, build identifier, refusals and post-compaction order

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { minifyAudioWorklets } from "./minify-audio-worklets.mjs";
import {
  LEGACY_MODULE_INTEGRITY_FILE,
  MODULE_INTEGRITY_FILE,
  MODULE_INTEGRITY_SCHEMA,
  VERIFIED_MODULES,
  WASM_ALIAS_DIR,
  WASM_MODULE,
  WORKLET_WASM_MODULE,
  DEV_IMMUTABLE_WORKLET_PREFIX,
  cleanDevModuleIntegrity,
  moduleIntegrityManifest,
  writeModuleIntegrity,
} from "./write-module-integrity.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(project, "scripts/write-module-integrity.mjs");

function fixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-module-integrity-"));
  const root = join(directory, "out");
  mkdirSync(root);
  for (const name of VERIFIED_MODULES) cpSync(join(project, "public", name), join(root, name));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return root;
}

function sha256(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

test("digests every runtime module the app loads and writes current and compatibility manifests", (t) => {
  const root = fixture(t);
  const manifest = writeModuleIntegrity(root);
  assert.equal(manifest.schema, MODULE_INTEGRITY_SCHEMA);
  assert.match(manifest.build, /^[0-9a-f]{16}$/);
  assert.deepEqual(Object.keys(manifest.modules), VERIFIED_MODULES.map((name) => `/${name}`));
  for (const name of VERIFIED_MODULES) assert.equal(manifest.modules[`/${name}`], sha256(join(project, "public", name)));
  assert.deepEqual(JSON.parse(readFileSync(join(root, MODULE_INTEGRITY_FILE), "utf8")), manifest);
  const legacy = JSON.parse(readFileSync(join(root, LEGACY_MODULE_INTEGRITY_FILE), "utf8"));
  assert.equal(legacy.schema, "fluctara.module-integrity.v1");
  assert.equal(legacy.immutable["/fluctara_wasm_bg.wasm"], undefined);
  assert.equal(legacy.modules["/fluctara_wasm_bg.wasm"], manifest.modules["/fluctara_wasm_bg.wasm"]);
  assert.equal(legacy.immutable[`/${WORKLET_WASM_MODULE}`], undefined);
  assert.equal(legacy.modules[`/${WORKLET_WASM_MODULE}`], manifest.modules[`/${WORKLET_WASM_MODULE}`]);
  assert.equal(legacy.immutable["/tonal-worklet.js"], manifest.immutable["/tonal-worklet.js"]);
});

test("the build identifier changes when any module byte changes", (t) => {
  const root = fixture(t);
  const before = moduleIntegrityManifest(root);
  const path = join(root, "tonal-worklet.js");
  writeFileSync(path, `${readFileSync(path, "utf8")}\n`);
  const after = moduleIntegrityManifest(root);
  assert.notEqual(after.build, before.build);
  assert.notEqual(after.modules["/tonal-worklet.js"], before.modules["/tonal-worklet.js"]);
  assert.equal(after.modules["/noise-worklet.js"], before.modules["/noise-worklet.js"]);
});

test("refuses a missing module, a directory and a symbolic link", (t) => {
  const root = fixture(t);
  unlinkSync(join(root, "vagal-worklet.js"));
  assert.throws(() => moduleIntegrityManifest(root), /ENOENT/);
  mkdirSync(join(root, "vagal-worklet.js"));
  assert.throws(() => moduleIntegrityManifest(root), /not a regular file: vagal-worklet.js/);
  rmSync(join(root, "vagal-worklet.js"), { recursive: true });
  symlinkSync(join(project, "public/vagal-worklet.js"), join(root, "vagal-worklet.js"));
  assert.throws(() => moduleIntegrityManifest(root), /not a regular file: vagal-worklet.js/);
});

test("written after compaction, the manifest names the bytes that are served", async (t) => {
  const root = fixture(t);
  const sourceDigest = sha256(join(root, "closedloop-worklet.js"));
  await minifyAudioWorklets(root);
  const manifest = writeModuleIntegrity(root);
  const served = manifest.immutable["/closedloop-worklet.js"].slice(1);
  assert.notEqual(manifest.modules["/closedloop-worklet.js"], sourceDigest);
  assert.equal(manifest.modules["/closedloop-worklet.js"], sha256(join(root, served)));
});

test("postbuild writes the manifest after compaction and before the service worker digests the export", () => {
  const steps = JSON.parse(readFileSync(join(project, "package.json"), "utf8")).scripts.postbuild.split("&&").map((s) => s.trim());
  const at = (name) => steps.findIndex((step) => step.includes(`scripts/${name}`));
  assert.ok(at("minify-audio-worklets.mjs") >= 0);
  assert.ok(at("minify-audio-worklets.mjs") < at("write-module-integrity.mjs"));
  assert.ok(at("write-module-integrity.mjs") < at("finalize-service-worker.mjs"));
});

test("the command writes the manifest into the given directory and reports the build", (t) => {
  const root = fixture(t);
  const printed = JSON.parse(execFileSync(process.execPath, [script, root], { encoding: "utf8" }));
  const written = JSON.parse(readFileSync(join(root, MODULE_INTEGRITY_FILE), "utf8"));
  assert.deepEqual(printed, { build: written.build, modules: VERIFIED_MODULES.length });
});

test("without a directory the command writes into ./out, as postbuild runs it", (t) => {
  const root = fixture(t);
  const printed = JSON.parse(execFileSync(process.execPath, [script], { cwd: dirname(root), encoding: "utf8" }));
  assert.equal(JSON.parse(readFileSync(join(root, MODULE_INTEGRITY_FILE), "utf8")).build, printed.build);
});

test("writeModuleIntegrity emits byte-identical immutable content-hashed modules under _next/static/worklets", (t) => {
  const root = fixture(t);
  const manifest = writeModuleIntegrity(root);
  for (const name of VERIFIED_MODULES) {
    const logical = `/${name}`;
    const immutable = manifest.immutable[logical];
    assert.ok(immutable.startsWith("/_next/static/worklets/"));
    assert.ok(immutable.includes(manifest.modules[logical].slice(0, 16)));
    const copied = readFileSync(join(root, immutable.slice(1)));
    assert.equal(sha256(join(root, immutable.slice(1))), manifest.modules[logical]);
    assert.deepEqual(copied, readFileSync(join(project, "public", name)));
    // The export ships each module once, at its immutable URL; no root copy stays behind.
    assert.equal(existsSync(join(root, name)), false);
  }
  assert.equal(existsSync(join(root, WASM_MODULE)), false);
  assert.equal(existsSync(join(root, WORKLET_WASM_MODULE)), false);
  const wasmPath = manifest.immutable[`/${WASM_MODULE}`];
  assert.equal(readFileSync(join(root, WASM_ALIAS_DIR, wasmPath.split("/").at(-1))).length, 0);
});

test("dev mode writes hashed worklets under worklets-dev without creating _next and cleanDev removes them", (t) => {
  const root = fixture(t);
  const manifest = writeModuleIntegrity(root, { dev: true });
  assert.equal(existsSync(join(root, "_next")), false);
  for (const [mod, url] of Object.entries(manifest.immutable)) {
    assert.ok(url.startsWith(DEV_IMMUTABLE_WORKLET_PREFIX));
    assert.equal(sha256(join(root, url.slice(1))), manifest.modules[mod]);
    // Development runs against `public`, whose sources must survive the preparation.
    assert.equal(sha256(join(root, mod.slice(1))), manifest.modules[mod]);
  }
  cleanDevModuleIntegrity(root);
  assert.equal(existsSync(join(root, "worklets-dev")), false);
  assert.equal(existsSync(join(root, MODULE_INTEGRITY_FILE)), false);
  // CLI --dev and --clean-dev round-trip cleanly too
  execFileSync(process.execPath, [script, "--dev", root], { stdio: "pipe" });
  assert.equal(existsSync(join(root, "_next")), false);
  assert.equal(existsSync(join(root, "worklets-dev")), true);
  execFileSync(process.execPath, [script, "--clean-dev", root], { stdio: "pipe" });
  assert.equal(existsSync(join(root, "worklets-dev")), false);
  assert.equal(existsSync(join(root, MODULE_INTEGRITY_FILE)), false);
});
