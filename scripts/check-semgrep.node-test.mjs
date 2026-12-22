// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara Frontend — The Semgrep comparison accepts only reviewed findings

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { problems, REVIEWED } from "./check-semgrep.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const reviewed = JSON.parse(readFileSync(REVIEWED, "utf8"));
/** Build a report in the engine's form from `[rule, path, line]` matches. */
const scan = (matches, errors = []) => ({
  results: matches.map(([check_id, path, line]) => ({ check_id, path, start: { line } })),
  errors: errors.map((path) => ({ path, message: `Timeout on ${path}\n` })),
  paths: { scanned: ["a.ts"] },
});
/** The matches of exactly the reviewed findings of this repository. */
const known = reviewed.findings.flatMap(({ rule, path, count }) =>
  Array.from({ length: count }, (_, line) => [rule, path, line]),
);

test("exactly the reviewed findings pass", () => {
  assert.deepEqual(problems(scan(known), reviewed), []);
});

test("a new finding and one match too many are named with their lines", () => {
  const one = { findings: [{ rule: "r", path: "a.ts", count: 1 }] };
  assert.deepEqual(problems(scan([["r", "a.ts", 4], ["r", "a.ts", 9], ["new", "b.ts", 7]]), one), [
    "a.ts: r matches lines 4, 9; 1 reviewed",
    "b.ts: new matches lines 7; 0 reviewed",
  ]);
});

test("an entry that no longer matches is refused unless the file was unfinished", () => {
  const two = { findings: [{ rule: "r", path: "a.ts", count: 2 }] };
  assert.deepEqual(problems(scan([["r", "a.ts", 1]]), two), ["a.ts: r matches 1 times, but 2 are listed as reviewed"]);
  assert.deepEqual(problems(scan([]), two), ["a.ts: r matches 0 times, but 2 are listed as reviewed"]);
  assert.deepEqual(problems(scan([], ["a.ts"]), two), []);
});

test("a scan of nothing is refused", () => {
  assert.deepEqual(problems({ ...scan([]), paths: { scanned: [] } }, reviewed), ["the scan covered no file"]);
});

test("the command reports the differences and fails", (t) => {
  const folder = mkdtempSync(join(tmpdir(), "semgrep-"));
  t.after(() => rmSync(folder, { recursive: true }));
  const run = (report) => {
    writeFileSync(join(folder, "scan.json"), JSON.stringify(report));
    return spawnSync(process.execPath, [join(ROOT, "scripts/check-semgrep.mjs"), join(folder, "scan.json")], { encoding: "utf8" });
  };
  const clean = run(scan(known));
  assert.deepEqual([clean.status, clean.stdout, clean.stderr], [0, `1 files, ${known.length} findings\n`, ""]);
  const failed = run(scan([...known, ["r", "b.ts", 3]], ["a.ts"]));
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /^note: a\.ts: Timeout on a\.ts\n/);
  assert.equal(failed.stderr, "b.ts: r matches lines 3; 0 reviewed\n");
});

test("every entry has a reason and names an existing file once", () => {
  const names = reviewed.findings.map(({ rule, path }) => `${path} ${rule}`);
  assert.equal(new Set(names).size, names.length);
  for (const { path, count, reason } of reviewed.findings) {
    assert.ok(existsSync(join(ROOT, path)), path);
    assert.ok(count > 0, path);
    assert.match(reason, /^[A-Z].{30,}\.$/, path);
  }
});
