// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Suite runner tests against a real child process per suite

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { coverageShard, main, runSuites, summarise, unknownSuites } from "./run-suites.mjs";

const runner = join(dirname(fileURLToPath(import.meta.url)), "run-suites.mjs");
const SUITES = ["pass:first", "fail:second", "pass:third", "kill:fourth", "pass:fifth", "term:sixth", "pass:seventh"];

/** A package root with the suite scripts and a fake package manager that records each suite it starts. */
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "fluctara-suites-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const scripts = Object.fromEntries(SUITES.map((name) => [name, "unused by the fake manager"]));
  writeFileSync(join(root, "package.json"), JSON.stringify({ scripts }));
  const log = join(root, "started.log");
  const manager = join(root, "pnpm");
  writeFileSync(manager, [
    "#!/usr/bin/env node",
    'const { appendFileSync } = require("node:fs");',
    "const [command, name] = process.argv.slice(2);",
    `appendFileSync(${JSON.stringify(log)}, command + " " + name + "\\n");`,
    'const kind = name.split(":")[0];',
    'if (kind === "fail") process.exit(3);',
    'if (kind === "kill") process.kill(process.pid, "SIGKILL");',
    'if (kind === "term") process.kill(process.pid, "SIGTERM");',
    "process.exit(0);",
  ].join("\n"));
  chmodSync(manager, 0o755);
  const started = () => readFileSync(log, "utf8").trim().split("\n");
  return { root, manager, started };
}

test("every suite runs after a failure and the run fails naming each failure", (t) => {
  const { root, manager, started } = fixture(t);
  const names = ["pass:first", "fail:second", "pass:third", "kill:fourth", "pass:fifth"];
  const lines = [];
  assert.equal(main(names, { root, manager, write: (line) => lines.push(line) }), 1);
  assert.deepEqual(started(), names.map((name) => `run ${name}`));
  assert.equal(lines[0], "run-suites: 3/5 suites passed");
  assert.match(lines[2], /^FAIL  fail:second \(exit 3, \d+\.\d s\)$/);
  assert.match(lines[4], /^FAIL  kill:fourth \(signal SIGKILL, \d+\.\d s\)$/);
  assert.equal(lines.at(-1), "run-suites: failed: fail:second, kill:fourth");
});

test("a passing run reports every suite and succeeds", (t) => {
  const { root, manager } = fixture(t);
  const lines = [];
  assert.equal(main(["pass:first", "pass:third"], { root, manager, write: (line) => lines.push(line) }), 0);
  assert.equal(lines[0], "run-suites: 2/2 suites passed");
  assert.match(lines[1], /^ok    pass:first \(\d+\.\d s\)$/);
  assert.equal(lines.length, 3);
});

test("a termination request stops the run and lists the suites that did not run", (t) => {
  const { root, manager, started } = fixture(t);
  const lines = [];
  assert.equal(main(["pass:first", "term:sixth", "pass:seventh"], { root, manager, write: (line) => lines.push(line) }), 1);
  assert.deepEqual(started(), ["run pass:first", "run term:sixth"]);
  assert.ok(lines.includes("STOP  pass:seventh (not run: the run was stopped)"));
  assert.equal(lines[0], "run-suites: 1/3 suites passed");
});

test("unknown names and an empty request run nothing", (t) => {
  const { root, manager } = fixture(t);
  const lines = [];
  assert.deepEqual(unknownSuites(root, ["pass:first", "pass:typo", "fail:gone"]), ["pass:typo", "fail:gone"]);
  assert.equal(main(["pass:first", "pass:typo"], { root, manager, write: (line) => lines.push(line) }), 2);
  assert.equal(lines.at(-1), "run-suites: no package script named pass:typo; nothing was run");
  assert.equal(main([], { root, manager, write: (line) => lines.push(line) }), 2);
  assert.match(lines.at(-1), /^usage: run-suites\.mjs/);
  writeFileSync(join(root, "package.json"), "{}");
  assert.deepEqual(unknownSuites(root, ["pass:first"]), ["pass:first"]);
});

test("a package manager that cannot start is reported as a failure", (t) => {
  const { root } = fixture(t);
  const results = runSuites(["pass:first"], { root, manager: join(root, "missing-manager") });
  assert.equal(results[0].status, null);
  assert.match(results[0].error, /ENOENT/);
  const { lines, failed } = summarise(["pass:first"], results);
  assert.deepEqual(failed, ["pass:first"]);
  assert.match(lines[0], /^FAIL  pass:first \(spawnSync .*ENOENT, \d+\.\d s\)$/);
});

test("the command line runs the requested suites with pnpm from PATH", (t) => {
  const { root } = fixture(t);
  const result = spawnSync(process.execPath, [runner, "pass:first", "fail:second"], {
    cwd: root, encoding: "utf8", env: { ...process.env, PATH: `${root}:${process.env.PATH}` },
  });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /run-suites: 1\/2 suites passed/);
  assert.match(result.stdout, /run-suites: failed: fail:second/);
});

/**
 * The reports directory one `test:cov` suite writes to, normalised against `root`: an explicit
 * `--coverage.reportsDirectory`, else the `reportsDirectory` of its `--config` file, else that of
 * the default `config/test/vitest.config.ts`. Returns `null` when no directory is declared, so the caller
 * fails closed instead of assuming one.
 */
function coverageReportsDirectory(root, script, read = (file) => readFileSync(join(root, file), "utf8")) {
  const explicit = script.match(/--coverage\.reportsDirectory=(\S+)/)?.[1];
  const config = script.match(/--config[= ](\S+)/)?.[1] ?? "config/test/vitest.config.ts";
  const declared = explicit ?? read(config).match(/reportsDirectory:\s*"([^"]+)"/)?.[1];
  return declared === undefined ? null : relative(root, resolve(root, declared));
}

test("a reports directory resolves dot segments, and an undeclared one is null", () => {
  const root = "/repo";
  const read = () => "export default {};";
  assert.equal(coverageReportsDirectory(root, "vitest run --coverage --coverage.reportsDirectory=output/coverage/./main", read), "output/coverage/main");
  assert.equal(coverageReportsDirectory(root, "vitest run --coverage --coverage.reportsDirectory=output/coverage/x/../main", read), "output/coverage/main");
  assert.equal(coverageReportsDirectory(root, "vitest run --coverage --config config/test/vitest.other.config.ts", read), null);
  assert.equal(coverageReportsDirectory(root, "vitest run --coverage", () => 'reportsDirectory: "output/coverage/./main"'), "output/coverage/main");
});

test("every coverage suite of test:cov writes its reports to a directory of its own", () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const { scripts } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  const names = scripts["test:cov"].split(/\s+/).filter((word) => scripts[word] !== undefined);
  const owners = new Map();
  const undeclared = [];
  for (const name of names) {
    const script = scripts[name];
    if (!/\bvitest\b/.test(script) || !/--coverage\b/.test(script)) continue;
    const directory = coverageReportsDirectory(root, script);
    if (directory === null) undeclared.push(name);
    else owners.set(directory, [...(owners.get(directory) ?? []), name]);
  }
  // A shared directory lets a later suite overwrite an earlier one's summary, as the
  // worklet suite once overwrote the main suite's summary that CI keeps as evidence.
  assert.deepEqual(undeclared, []);
  assert.deepEqual([...owners].filter(([, suites]) => suites.length > 1), []);
  assert.deepEqual(owners.get("output/coverage/main"), ["test:cov:main"]);
  assert.ok(owners.size >= 15, `expected every coverage suite to be read, found ${owners.size}`);
});

test("the two CI runners execute the entire preflight inventory exactly once", () => {
  const { scripts } = JSON.parse(readFileSync(join(dirname(runner), "../package.json"), "utf8"));
  const names = scripts["test:cov"].split(/\s+/).slice(2);
  const main = coverageShard(names, "main");
  const rest = coverageShard(names, "specialised");
  assert.deepEqual(main, ["test:cov:main"]);
  assert.deepEqual([...main, ...rest], coverageShard(names, undefined));
  assert.deepEqual(unknownSuites(join(dirname(runner), ".."), names), []);
  for (const invalid of [[], rest, main, [...names, names[1]]]) {
    assert.throws(() => coverageShard(invalid, "main"), /Invalid coverage shard/);
  }
  assert.throws(() => coverageShard(names, "missing"), /Invalid coverage shard/);
});
