// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Diff-aware TypeScript native-documentation gate
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Trees whose changed exported declarations need JSDoc. */
export const DOCUMENTED_TREES = ["src", "scripts"];
/** Source files the gate reads: TypeScript and JavaScript modules. */
export const DOCUMENTED_FILE = /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/;
const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/;
const PUBLIC_DECLARATION =
  /^\s*export\s+(?:default\s+)?(?:async\s+)?(?:function|class|interface|type|enum|const|let|var)\s+([A-Za-z_$][\w$]*)/;

/** Return whether a declaration is immediately preceded by a JSDoc block. */
function hasJsDoc(lines, declarationIndex) {
  const prefix = lines.slice(Math.max(0, declarationIndex - 24), declarationIndex).join("\n");
  const close = prefix.lastIndexOf("*/");
  if (close < 0 || prefix.lastIndexOf("/**", close - 1) < 0) return false;
  return prefix
    .slice(close + 2)
    .split("\n")
    .every((line) => line.trim() === "" || /^@[A-Za-z_$]/.test(line.trim()));
}

/** Find changed exported TypeScript signatures without JSDoc. */
export function typeScriptFindings(source, changed, path = "fixture.ts") {
  const lines = source.split(/\r?\n/);
  const findings = [];
  lines.forEach((line, index) => {
    const match = PUBLIC_DECLARATION.exec(line);
    if (!match) return;
    let end = index;
    while (
      end + 1 < lines.length &&
      !lines[end].includes("{") &&
      !lines[end].includes("=") &&
      !lines[end].includes(";")
    ) {
      end += 1;
    }
    const signatureChanged = Array.from(changed).some(
      (lineNumber) => lineNumber >= index + 1 && lineNumber <= end + 1,
    );
    if (signatureChanged && !hasJsDoc(lines, index)) {
      findings.push({ path, line: index + 1, symbol: match[1] });
    }
  });
  return findings;
}

/** Prove the checker rejects an undocumented export and accepts a documented one. */
export function runSelfTest() {
  const broken = "export function exposed(value: number): number { return value; }\n";
  const documented =
    "/** Return the supplied value. */\n" +
    "export function exposed(value: number): number { return value; }\n";
  if (typeScriptFindings(broken, new Set([1])).length !== 1) {
    throw new Error("broken TypeScript fixture was not rejected");
  }
  if (typeScriptFindings(documented, new Set([2])).length !== 0) {
    throw new Error("documented TypeScript fixture was rejected");
  }
}

function git(root, args) {
  // A release push can span many commits; Git's diff may exceed Node's 1 MiB default.
  return execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function resolveBase(root, requested) {
  let candidate = requested || "HEAD^";
  if (/^0+$/.test(candidate)) candidate = "HEAD^";
  const valid = spawnSync("git", ["cat-file", "-e", `${candidate}^{commit}`], {
    cwd: root,
    stdio: "ignore",
  }).status;
  if (valid !== 0) throw new Error(`native-doc gate cannot resolve base commit: ${candidate}`);
  return candidate;
}

function changedLines(root, base) {
  // Application source and the build/CI scripts both export public functions.
  const diff = git(root, ["diff", "--no-ext-diff", "--unified=0", base, "--", ...DOCUMENTED_TREES]);
  const result = new Map();
  let current = null;
  let newLine = 0;
  for (const line of diff.split(/\r?\n/)) {
    if (line.startsWith("+++ b/")) {
      current = line.slice(6);
      if (!result.has(current)) result.set(current, new Set());
      continue;
    }
    const hunk = HUNK.exec(line);
    if (hunk) {
      newLine = Number(hunk[1]);
      continue;
    }
    if (!current || line.startsWith("---")) continue;
    if (line.startsWith("+")) {
      result.get(current).add(newLine);
      newLine += 1;
    } else if (!line.startsWith("-")) {
      newLine += 1;
    }
  }
  return result;
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function main() {
  runSelfTest();
  console.log("native-doc negative control: PASS (TypeScript)");
  if (process.argv.includes("--self-test")) return 0;

  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const base = resolveBase(root, argument("--base") || process.env.NATIVE_DOCS_BASE);
  const findings = [];
  let checked = 0;
  for (const [relative, changed] of changedLines(root, base)) {
    if (!DOCUMENTED_FILE.test(relative)) continue;
    const source = readFileSync(resolve(root, relative), "utf8");
    findings.push(...typeScriptFindings(source, changed, relative));
    checked += 1;
  }
  if (findings.length) {
    findings.forEach((finding) => {
      console.error(
        `${finding.path}:${finding.line}: undocumented public API \`${finding.symbol}\``,
      );
    });
    console.error(`native-doc gate: FAIL (${findings.length} undocumented public APIs)`);
    return 1;
  }
  console.log(`native-doc gate: PASS (${checked} changed source files checked against ${base})`);
  return 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
