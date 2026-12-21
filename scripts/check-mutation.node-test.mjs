// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The mutation ratchet refuses falling, missing and unjudged results
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { main, regressions, scores } from "./check-mutation.mjs";

const report = (files) => ({
  files: Object.fromEntries(Object.entries(files).map(([path, statuses]) => [path, {
    mutants: statuses.map((status, id) => ({ id: String(id), status, location: { start: { line: id + 1, column: 1 } } })),
  }])),
});

test("counts killed and timed-out mutants as caught, survivors and uncovered ones as missed", () => {
  assert.deepEqual(scores(report({ "b.ts": ["Killed"], "a.ts": ["Killed", "Timeout", "RuntimeError", "Survived", "CompileError", "NoCoverage"] })), {
    "a.ts": { caught: 2, valid: 4 },
    "b.ts": { caught: 1, valid: 1 },
  });
});

test("refuses silenced, unfinished and empty results", () => {
  for (const status of ["Ignored", "Pending"]) {
    assert.throws(() => scores(report({ "a.ts": ["Killed", status] })), new RegExp(`a\\.ts:2: mutant 1 is ${status}`));
  }
  for (const nothing of [[], ["RuntimeError"]]) {
    assert.throws(() => scores(report({ "a.ts": nothing })), /holds no valid mutants/);
  }
});

test("compares exact shares per module and names every regression", () => {
  const baseline = { "a.ts": { caught: 2, valid: 3 }, "gone.ts": { caught: 1, valid: 1 } };
  assert.deepEqual(regressions({ "a.ts": { caught: 4, valid: 6 }, "gone.ts": { caught: 1, valid: 1 } }, baseline), []);
  assert.deepEqual(regressions({ "a.ts": { caught: 3, valid: 5 }, "new.ts": { caught: 1, valid: 2 } }, baseline), [
    "a.ts: caught 3/5, baseline 2/3",
    "gone.ts: missing from the mutation report",
    'new.ts: no baseline; add {"caught":1,"valid":2} after review',
  ]);
});

test("measures, passes and fails through the command", () => {
  const lines = [];
  const log = { log: (line) => lines.push(line), error: (line) => lines.push(line) };
  const files = {
    "output/mutation/mutation.json": report({ "a.ts": ["Killed", "Survived"] }),
    "config/mutation-baseline.json": { "a.ts": { caught: 1, valid: 2 } },
  };
  const read = (path) => files[path];
  assert.equal(main(["--measure"], read, log), 0);
  assert.deepEqual(JSON.parse(lines.pop()), files["config/mutation-baseline.json"]);
  assert.equal(main([], read, log), 0);
  assert.equal(lines.pop(), "Mutation ratchet passed: a.ts 1/2");
  files["config/mutation-baseline.json"]["a.ts"].caught = 2;
  assert.equal(main([], read, log), 1);
  assert.equal(lines.pop(), "a.ts: caught 1/2, baseline 2/2");
});

test("exits with the verdict when run as a script", () => {
  const root = mkdtempSync(join(tmpdir(), "mutation-ratchet-"));
  try {
    for (const folder of ["output/mutation", "config"]) mkdirSync(join(root, folder), { recursive: true });
    writeFileSync(join(root, "output/mutation/mutation.json"), JSON.stringify(report({ "a.ts": ["Killed"] })));
    const script = resolve("scripts/check-mutation.mjs");
    const baseline = execFileSync(process.execPath, [script, "--measure"], { cwd: root, encoding: "utf8" });
    writeFileSync(join(root, "config/mutation-baseline.json"), baseline);
    assert.equal(spawnSync(process.execPath, [script], { cwd: root }).status, 0);
    writeFileSync(join(root, "output/mutation/mutation.json"), JSON.stringify(report({ "a.ts": ["Survived"] })));
    assert.equal(spawnSync(process.execPath, [script], { cwd: root }).status, 1);
  } finally {
    rmSync(root, { recursive: true });
  }
});
