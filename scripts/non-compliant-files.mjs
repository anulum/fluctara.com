// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — List of the files that do not yet meet the quality requirements

/**
 * Write the list of files that do not yet meet the app's quality requirements.
 *
 * Every publication refreshes this list, so the quality ratchet works from
 * measurements rather than from memory. One file can appear under several
 * headings, each with its own numbers:
 *
 * - **coverage**: statements, branches or functions the main suite does not
 *   reach, read from its `json-summary` coverage report;
 * - **end-to-end**: source modules that no end-to-end run exercises, read from a
 *   `json-summary` coverage report of the end-to-end run alone; without that
 *   report the heading says it was not measured;
 * - **docstrings**: undocumented public items per file, as `docs:audit` measures
 *   them with TypeDoc's native validation;
 * - **markers**: exclusion and suppression markers still present in tracked
 *   scripts, sources and tests.
 *
 * Each heading carries the tracking-row identifier the caller maps to it. The
 * mapping is passed in because tracking identifiers are private. The tool only
 * measures and reports; it never edits a gate.
 *
 * Usage: `node scripts/non-compliant-files.mjs --coverage-json <main summary>
 * [--e2e-coverage-json <e2e summary>] --rows <rows.json> --output <list.md> [--root <checkout>]`.
 *
 * @module
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { auditDocumentation } from "./documentation-audit.mjs";

const rootDirectory = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Headings in report order; each is the key its tracking row is mapped under. */
export const CATEGORIES = Object.freeze(["coverage", "end_to_end", "docstrings", "markers"]);

/** Script and source suffixes the marker scan reads. */
export const SCRIPT_SUFFIXES = Object.freeze([".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx"]);

/**
 * Suppression and exclusion markers, each with the kind it is reported as.
 * Every pattern is written so that it does not itself spell a marker, so this
 * file never trips a plain-text marker scan.
 */
export const MARKERS = Object.freeze([
  ["lint suppression", /eslint-(?:disable)/g],
  ["type-check suppression", /@ts-(?:ignore|expect-error|nocheck)\b/g],
  ["coverage exclusion", /\/\*\s*(?:istanbul|c8|v8)\s+ignore\b|\/\*\s*node:coverage\s+(?:ignore|disable)\b/g],
  [
    "skipped or focused test",
    /\b(?:it|test|describe|suite|bench)(?:\.describe)?\.(?:skip|only|fixme|todo|skipIf|runIf)\b|\{\s*(?:skip|only|todo)\s*:/g,
  ],
]);

/**
 * Whether a repository path is a source module that the main coverage suite
 * measures, matching the `include` and `exclude` of `config/test/vitest.config.ts`.
 * @param {string} path Repository-relative POSIX path.
 * @returns {boolean} True for measured source modules.
 */
export function isMeasuredSource(path) {
  return /^src\/.+\.(?:ts|tsx)$/.test(path) && !/\.test\.(?:ts|tsx)$/.test(path) && path !== "src/app/layout.tsx";
}

/**
 * Return `sha256:<hex>` of a file, so a report names the exact input it read.
 * @param {string} path File to hash.
 * @returns {string} The digest with its algorithm prefix.
 */
export function fileDigest(path) {
  return "sha256:" + createHash("sha256").update(readFileSync(path)).digest("hex");
}

/**
 * @typedef {object} CoverageEntry Coverage of one measured file.
 * @property {string} path Repository-relative path.
 * @property {number} statements Statements measured.
 * @property {number} missingStatements Statements never run.
 * @property {number} branches Branches measured.
 * @property {number} missingBranches Branches never taken.
 * @property {number} functions Functions measured.
 * @property {number} missingFunctions Functions never called.
 * @property {number} functionsRun Functions called at least once.
 * @property {number} statementsRun Statements run at least once.
 * @property {number} percent Statements and branches covered, together, in percent.
 */

/**
 * Read one metric of a `json-summary` file entry.
 * @param {string} source Report path, for the error message.
 * @param {string} name File the entry belongs to.
 * @param {Record<string, unknown>} entry The file's summary.
 * @param {string} metric Metric name.
 * @returns {{ total: number, covered: number }} Total and covered counts.
 */
function metric(source, name, entry, metric) {
  const value = entry[metric];
  if (!value || typeof value !== "object") throw new Error(`${source}: ${name} has no ${metric}`);
  const { total, covered } = /** @type {{ total: unknown, covered: unknown }} */ (value);
  if (!Number.isSafeInteger(total) || !Number.isSafeInteger(covered) || covered > total || covered < 0) {
    throw new Error(`${source}: ${name} has an invalid ${metric} count`);
  }
  return { total: Number(total), covered: Number(covered) };
}

/**
 * Read a `json-summary` coverage report into one entry per measured file.
 * @param {string} path Report written by the `json-summary` reporter.
 * @param {string} root Repository work tree the report's absolute paths are relative to.
 * @returns {Map<string, CoverageEntry>} Every measured file, complete or not, keyed by repository path.
 */
export function loadCoverage(path, root) {
  const report = JSON.parse(readFileSync(path, "utf8"));
  if (!report || typeof report !== "object" || Array.isArray(report) || !("total" in report)) {
    throw new Error(`${path}: not a json-summary coverage report (no total)`);
  }
  /** @type {Map<string, CoverageEntry>} */
  const entries = new Map();
  for (const [name, entry] of Object.entries(report)) {
    if (name === "total") continue;
    const statements = metric(path, name, entry, "statements");
    const branches = metric(path, name, entry, "branches");
    const functions = metric(path, name, entry, "functions");
    const key = isAbsolute(name) ? relative(root, name).replaceAll("\\", "/") : name;
    const measured = statements.total + branches.total;
    entries.set(key, {
      path: key,
      statements: statements.total,
      missingStatements: statements.total - statements.covered,
      branches: branches.total,
      missingBranches: branches.total - branches.covered,
      functions: functions.total,
      missingFunctions: functions.total - functions.covered,
      functionsRun: functions.covered,
      statementsRun: statements.covered,
      percent: measured ? (100 * (statements.covered + branches.covered)) / measured : 100,
    });
  }
  return entries;
}

/**
 * Return the files with at least one unreached statement, branch or function.
 * @param {Map<string, CoverageEntry>} entries Measured files.
 * @returns {CoverageEntry[]} Lowest coverage first, then by path, so the worst files lead the list.
 */
export function incomplete(entries) {
  return [...entries.values()]
    .filter((entry) => entry.missingStatements || entry.missingBranches || entry.missingFunctions)
    .sort((a, b) => a.percent - b.percent || a.path.localeCompare(b.path));
}

/**
 * Return the source modules that the end-to-end run never exercised.
 *
 * Loading a module runs its top-level statements, so a run statement proves only
 * the load. A module with functions counts as exercised when one of them was
 * called; a module without functions, when it was loaded. A module absent from
 * the report was never loaded.
 * @param {Iterable<string>} sources Measured source modules.
 * @param {Map<string, CoverageEntry>} endToEnd Files measured by the end-to-end run alone.
 * @returns {string[]} Sorted repository paths.
 */
export function unexercisedSources(sources, endToEnd) {
  const missed = [];
  for (const source of sources) {
    const entry = endToEnd.get(source);
    if (!entry) missed.push(source);
    else if (entry.functions ? !entry.functionsRun : !entry.statementsRun) missed.push(source);
  }
  return missed.sort();
}

/**
 * Return every file git tracks under `root`.
 * @param {string} root Repository work tree.
 * @returns {string[]} Repository-relative POSIX paths, sorted.
 */
export function trackedFiles(root) {
  const output = execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  return output.split("\0").filter(Boolean).sort();
}

/**
 * Count the suppression and exclusion markers in each tracked script, source and test.
 * @param {string} root Repository work tree.
 * @param {Iterable<string>} files Repository-relative paths to consider.
 * @returns {Map<string, Map<string, number>>} Marker kind counts for every file with at least one marker.
 */
export function scanMarkers(root, files) {
  /** @type {Map<string, Map<string, number>>} */
  const found = new Map();
  for (const name of files) {
    if (!SCRIPT_SUFFIXES.some((suffix) => name.endsWith(suffix))) continue;
    const text = readFileSync(resolve(root, name), "utf8");
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const [kind, pattern] of MARKERS) {
      const hits = text.match(pattern)?.length ?? 0;
      if (hits) counts.set(kind, hits);
    }
    if (counts.size) found.set(name, counts);
  }
  return found;
}

/**
 * Return undocumented public items per file, as `docs:audit` measures them.
 * @param {string} root Repository work tree with its TypeDoc configuration and ceiling.
 * @returns {Promise<Map<string, number>>} Files with at least one undocumented item, sorted by path.
 */
export async function documentationDebt(root) {
  const { counts } = await auditDocumentation(root);
  return new Map(Object.entries(counts).filter(([, count]) => count > 0).sort(([a], [b]) => a.localeCompare(b)));
}

/**
 * Return the commit the work tree is at, marked when it has local changes.
 * @param {string} root Repository work tree.
 * @returns {string} The full commit id, with `+changes` appended for a dirty tree.
 */
export function revision(root) {
  const options = { cwd: root, encoding: /** @type {const} */ ("utf8"), stdio: /** @type {const} */ (["ignore", "pipe", "pipe"]) };
  const head = execFileSync("git", ["rev-parse", "HEAD"], options).trim();
  const status = execFileSync("git", ["status", "--porcelain"], options).trim();
  return head + (status ? "+changes" : "");
}

/**
 * Read the tracking-row identifier of every heading.
 * @param {string} path JSON object mapping each key of {@link CATEGORIES} to an identifier.
 * @returns {Record<string, string>} The mapping, complete.
 */
export function readRows(path) {
  const rows = JSON.parse(readFileSync(path, "utf8"));
  const missing = CATEGORIES.filter((key) => typeof rows?.[key] !== "string" || !rows[key]);
  if (missing.length) throw new Error(`${path}: no tracking row for ${missing.join(", ")}`);
  return Object.fromEntries(CATEGORIES.map((key) => [key, rows[key]]));
}

/**
 * @typedef {object} ReportInputs Identity of every measurement a list was built from.
 * @property {string} revision Commit the work tree was at, with `+changes` when it was dirty.
 * @property {string} coverage Digest of the main suite coverage report.
 * @property {string | null} endToEnd Digest of the end-to-end coverage report, or null when none was supplied.
 */

/**
 * @typedef {object} Report Everything the list is rendered from.
 * @property {ReportInputs} inputs Identity of the measurements.
 * @property {CoverageEntry[]} coverage Files the main suite does not fully cover.
 * @property {string[] | null} endToEnd Modules no end-to-end run exercised, or null when not measured.
 * @property {Map<string, number>} docstrings Undocumented public items per file.
 * @property {Map<string, Map<string, number>>} markers Marker counts per file.
 * @property {Record<string, string>} rows Tracking-row identifier of each heading.
 */

/**
 * Render the report as Markdown.
 * @param {Report} report What to render.
 * @returns {string} The complete document, ending with a newline.
 */
export function render({ inputs, coverage, endToEnd, docstrings, markers, rows }) {
  const lines = [
    "# Files that do not yet meet the quality requirements",
    "",
    `- **Source revision:** \`${inputs.revision}\``,
    `- **Main suite coverage report:** \`${inputs.coverage}\``,
    `- **End-to-end coverage report:** \`${inputs.endToEnd ?? "not supplied"}\``,
    "",
    `## Coverage below 100 % (${coverage.length} files) — tracked in \`${rows.coverage}\``,
    "",
  ];
  if (coverage.length) {
    lines.push("| File | Covered | Missing statements | Missing branches | Missing functions |", "|---|---:|---:|---:|---:|");
    for (const entry of coverage) {
      lines.push(
        `| \`${entry.path}\` | ${entry.percent.toFixed(2)} % | ${entry.missingStatements} of ${entry.statements}` +
          ` | ${entry.missingBranches} of ${entry.branches} | ${entry.missingFunctions} of ${entry.functions} |`,
      );
    }
  } else {
    lines.push("Every measured file is fully covered.");
  }
  lines.push("", "## Not exercised by any end-to-end run", "");
  if (endToEnd === null) {
    lines.push(`Not measured: no end-to-end coverage report was supplied. Tracked in \`${rows.end_to_end}\`.`);
  } else {
    lines.push(
      `${endToEnd.length} source modules. A module counts as exercised when the run called one of its functions,` +
        ` or loaded a module without functions. Tracked in \`${rows.end_to_end}\`.`,
    );
    if (endToEnd.length) lines.push("", ...endToEnd.map((name) => `- \`${name}\``));
  }
  const totalDocs = [...docstrings.values()].reduce((sum, count) => sum + count, 0);
  lines.push("", `## Undocumented public items (${totalDocs} in ${docstrings.size} files) — tracked in \`${rows.docstrings}\``, "");
  if (docstrings.size) {
    lines.push("| File | Items |", "|---|---:|", ...[...docstrings].map(([name, count]) => `| \`${name}\` | ${count} |`));
  } else {
    lines.push("No undocumented public item.");
  }
  const totalMarkers = [...markers.values()].reduce((sum, counts) => sum + [...counts.values()].reduce((a, b) => a + b, 0), 0);
  lines.push("", `## Suppression and exclusion markers (${totalMarkers} in ${markers.size} files) — tracked in \`${rows.markers}\``, "");
  if (markers.size) {
    lines.push("| File | Markers |", "|---|---|");
    for (const [name, counts] of [...markers].sort(([a], [b]) => a.localeCompare(b))) {
      const kinds = [...counts].sort(([a], [b]) => a.localeCompare(b));
      lines.push(`| \`${name}\` | ${kinds.map(([kind, count]) => `${kind} ×${count}`).join(", ")} |`);
    }
  } else {
    lines.push("No marker.");
  }
  return lines.join("\n") + "\n";
}

/**
 * Measure the work tree and write the list.
 * @param {readonly string[]} argv Command-line arguments without the program name; `--root` overrides `root`.
 * @param {string} [root] Repository work tree to measure.
 * @returns {Promise<string>} The path of the written list.
 */
export async function main(argv, root = rootDirectory) {
  const { values } = parseArgs({
    args: [...argv],
    options: {
      "coverage-json": { type: "string" },
      "e2e-coverage-json": { type: "string" },
      rows: { type: "string" },
      output: { type: "string" },
      root: { type: "string" },
    },
    strict: true,
  });
  const checkout = resolve(values.root ?? root);
  for (const required of ["coverage-json", "rows", "output"]) {
    if (!values[required]) throw new Error(`--${required} is required`);
  }
  const coveragePath = resolve(String(values["coverage-json"]));
  const endToEndPath = values["e2e-coverage-json"] ? resolve(values["e2e-coverage-json"]) : null;
  const rows = readRows(resolve(String(values.rows)));
  const files = trackedFiles(checkout);
  const endToEnd = endToEndPath ? unexercisedSources(files.filter(isMeasuredSource), loadCoverage(endToEndPath, checkout)) : null;
  const document = render({
    inputs: {
      revision: revision(checkout),
      coverage: fileDigest(coveragePath),
      endToEnd: endToEndPath ? fileDigest(endToEndPath) : null,
    },
    coverage: incomplete(loadCoverage(coveragePath, checkout)),
    endToEnd,
    docstrings: await documentationDebt(checkout),
    markers: scanMarkers(checkout, files),
    rows,
  });
  const output = resolve(String(values.output));
  writeFileSync(output, document);
  return output;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    console.log(`wrote ${await main(process.argv.slice(2))}`);
  } catch (error) {
    console.error(String(error));
    process.exitCode = 1;
  }
}
