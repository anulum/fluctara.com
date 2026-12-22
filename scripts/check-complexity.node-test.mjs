// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frontend complexity regression tests

import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkLimits, measureComplexity, runComplexity } from "./check-complexity.mjs";

/** Create a project with real source files for the ESLint parser. */
function project(t) {
  const root = mkdtempSync(join(tmpdir(), "complexity-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const tree of ["config", "public", "scripts", "src/nested"]) mkdirSync(join(root, tree), { recursive: true });
  return root;
}

/** Build one path plus the requested number of independent branches. */
function body(branches) {
  return "{" + "if (x) x--;".repeat(branches) + "return x;}";
}

test("the same threshold covers TypeScript, JSX callbacks, tools and worklets", (t) => {
  const root = project(t);
  assert.throws(() => measureComplexity(root), /No production sources/);
  const file = join(root, "src/nested/panel.tsx");
  const component = `const Panel = () => <a onClick={(x: number) => ${body(10)}} />;`;
  writeFileSync(file, component);
  writeFileSync(join(root, "scripts/check.mjs"), `function check(x) ${body(9)}`);
  writeFileSync(join(root, "public/player.js"), `class Player { process(x) ${body(11)} }`);
  for (const name of ["x.test.ts", "x.browser.test.tsx", "x.spec.js", "x.node-test.mjs", "x-self-test.mjs", "x.d.ts"]) {
    writeFileSync(join(root, "src", name), "broken syntax =");
  }
  mkdirSync(join(root, "public/worklets-dev"));
  writeFileSync(join(root, "public/worklets-dev/player.0123456789abcdef.js"), `class Copy { process(x) ${body(11)} }`);
  const scores = {
    "public/player.js:Player.process": 12,
    "src/nested/panel.tsx:Panel.=>.onClick.=>": 11,
  };
  assert.deepEqual(measureComplexity(root), scores);
  writeFileSync(file, "\n\n/* eslint-disable complexity */\n" + component);
  assert.deepEqual(measureComplexity(root), scores);
  writeFileSync(file, "export const invalid = ;");
  assert.throws(() => measureComplexity(root), /panel.tsx:1 Parsing error/);
});

test("repeated callbacks and nested functions have independent ceilings", (t) => {
  const root = project(t);
  const file = join(root, "src/index.ts");
  const code = (first) => `
    function outer() {
      xs.map(x => ${body(first)});
      xs.map(x => ${body(14)});
      function inner(x: number) ${body(11)}
    }
    handler.run = x => ${body(11)};
  `;
  writeFileSync(file, code(9));
  const baseline = measureComplexity(root);
  assert.deepEqual(baseline, {
    "src/index.ts:outer.map().=>#2": 15,
    "src/index.ts:outer.inner": 12,
    "src/index.ts:handler.run.=>": 12,
  });
  writeFileSync(file, code(10));
  assert.throws(() => checkLimits(measureComplexity(root), baseline, false), /11 exceeds 10/);
});

test("measurement is read-only and updates can only retire debt", (t) => {
  const root = project(t);
  const path = join(root, "config/complexity-baseline.json");
  const file = join(root, "public/worklet.js");
  const write = (count) => writeFileSync(file, `export default function (x) ${body(count)}`);
  write(11);
  assert.throws(() => runComplexity(root, ["--force"]), /Invalid complexity command/);
  const initial = runComplexity(root, ["--measure"]);
  assert.deepEqual(Object.values(JSON.parse(initial)), [12]);
  assert.throws(() => runComplexity(root, []), /ENOENT/);
  writeFileSync(path, initial);
  assert.match(runComplexity(root, []), /functions above 10 = 1/);
  write(12);
  for (const args of [[], ["--update"]]) {
    assert.throws(() => runComplexity(root, args), /13 exceeds 12/);
    assert.equal(readFileSync(path, "utf8"), initial);
  }
  write(10);
  assert.throws(() => runComplexity(root, []), /improved/);
  runComplexity(root, ["--update"]);
  assert.deepEqual(Object.values(JSON.parse(readFileSync(path))), [11]);
  write(9);
  assert.throws(() => runComplexity(root, []), /improved/);
  runComplexity(root, ["--update"]);
  assert.equal(readFileSync(path, "utf8"), "{}\n");
  write(10);
  assert.throws(() => runComplexity(root, []), /11 exceeds 10/);
});

test("invalid ceilings fail closed", () => {
  for (const invalid of [null, 11, [], { x: "12" }, { x: 10 }]) {
    assert.throws(() => checkLimits({}, invalid, true), /baseline object|Invalid ceiling/);
  }
});

test("a raised checked-in ceiling cannot conceal a regression from CI", (t) => {
  const root = project(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
  git("init", "--quiet", "--object-format=sha1");
  const commit = () => {
    git("add", ".");
    git("-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false", "commit", "-qm", "test");
    return git("rev-parse", "HEAD");
  };
  const file = join(root, "scripts/tool.mjs");
  const path = join(root, "config/complexity-baseline.json");
  writeFileSync(file, `function tool(x) ${body(10)}`);
  const initial = commit();
  writeFileSync(path, runComplexity(root, ["--measure"]));
  assert.throws(() => runComplexity(root, [], "--help"), /Invalid base revision/);
  assert.match(runComplexity(root, [], initial), /passed/);
  const reviewed = commit();
  assert.match(runComplexity(root, [], reviewed), /passed/);
  writeFileSync(file, `function tool(x) ${body(11)}`);
  writeFileSync(path, runComplexity(root, ["--measure"]));
  assert.throws(() => runComplexity(root, [], reviewed), /12 exceeds 11/);
});

test("the production CLI locates its baseline outside the working directory", () => {
  const script = join(import.meta.dirname, "check-complexity.mjs");
  const output = execFileSync(process.execPath, [script], { cwd: tmpdir(), encoding: "utf8" });
  assert.match(output, /Complexity passed/);
});
