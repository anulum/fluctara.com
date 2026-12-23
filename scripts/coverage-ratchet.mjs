// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Main suite coverage floor proposals

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const repo = "anulum/fluctara.com";
const axes = ["statements", "branches", "functions", "lines"];

/**
 * Read the four exact Istanbul fractions from one main-suite log.
 * @param {string} log Raw coverage summary from GitHub Actions.
 * @returns {Map<string, number>} Whole basis points, always rounded down.
 */
export function measuredFloors(log) {
  const floors = new Map();
  const pattern = /(?:^| )(Statements|Branches|Functions|Lines)\s*:\s*[\d.]+%\s*\(\s*(\d+)\/(\d+)\s*\)\s*$/gm;
  for (const [, name, numerator, denominator] of log.matchAll(pattern)) {
    const key = name.toLowerCase();
    const count = BigInt(numerator);
    const total = BigInt(denominator);
    if (floors.has(key) || total === 0n || count > total) {
      throw new Error("Duplicate or invalid coverage for " + key);
    }
    floors.set(key, Number((10000n * count) / total));
  }
  if (floors.size !== axes.length) throw new Error("Incomplete main coverage summary");
  return floors;
}

/**
 * Build one reviewable patch without editing the working tree or lowering a floor.
 * @param {string} config Complete config/test/vitest.config.ts source.
 * @param {string} log Successful main suite log.
 * @returns {string} Unified diff or an empty string when no raise is due.
 */
export function proposal(config, log) {
  const floors = measuredFloors(log);
  const lines = config.split("\n");
  const start = lines.indexOf("      thresholds: {");
  if (start < 0 || lines.lastIndexOf(lines[start]) !== start || lines[start + 5] !== "      },") {
    throw new Error("Expected one four-axis threshold block");
  }
  const before = lines.slice(start + 1, start + 5);
  const after = axes.map((key, index) => {
    const match = /^        (\w+): (\d{1,3}(?:\.\d{1,2})?),$/.exec(before[index]);
    if (!match || match[1] !== key) throw new Error("Unexpected threshold for " + key);
    const current = Math.round(Number(match[2]) * 100);
    const measured = floors.get(key);
    return measured > current ? "        " + key + ": " + (measured / 100).toFixed(2) + "," : before[index];
  });
  if (after.every((line, index) => line === before[index])) return "";
  return [
    "--- a/config/test/vitest.config.ts",
    "+++ b/config/test/vitest.config.ts",
    "@@ -" + (start + 1) + ",6 +" + (start + 1) + ",6 @@",
    " " + lines[start],
    ...before.map((line) => "-" + line),
    ...after.map((line) => "+" + line),
    " " + lines[start + 5],
    "",
  ].join("\n");
}

/** Print the diff for a clean checkout matching the latest successful main push. */
function main() {
  const run = (command, ...args) => execFileSync(command, args, {
    cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
  });
  const [latest] = JSON.parse(run("gh", "run", "list", "-R", repo, "-w", "ci.yml", "-b", "main",
    "-e", "push", "-s", "success", "-L", "1", "--json", "databaseId,headSha"));
  const sha = run("git", "rev-parse", "HEAD").trim();
  if (!latest || latest.headSha !== sha || run("git", "status", "--porcelain")) {
    throw new Error("Require clean checkout of the latest green main push");
  }
  const data = JSON.parse(run("gh", "run", "view", String(latest.databaseId), "-R", repo,
    "--json", "jobs,headSha,conclusion"));
  const jobs = data.jobs.filter((job) =>
    job.name === "unit-quality / unit-coverage (main)" && job.conclusion === "success");
  if (jobs.length !== 1 || data.headSha !== sha || data.conclusion !== "success") {
    throw new Error("Expected one successful main coverage job on the selected commit");
  }
  const log = run("gh", "api", "--allow-escape-sequences", "repos/" + repo + "/actions/jobs/" + jobs[0].databaseId + "/logs");
  const config = readFileSync(new URL("../config/test/vitest.config.ts", import.meta.url), "utf8");
  console.error("CI", latest.databaseId, sha, Object.fromEntries(measuredFloors(log)));
  process.stdout.write(proposal(config, log));
}

if (import.meta.main) main();
