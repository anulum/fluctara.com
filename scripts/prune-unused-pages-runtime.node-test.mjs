// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual build Pages bootstrap pruning and refusal contracts

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { pruneUnusedPagesRuntime } from "./prune-unused-pages-runtime.mjs";

const project = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(project, "scripts/prune-unused-pages-runtime.mjs");

function fixture(t) {
  const base = mkdtempSync(join(tmpdir(), "fluctara-pages-runtime-"));
  const root = join(base, "out");
  const buildRoot = join(base, ".next");
  t.after(() => rmSync(base, { recursive: true, force: true }));
  cpSync(join(project, "out"), root, { recursive: true });
  mkdirSync(join(buildRoot, "server"), { recursive: true });
  for (const name of ["build-manifest.json", "react-loadable-manifest.json", "server/pages-manifest.json"]) {
    cpSync(join(project, ".next", name), join(buildRoot, name));
  }
  const candidates = readdirSync(join(project, ".next/static/chunks"))
    .filter((name) => /^(?:framework|main)-[0-9a-f]{16}\.js$/.test(name));
  assert.equal(candidates.length, 2, "qualification requires the real Next.js build");
  for (const name of candidates) {
    cpSync(join(project, ".next/static/chunks", name), join(root, "_next/static/chunks", name));
  }
  cpSync(join(project, "public/sw.js"), join(root, "sw.js"));
  return { base, root, buildRoot, candidates };
}

function candidatePath(f, index = 0) {
  return join(f.root, "_next/static/chunks", f.candidates[index]);
}

function mutateManifest(f, name, change) {
  const path = join(f.buildRoot, name);
  const manifest = JSON.parse(readFileSync(path, "utf8"));
  change(manifest);
  writeFileSync(path, JSON.stringify(manifest));
}

test("actual App Router export loses only its two unreachable Pages bootstrap files", (t) => {
  const f = fixture(t);
  const pages = ["neuron-model.html", "404.html", "index.html", "sw.js"];
  const before = pages.map((name) => readFileSync(join(f.root, name)));
  const expected = f.candidates.map((name, i) => ({
    asset: `/_next/static/chunks/${name}`, removedBytes: readFileSync(candidatePath(f, i)).byteLength,
  }));
  assert.deepEqual(pruneUnusedPagesRuntime(f.root, f.buildRoot), expected);
  for (let i = 0; i < pages.length; i++) assert.deepEqual(readFileSync(join(f.root, pages[i])), before[i]);
  for (let i = 0; i < 2; i++) assert.equal(existsSync(candidatePath(f, i)), false);
  const app = readdirSync(join(f.root, "_next/static/chunks")).filter((name) => /^main-app-/.test(name));
  assert.equal(app.length, 1);
});

for (const [name, mutate, expected] of [
  ["missing App entry", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.rootMainFiles = []; }), /App Router bootstrap/],
  ["non-list App entries", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.rootMainFiles = null; }), /App Router bootstrap/],
  ["non-string App entry", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.rootMainFiles = [null]; }), /App Router bootstrap/],
  ["missing Pages declaration", (f) => mutateManifest(f, "build-manifest.json", (m) => { delete m.pages; }), /active Pages/],
  ["different Pages entry", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.pages = { "/_error": [] }; }), /active Pages/],
  ["non-list Pages entry", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.pages["/_app"] = null; }), /active Pages/],
  ["active Pages app", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.pages["/_app"] = [f.candidates[0]]; }), /active Pages/],
  ["custom Pages route", (f) => mutateManifest(f, "server/pages-manifest.json", (m) => { m["/custom"] = "pages/custom.js"; }), /Pages Router page/],
  ["JavaScript error page", (f) => mutateManifest(f, "server/pages-manifest.json", (m) => { m["/404"] = "pages/404.js"; }), /Pages Router page/],
  ["missing candidate", (f) => rmSync(candidatePath(f)), /one framework/],
  ["duplicate candidate type", (f) => renameSync(candidatePath(f), join(f.root, "_next/static/chunks/main-0123456789abcdef.js")), /one framework/],
  ["wrong candidate directory", (f) => renameSync(candidatePath(f), join(f.root, f.candidates[0])), /outside the Next/],
  ["manifest filename reference", (f) => mutateManifest(f, "build-manifest.json", (m) => { m.rootMainFiles.push(`static/chunks/${f.candidates[0]}`); }), /manifest references/],
  ["lazy-load hash reference", (f) => mutateManifest(f, "react-loadable-manifest.json", (m) => { m.dependency = { files: [f.candidates[0].split("-")[1].slice(0, -3)] }; }), /manifest references/],
  ["HTML reference", (f) => writeFileSync(join(f.root, "index.html"), readFileSync(join(f.root, "index.html"), "utf8") + `<script src="/_next/static/chunks/${f.candidates[0]}"></script>`), /Export references/],
  ["split runtime URL", (f) => writeFileSync(join(f.root, "dynamic-url.js"), `const chunks={pages:"${f.candidates[0].split("-")[1].slice(0, -3)}"}`), /Export references/],
  ["finalised worker reference", (f) => writeFileSync(join(f.root, "sw.js"), `const PRECACHE_ASSETS=["/_next/static/chunks/${f.candidates[0]}"];`), /Export references/],
  ["symlink", (f) => symlinkSync(join(f.root, "index.html"), join(f.root, "aliased.html")), /non-file/],
  ["special file", (f) => execFileSync("mkfifo", [join(f.root, "unexpected.pipe")]), /non-file/],
]) {
  test(`refuses ${name} before removing any actual generated bundle`, (t) => {
    const f = fixture(t);
    mutate(f);
    const surviving = f.candidates.map((_, i) => candidatePath(f, i)).filter(existsSync);
    const before = surviving.map((path) => readFileSync(path));
    assert.throws(() => pruneUnusedPagesRuntime(f.root, f.buildRoot), expected);
    surviving.forEach((path, i) => assert.deepEqual(readFileSync(path), before[i]));
  });
}

test("real build CLI accepts explicit directories and uses working-directory defaults", (t) => {
  for (const explicit of [true, false]) {
    const f = fixture(t);
    const args = explicit ? [script, f.root, f.buildRoot] : [script];
    const output = JSON.parse(execFileSync(process.execPath, args, { cwd: f.base, encoding: "utf8" }));
    assert.equal(output.length, 2);
    for (let i = 0; i < 2; i++) assert.equal(existsSync(candidatePath(f, i)), false);
  }
});
