#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Commit subject form check (Conventional Commits), run by the commit-msg hook

/**
 * Holds the subject of the commit being written to Conventional Commits:
 * `type(scope)!: description`, at most 100 characters, no trailing whitespace and no final
 * full stop, with the type from a fixed list. Lines Git strips as comments are skipped, and
 * the subjects Git writes itself (merges, reverts, autosquash markers) pass unchanged. The
 * check applies to new messages only; published history keeps its subjects. The rules match
 * the backend's commit-msg hook.
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Conventional Commits types a new subject may use. */
export const SUBJECT_TYPES = Object.freeze([
  "bench", "build", "chore", "ci", "docs", "feat", "fix", "perf", "refactor", "revert", "style", "test",
]);
/** Longest subject line accepted. */
export const SUBJECT_LIMIT = 100;
const SUBJECT = /^(?<type>[a-z]+)(?:\((?<scope>[a-z0-9][a-z0-9.,/_-]*)\))?!?: (?<description>\S.*)$/u;
const GENERATED = ["Merge ", 'Revert "', "fixup! ", "squash! ", "amend! "];

/**
 * Check the subject of a complete commit message.
 *
 * @param {string} message The complete message as Git hands it to the commit-msg hook.
 * @throws {Error} When the subject is missing, too long, not of the form, of an unknown type,
 *   or ends in whitespace or a full stop.
 */
export function checkSubject(message) {
  const subject = message.split(/\r?\n/u).find((line) => line.trim() && !line.startsWith("#")) ?? "";
  if (!subject) throw new Error("the message has no subject");
  if (GENERATED.some((prefix) => subject.startsWith(prefix))) return;
  if (subject.length > SUBJECT_LIMIT) throw new Error(`the subject is longer than ${SUBJECT_LIMIT} characters`);
  const match = SUBJECT.exec(subject);
  if (!match) throw new Error("the subject must read 'type(scope): description' (Conventional Commits)");
  const { type, description } = match.groups;
  if (!SUBJECT_TYPES.includes(type)) {
    throw new Error(`unknown commit type '${type}'; use one of ${SUBJECT_TYPES.join(", ")}`);
  }
  if (description !== description.trimEnd() || subject.endsWith(".")) {
    throw new Error("the description must not end in whitespace or a full stop");
  }
}

/**
 * Run the check on a message file.
 *
 * @param {string[]} argv The message file path, as the commit-msg hook passes it.
 * @param {(line: string) => void} report Where a refusal is written.
 * @returns {number} Zero when the subject passes, one when it is held.
 */
export function main(argv = process.argv.slice(2), report = (line) => console.error(line)) {
  try {
    if (argv.length !== 1) throw new Error("usage: check-commit-subject.mjs <message-file>");
    checkSubject(readFileSync(argv[0], "utf8"));
    return 0;
  } catch (error) {
    report(`Commit subject review hold: ${error.message}`);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
