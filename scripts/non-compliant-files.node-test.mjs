// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Non-compliant files list: real git repositories, real TypeDoc, real CLI

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { auditDocumentation } from "./documentation-audit.mjs";
import {
  CATEGORIES,
  documentationDebt,
  fileDigest,
  incomplete,
  isMeasuredSource,
  loadCoverage,
  main,
  readRows,
  render,
  revision,
  scanMarkers,
  trackedFiles,
  unexercisedSources,
} from "./non-compliant-files.mjs";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const script = join(projectRoot, "scripts", "non-compliant-files.mjs");
const ROWS = { coverage: "ROW-C", end_to_end: "ROW-E", docstrings: "ROW-D", markers: "ROW-M" };

/*
 * Marker fixtures are assembled at run time from fragments, so this file is never
 * itself a carrier of the markers it tests.
 */
const lint = ["// eslint", "-disable-next-line no-console", "/* eslint", "-disable */", "// eslint", "-disable-line"];
const types = ["// @ts", "-ignore", "// @ts", "-expect-error", "// @ts", "-nocheck"];
const exclusions = ["/* istanbul", " ignore next */", "/* c8", " ignore start */", "/* v8", " ignore if */", "/* node:coverage", " disable */"];
const tests = [
  "it.sk" + "ip(", "test.on" + "ly(", "describe.sk" + "ip(", "test.describe.on" + "ly(", "test.fix" + "me(",
  "it.to" + "do(", "it.sk" + "ipIf(", "test.ru" + "nIf(", "{ sk" + "ip: true }", "{ on" + "ly: true }", "{ to" + "do: 'x' }",
];
const pairs = (parts) => parts.flatMap((part, index) => (index % 2 ? [] : [part + parts[index + 1]]));

/** Run git in `cwd` and return its trimmed output. */
function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
}

/**
 * Build a real repository: TypeDoc-measured sources, marker carriers and a commit.
 * @returns {string} The repository root.
 */
function makeRepository(t) {
  const root = mkdtempSync(join(tmpdir(), "fluctara-non-compliant-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const directory of ["src/lib", "config", "tests/e2e"]) mkdirSync(join(root, directory), { recursive: true });
  for (const name of ["typedoc.json", "tsconfig.json", "tsconfig.docs.json", "package.json"]) {
    copyFileSync(join(projectRoot, name), join(root, name));
  }
  const options = JSON.parse(readFileSync(join(root, "typedoc.json"), "utf8"));
  options.entryPoints = ["src"];
  writeFileSync(join(root, "typedoc.json"), JSON.stringify(options));
  writeFileSync(join(root, "src/lib/documented.ts"), "/** A documented constant. */\nexport const documented = 1;\n");
  writeFileSync(join(root, "src/lib/bare.ts"), "export const bare = 1;\nexport const plain = 2;\n");
  writeFileSync(join(root, "src/lib/also-bare.ts"), "export const alsoBare = 1;\n");
  writeFileSync(join(root, "src/lib/bare.test.ts"), "export const notMeasured = 3;\n");
  writeFileSync(join(root, "tests/e2e/carrier.spec.ts"), [...pairs(lint), ...pairs(types), ...pairs(exclusions), ...tests].join("\n") + "\n");
  writeFileSync(join(root, "tests/e2e/clean.spec.ts"), "contest.skip(mytest.only(x.describe(this.only())));\n");
  writeFileSync(join(root, "tests/e2e/second.spec.ts"), pairs(types).slice(0, 1).join("\n") + "\n");
  writeFileSync(join(root, "tests/notes.md"), pairs(lint).join("\n") + "\n");
  git(root, "init", "-q");
  git(root, "config", "user.email", "fixture@example.invalid");
  git(root, "config", "user.name", "Fixture");
  // TypeDoc builds source links from the remote, as in the app's own checkout; no network is used.
  git(root, "remote", "add", "origin", "https://github.com/example/fixture.git");
  return root;
}

/** Record the documentation ceiling and commit everything, leaving a clean tree. */
async function commit(root) {
  await auditDocumentation(root, true);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "fixture");
  return git(root, "rev-parse", "HEAD");
}

/** Write a json-summary report and return its path. */
function summary(t, entries) {
  const directory = mkdtempSync(join(tmpdir(), "fluctara-coverage-summary-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "coverage-summary.json");
  writeFileSync(path, JSON.stringify(entries));
  return path;
}

/** One json-summary file entry. */
function counts(statements, branches, functions) {
  const pct = ([total, covered]) => ({ total, covered, skipped: 0, pct: total ? (100 * covered) / total : 100 });
  return { lines: pct(statements), statements: pct(statements), branches: pct(branches), functions: pct(functions) };
}

test("measured sources follow the main coverage include and exclude", () => {
  assert.equal(isMeasuredSource("src/lib/a.ts"), true);
  assert.equal(isMeasuredSource("src/components/B.tsx"), true);
  assert.equal(isMeasuredSource("src/lib/a.test.ts"), false);
  assert.equal(isMeasuredSource("src/app/layout.tsx"), false);
  assert.equal(isMeasuredSource("scripts/x.mjs"), false);
});

test("coverage summaries load with repository paths, gaps rank worst first", (t) => {
  const root = "/work/app";
  const path = summary(t, {
    total: counts([10, 5], [4, 2], [2, 1]),
    "/work/app/src/a.ts": counts([10, 10], [4, 4], [2, 2]),
    "/work/app/src/b.ts": counts([10, 5], [0, 0], [2, 1]),
    "src/c.ts": counts([4, 4], [2, 2], [3, 2]),
    "/work/app/src/d.ts": counts([10, 5], [0, 0], [1, 1]),
    "src/empty.ts": counts([0, 0], [0, 0], [0, 0]),
  });
  const entries = loadCoverage(path, root);
  assert.deepEqual([...entries.keys()], ["src/a.ts", "src/b.ts", "src/c.ts", "src/d.ts", "src/empty.ts"]);
  assert.equal(entries.get("src/empty.ts").percent, 100);
  assert.equal(entries.get("src/b.ts").missingFunctions, 1);
  const gaps = incomplete(entries);
  assert.deepEqual(gaps.map((entry) => entry.path), ["src/b.ts", "src/d.ts", "src/c.ts"]);
  assert.equal(gaps[2].percent, 100, "a function-only gap is still listed");
});

test("malformed coverage reports are refused with their path", (t) => {
  for (const report of [null, 5, [], { files: {} }]) {
    assert.throws(() => loadCoverage(summary(t, report), "/r"), /not a json-summary coverage report/);
  }
  const broken = [
    [{ total: {}, "src/a.ts": { statements: counts([1, 1], [0, 0], [0, 0]).statements } }, /has no branches/],
    [{ total: {}, "src/a.ts": { ...counts([1, 1], [0, 0], [0, 0]), functions: 7 } }, /has no functions/],
    [{ total: {}, "src/a.ts": { ...counts([1, 1], [0, 0], [0, 0]), statements: { total: 1.5, covered: 1 } } }, /invalid statements/],
    [{ total: {}, "src/a.ts": { ...counts([1, 1], [0, 0], [0, 0]), statements: { total: 1, covered: "1" } } }, /invalid statements/],
    [{ total: {}, "src/a.ts": { ...counts([1, 1], [0, 0], [0, 0]), statements: { total: 1, covered: 2 } } }, /invalid statements/],
    [{ total: {}, "src/a.ts": { ...counts([1, 1], [0, 0], [0, 0]), statements: { total: 1, covered: -1 } } }, /invalid statements/],
  ];
  for (const [report, message] of broken) assert.throws(() => loadCoverage(summary(t, report), "/r"), message);
});

test("a module is exercised end to end only when a function ran, or when it has none and loaded", (t) => {
  const endToEnd = loadCoverage(
    summary(t, {
      total: counts([1, 1], [0, 0], [0, 0]),
      "src/called.ts": counts([5, 3], [0, 0], [2, 1]),
      "src/loaded-only.ts": counts([5, 2], [0, 0], [2, 0]),
      "src/constants.ts": counts([3, 3], [0, 0], [0, 0]),
      "src/never-ran.ts": counts([3, 0], [0, 0], [0, 0]),
    }),
    "/r",
  );
  const sources = ["src/never-loaded.ts", "src/called.ts", "src/loaded-only.ts", "src/constants.ts", "src/never-ran.ts"];
  assert.deepEqual(unexercisedSources(sources, endToEnd), ["src/loaded-only.ts", "src/never-loaded.ts", "src/never-ran.ts"]);
});

test("markers are counted by kind in tracked scripts only", async (t) => {
  const root = makeRepository(t);
  await commit(root);
  writeFileSync(join(root, "tests/untracked.spec.ts"), pairs(lint).join("\n"));
  const files = trackedFiles(root);
  assert.ok(files.includes("tests/notes.md") && !files.includes("tests/untracked.spec.ts"));
  const found = scanMarkers(root, files);
  assert.deepEqual([...found.keys()], ["tests/e2e/carrier.spec.ts", "tests/e2e/second.spec.ts"]);
  assert.deepEqual(Object.fromEntries(found.get("tests/e2e/second.spec.ts")), { "type-check suppression": 1 });
  assert.deepEqual(Object.fromEntries(found.get("tests/e2e/carrier.spec.ts")), {
    "lint suppression": 3,
    "type-check suppression": 3,
    "coverage exclusion": 4,
    "skipped or focused test": 11,
  });
  assert.deepEqual([...scanMarkers(projectRoot, ["scripts/non-compliant-files.mjs", "scripts/non-compliant-files.node-test.mjs"])], []);
});

test("documentation debt is what docs:audit measures, per file", async (t) => {
  const root = makeRepository(t);
  await commit(root);
  const debt = await documentationDebt(root);
  assert.deepEqual([...debt], [["src/lib/also-bare.ts", 1], ["src/lib/bare.ts", 2]]);
});

test("the revision is marked when the tree has changes, and git failures are raised", async (t) => {
  const root = makeRepository(t);
  const head = await commit(root);
  assert.equal(revision(root), head);
  writeFileSync(join(root, "src/lib/bare.ts"), "export const bare = 1;\n");
  assert.equal(revision(root), `${head}+changes`);
  const outside = mkdtempSync(join(tmpdir(), "fluctara-no-git-"));
  t.after(() => rmSync(outside, { recursive: true, force: true }));
  assert.throws(() => revision(outside));
});

test("tracking rows must name every heading", (t) => {
  const write = (value) => summary(t, value);
  assert.deepEqual(readRows(write(ROWS)), ROWS);
  assert.deepEqual(CATEGORIES, Object.keys(ROWS));
  assert.throws(() => readRows(write(null)), /no tracking row for coverage, end_to_end, docstrings, markers/);
  assert.throws(() => readRows(write({ ...ROWS, markers: "" })), /no tracking row for markers/);
  assert.throws(() => readRows(write({ coverage: "C", docstrings: "D", markers: "M" })), /no tracking row for end_to_end/);
});

test("an empty measurement renders every heading as clean or not measured", () => {
  const text = render({
    inputs: { revision: "abc", coverage: "sha256:1", endToEnd: null },
    coverage: [],
    endToEnd: null,
    docstrings: new Map(),
    markers: new Map(),
    rows: ROWS,
  });
  assert.match(text, /End-to-end coverage report:\*\* `not supplied`/);
  assert.match(text, /Every measured file is fully covered\./);
  assert.match(text, /Not measured: no end-to-end coverage report was supplied\. Tracked in `ROW-E`\./);
  assert.match(text, /No undocumented public item\./);
  assert.match(text, /No marker\.\n$/);
  const measured = render({
    inputs: { revision: "abc", coverage: "sha256:1", endToEnd: "sha256:2" },
    coverage: [],
    endToEnd: [],
    docstrings: new Map(),
    markers: new Map(),
    rows: ROWS,
  });
  assert.match(measured, /0 source modules\. A module counts as exercised/);
  assert.doesNotMatch(measured, /^- `/m);
});

test("the CLI writes the list from real measurements and names its exact inputs", async (t) => {
  const root = makeRepository(t);
  const head = await commit(root);
  const coverage = summary(t, {
    total: counts([4, 3], [2, 1], [1, 1]),
    [join(root, "src/lib/bare.ts")]: counts([4, 3], [2, 1], [1, 1]),
    [join(root, "src/lib/documented.ts")]: counts([1, 1], [0, 0], [0, 0]),
  });
  const endToEnd = summary(t, { total: counts([1, 1], [0, 0], [0, 0]), "src/lib/documented.ts": counts([1, 1], [0, 0], [0, 0]) });
  const rows = summary(t, ROWS);
  const output = join(mkdtempSync(join(tmpdir(), "fluctara-list-")), "list.md");
  t.after(() => rmSync(dirname(output), { recursive: true, force: true }));

  const written = await main(["--coverage-json", coverage, "--e2e-coverage-json", endToEnd, "--rows", rows, "--output", output], root);
  assert.equal(written, output);
  const text = readFileSync(output, "utf8");
  const sha = (path) => "sha256:" + createHash("sha256").update(readFileSync(path)).digest("hex");
  assert.equal(fileDigest(coverage), sha(coverage));
  assert.ok(text.includes(`- **Source revision:** \`${head}\``));
  assert.ok(text.includes(`- **Main suite coverage report:** \`${sha(coverage)}\``));
  assert.ok(text.includes(`- **End-to-end coverage report:** \`${sha(endToEnd)}\``));
  assert.ok(text.includes("## Coverage below 100 % (1 files) — tracked in `ROW-C`"));
  assert.ok(text.includes("| `src/lib/bare.ts` | 66.67 % | 1 of 4 | 1 of 2 | 0 of 1 |"));
  assert.ok(text.includes("2 source modules.") && text.includes("- `src/lib/also-bare.ts`\n- `src/lib/bare.ts`"));
  assert.ok(text.includes("## Undocumented public items (3 in 2 files) — tracked in `ROW-D`"));
  assert.ok(text.includes("| `src/lib/bare.ts` | 2 |"));
  assert.ok(text.includes("## Suppression and exclusion markers (22 in 2 files) — tracked in `ROW-M`"));
  assert.ok(text.includes("| `tests/e2e/second.spec.ts` | type-check suppression ×1 |"));
  assert.ok(
    text.includes(
      "| `tests/e2e/carrier.spec.ts` | coverage exclusion ×4, lint suppression ×3, skipped or focused test ×11, type-check suppression ×3 |",
    ),
  );

  await main(["--coverage-json", coverage, "--rows", rows, "--output", output], root);
  assert.ok(readFileSync(output, "utf8").includes("Not measured: no end-to-end coverage report was supplied."));
  await assert.rejects(main(["--rows", rows, "--output", output], root), /--coverage-json is required/);
  await assert.rejects(main(["--coverage-json", coverage, "--output", output], root), /--rows is required/);
  await assert.rejects(main(["--coverage-json", coverage, "--rows", rows], root), /--output is required/);
  await assert.rejects(main(["--unknown"], root), /Unknown option/);
});

test("the program reports its result and its failures", async (t) => {
  const root = makeRepository(t);
  await commit(root);
  const rows = summary(t, ROWS);
  const coverage = summary(t, { total: counts([1, 1], [0, 0], [0, 0]) });
  const output = join(dirname(rows), "list.md");
  const args = [script, "--coverage-json", coverage, "--rows", rows, "--output", output, "--root", root];
  const ok = spawnSync(process.execPath, args, { cwd: projectRoot, encoding: "utf8", timeout: 120_000 });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim(), `wrote ${output}`);
  assert.ok(readFileSync(output, "utf8").includes("## Undocumented public items (3 in 2 files)"));
  const failed = spawnSync(process.execPath, [script, "--coverage-json", coverage], { cwd: projectRoot, encoding: "utf8" });
  assert.equal(failed.status, 1);
  assert.match(failed.stderr, /Error: --rows is required/);
  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: projectRoot,
    encoding: "utf8",
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "", "importing the module runs nothing");
});
