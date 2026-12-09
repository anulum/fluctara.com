// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests of the commit subject form check

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

import { SUBJECT_LIMIT, SUBJECT_TYPES, checkSubject, main } from "./check-commit-subject.mjs";

const SCRIPT = fileURLToPath(new URL("./check-commit-subject.mjs", import.meta.url));
const BODY = "\n\nSeat: a123\nAuthored by Anulum Fortis & Arcane Sapience (protoscience@anulum.li)\n";
const created = [];
const messageFile = (text) => {
  const dir = mkdtempSync(join(tmpdir(), "subject-"));
  created.push(dir);
  const path = join(dir, "COMMIT_EDITMSG");
  writeFileSync(path, text);
  return path;
};

// The message files live in per-test directories under the system temporary directory; remove them.
after(() => {
  for (const dir of created) rmSync(dir, { recursive: true, force: true });
});

for (const subject of [
  "feat!: drop the legacy route",
  "docs(privacy,billing): document the stores",
  "revert: undo the cache change",
  "Merge branch 'release' into main",
  'Revert "fix(hooks): retain attribution"',
  "fixup! fix(hooks): retain attribution",
]) {
  test(`accepts ${subject}`, () => assert.doesNotThrow(() => checkSubject(subject + BODY)));
}

test("skips the comment lines Git strips", () => {
  assert.doesNotThrow(() => checkSubject("# Please enter the message\r\nfix(hooks): skip comments" + BODY));
});

for (const [subject, reason] of [
  ["Harden the hook installer", /Conventional Commits/u],
  ["feature(hooks): add the subject check", /unknown commit type 'feature'/u],
  ["fix(hooks): end with a full stop.", /full stop/u],
  ["fix(hooks): end with a space ", /whitespace/u],
  ["fix: " + "x".repeat(SUBJECT_LIMIT), /longer than 100/u],
  ["# only a comment", /no subject/u],
]) {
  test(`holds ${subject.slice(0, 40)}`, () => assert.throws(() => checkSubject(subject + "\n"), reason));
}

test("the type list is the backend's", () => {
  assert.deepEqual(
    [...SUBJECT_TYPES],
    ["bench", "build", "chore", "ci", "docs", "feat", "fix", "perf", "refactor", "revert", "style", "test"],
  );
});

test("main reads the message file and reports a hold", () => {
  const lines = [];
  assert.equal(main([messageFile("fix(hooks): pass" + BODY)], (line) => lines.push(line)), 0);
  assert.equal(main([messageFile("Free-form subject" + BODY)], (line) => lines.push(line)), 1);
  assert.equal(main([], (line) => lines.push(line)), 1);
  assert.match(lines[0], /^Commit subject review hold: the subject must read/u);
  assert.match(lines[1], /usage: check-commit-subject\.mjs <message-file>/u);
});

test("the CLI entry point checks the file it is given and stays silent on import", () => {
  const good = spawnSync(process.execPath, [SCRIPT, messageFile("feat: add" + BODY)], { encoding: "utf8" });
  assert.equal(good.status, 0);
  assert.equal(good.stderr, "");
  const bad = spawnSync(process.execPath, [SCRIPT, messageFile("Free-form" + BODY)], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /review hold/u);
  assert.ok(readFileSync(SCRIPT, "utf8").includes("process.exitCode = main()"));
});
