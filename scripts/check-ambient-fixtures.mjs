// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Drift check of the native ambient fixtures
//
// tests/ambient/native-packets.json and tests/ambient/native-stream.bin are real packets the
// backend's ambient engine renders, and src/lib/fixtures/vagal-rhythm-golden.json holds the
// backend vagal renderer's raw samples and tests/ambient/noise-digests.json the backend noise stream's
// first-quantum digests, all through tests/ambient/build-fixtures.py. Rendering is
// deterministic, so the check renders them again with the backend checkout's interpreter
// (FLUCTARA_E2E_BACKEND_ROOT, default ../FLUCTARA; CI pins its revision) and requires byte
// equality. `--write` replaces them after a deliberate engine change.

import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Generator that renders the fixtures, relative to the repository root. */
export const GENERATOR = "tests/ambient/build-fixtures.py";

/**
 * @typedef {object} Fixture One committed fixture the generator owns.
 * @property {string} path Fixture path, relative to the repository root.
 * @property {readonly string[]} args Generator arguments after the output path.
 */

/**
 * Each committed fixture and the generator arguments that render it.
 *
 * @type {readonly Fixture[]}
 */
export const FIXTURES = [
  { path: "tests/ambient/native-packets.json", args: [] },
  { path: "tests/ambient/native-stream.bin", args: ["--stream"] },
  { path: "src/lib/fixtures/vagal-rhythm-golden.json", args: ["--vagal-golden"] },
  { path: "tests/ambient/noise-digests.json", args: ["--noise-digests"] },
];

/**
 * @typedef {object} RunResult Outcome of one generator process.
 * @property {number | null} status Exit status; `null` when the process did not exit normally.
 * @property {string} stderr Captured standard error.
 * @property {string | undefined} error Spawn failure message (for example a missing interpreter).
 */

/**
 * Run the backend interpreter synchronously.
 *
 * @param {string} python Interpreter path.
 * @param {readonly string[]} args Script and its arguments.
 * @param {string} cwd Working directory (the backend checkout).
 * @returns {RunResult} Exit status, standard error and any spawn failure.
 */
export function runPython(python, args, cwd) {
  const result = spawnSync(python, [...args], { cwd, encoding: "utf8", timeout: 120_000 });
  return { status: result.status, stderr: result.stderr ?? "", error: result.error?.message };
}

/**
 * Render every fixture again and compare it with the committed bytes.
 *
 * @param {readonly string[]} argv `--write` replaces differing fixtures instead of failing.
 * @param {Record<string, string | undefined>} env Environment; `FLUCTARA_E2E_BACKEND_ROOT` names the backend.
 * @param {string} root Repository root holding the generator and fixtures.
 * @param {(line: string) => void} write Receives each output line.
 * @param {(python: string, args: readonly string[], cwd: string) => RunResult} run Generator runner.
 * @returns {number} 0 when every fixture matches (or was rewritten), otherwise 1.
 */
export function main(argv = [], env = process.env, root = projectRoot, write = (line) => console.log(line), run = runPython) {
  const backend = resolve(root, env.FLUCTARA_E2E_BACKEND_ROOT ?? "../FLUCTARA");
  const python = join(backend, ".venv/bin/python");
  const scratch = mkdtempSync(join(tmpdir(), "ambient-fixtures-"));
  try {
    const stale = [];
    for (const fixture of FIXTURES) {
      const output = join(scratch, basename(fixture.path));
      const result = run(python, [join(root, GENERATOR), output, ...fixture.args], backend);
      if (result.status !== 0) {
        const detail = result.stderr.trim() || result.error || `exit status ${String(result.status)}`;
        write(`${GENERATOR} could not render ${fixture.path} with ${python}: ${detail}`);
        return 1;
      }
      const rendered = readFileSync(output);
      let committed = null;
      try {
        committed = readFileSync(join(root, fixture.path));
      } catch {
        committed = null;
      }
      if (committed !== null && committed.equals(rendered)) continue;
      if (argv.includes("--write")) {
        writeFileSync(join(root, fixture.path), rendered);
        write(`${fixture.path} rewritten from the backend rendering`);
      } else {
        stale.push(fixture.path);
      }
    }
    for (const path of stale) {
      write(`${path} differs from the backend rendering; after a deliberate engine change run pnpm ambient:fixtures --write`);
    }
    if (stale.length) return 1;
    write(`Ambient fixtures match the backend rendering (${FIXTURES.length} files)`);
    return 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

/* node:coverage disable */
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
/* node:coverage enable */
