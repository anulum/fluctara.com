// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Frontend function complexity limits

import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Linter } from "eslint";
import nextTs from "eslint-config-next/typescript";
import { DEV_IMMUTABLE_WORKLET_PREFIX } from "./write-module-integrity.mjs";

const limit = 10;
const parser = nextTs.find((config) => config.languageOptions?.parser).languageOptions.parser;
const config = {
  files: ["**/*.{js,cjs,mjs,jsx,ts,cts,mts,tsx}"],
  languageOptions: { parser },
  // Include simple functions too, so sibling ordinals survive threshold crossings.
  rules: { complexity: ["error", 0] },
};

/** The development build and the test runner copy the public modules here under content hashes. */
const copies = "public" + DEV_IMMUTABLE_WORKLET_PREFIX;

/** Match production code, including browser worklets and build tools. */
function sources(root) {
  return ["src", "public", "scripts"].flatMap((tree) =>
    readdirSync(join(root, tree), { recursive: true })
      .map((name) => name.replaceAll("\\", "/"))
      .filter((name) => /\.[cm]?[jt]sx?$/.test(name) &&
        !/(?:\.(?:test|spec|node-test|d)|-self-test)\.[cm]?[jt]sx?$/.test(name))
      .map((name) => tree + "/" + name)
      .filter((name) => !name.startsWith(copies)),
  ).sort();
}

/** Use the callee name without serialising the code of a chained expression. */
function callLabel(callee) {
  return callee.name ?? callee.property?.name ?? "call";
}

/** Keep function identities stable under line moves and distinguish enclosing objects. */
function binding(node, source) {
  if (node.id?.name) return node.id.name;
  if (node.key) return source.getText(node.key);
  if (node.type === "AssignmentExpression") return source.getText(node.left);
  if (node.type === "CallExpression") return callLabel(node.callee) + "()";
  if (node.type === "JSXAttribute") return source.getText(node.name);
  if (node.type === "ArrowFunctionExpression") return "=>";
  return "";
}

/** Qualify the reported function head, counting repeated anonymous callbacks separately. */
function identity(source, message, occurrences) {
  const index = source.getIndexFromLoc({ line: message.line, column: message.column - 1 });
  const node = source.getNodeByRangeIndex(index);
  const scope = [...source.getAncestors(node), node].map((part) => binding(part, source)).filter(Boolean);
  const name = scope.join(".") || message.message.split(" has a complexity")[0];
  const ordinal = (occurrences.get(name) ?? 0) + 1;
  occurrences.set(name, ordinal);
  return ordinal === 1 ? name : name + "#" + ordinal;
}

/** Read classic ESLint scores without trusting file-level disable comments. */
function measureFile(linter, file, text, scores) {
  const messages = linter.verify(text, config, { filename: file, allowInlineConfig: false });
  const occurrences = new Map();
  for (const message of messages) {
    const match = / has a complexity of (\d+)\. Maximum allowed is 0\.$/.exec(message.message);
    if (message.ruleId !== "complexity" || !match) {
      throw new Error(file + ":" + message.line + " " + message.message);
    }
    const name = identity(linter.getSourceCode(), message, occurrences);
    const score = Number(match[1]);
    if (score > limit) scores.set(file + ":" + name, score);
  }
}

/**
 * Measure each production function above the default limit using ESLint.
 * @param {string} root Project root containing src, public and scripts.
 * @returns {Record<string, number>} Sorted per-function complexity scores.
 */
export function measureComplexity(root) {
  const linter = new Linter();
  const scores = new Map();
  const files = sources(root);
  if (!files.length) throw new Error("No production sources found");
  for (const file of files) measureFile(linter, file, readFileSync(join(root, file), "utf8"), scores);
  return Object.fromEntries([...scores].sort(([a], [b]) => a < b ? -1 : 1));
}

/** Reject malformed limits before comparing scores or writing a lower baseline. */
function validateBaseline(baseline) {
  if (!baseline || typeof baseline !== "object" || Array.isArray(baseline)) {
    throw new Error("Expected a complexity baseline object");
  }
  for (const [name, score] of Object.entries(baseline)) {
    if (!Number.isSafeInteger(score) || score <= limit) throw new Error("Invalid ceiling for " + name);
  }
}

/**
 * Reject new debt and require improvements to become the new ceiling.
 * @param {Record<string, number>} measured Current scores above ten.
 * @param {Record<string, number>} baseline Previously reviewed scores.
 * @param {boolean} update Whether the caller will persist improvements.
 */
export function checkLimits(measured, baseline, update) {
  validateBaseline(baseline);
  const errors = [];
  for (const [name, score] of Object.entries(measured)) {
    const ceiling = baseline[name] ?? limit;
    if (score > ceiling) errors.push(name + " complexity " + score + " exceeds " + ceiling);
  }
  for (const [name, score] of Object.entries(baseline)) {
    if (!update && score > (measured[name] ?? limit)) errors.push(name + " improved, run pnpm complexity --update");
  }
  if (errors.length) throw new Error(errors.join("\n"));
}

/**
 * Compare the proposed baseline with the pull request base or pre-push commit.
 * @param {string} root Project root.
 * @param {string} revision Full Git object ID from the CI event.
 * @param {Record<string, number>} proposed Proposed per-function ceilings.
 */
export function checkRevision(root, revision, proposed) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("Invalid base revision");
  const file = "config/complexity-baseline.json";
  const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });
  // The commit before the first adoption of this check has no baseline.
  if (!git("ls-tree", "--name-only", revision, "--", file).trim()) return;
  const previous = JSON.parse(git("show", revision + ":" + file));
  checkLimits(proposed, previous, true);
}

/**
 * Run the gate or lower the baseline after a successful comparison.
 * @param {string} root Project root.
 * @param {string[]} args Optional --measure or --update.
 * @param {string} [revision] Base commit used by CI to prevent raised ceilings.
 * @returns {string} Measurement JSON or a summary for the build log.
 */
export function runComplexity(root, args, revision) {
  if (args.length && !["--measure", "--update"].includes(args.join(" "))) throw new Error("Invalid complexity command");
  const scores = measureComplexity(root);
  const json = JSON.stringify(scores, null, 2);
  if (args[0] === "--measure") return json;
  const path = join(root, "config/complexity-baseline.json");
  const baseline = JSON.parse(readFileSync(path, "utf8"));
  const update = args[0] === "--update";
  checkLimits(scores, baseline, update);
  if (revision !== undefined) checkRevision(root, revision, scores);
  if (update) writeFileSync(path, json + "\n");
  return "Complexity passed (functions above " + limit + " = " + Object.keys(scores).length + ")";
}

if (import.meta.main) console.log(runComplexity(join(import.meta.dirname, ".."), process.argv.slice(2), process.env.COMPLEXITY_BASE));
