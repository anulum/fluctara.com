// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration of the ambient fixture drift check
//
// Each case builds a temporary repository with committed fixtures and a fake generator that
// writes chosen bytes, so the check's verdicts are proven without the backend. The default
// runner is exercised against a real child process.

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { FIXTURES, GENERATOR, main, runPython } from "./check-ambient-fixtures.mjs";

const PACKETS = "tests/ambient/native-packets.json";
const STREAM = "tests/ambient/native-stream.bin";
const VAGAL = "src/lib/fixtures/vagal-rhythm-golden.json";
const NOISE = "tests/ambient/noise-digests.json";

/** Create a repository root holding every committed fixture. */
function repository(committed = { [PACKETS]: "packets", [STREAM]: "stream", [VAGAL]: "vagal", [NOISE]: "noise" }) {
  const root = mkdtempSync(join(tmpdir(), "ambient-check-"));
  for (const path of [PACKETS, STREAM, VAGAL, NOISE]) mkdirSync(dirname(join(root, path)), { recursive: true });
  for (const [path, text] of Object.entries(committed)) writeFileSync(join(root, path), text);
  return root;
}

/** Fake generator: writes `outputs[fixture]` to the requested output and records each call. */
function generator(outputs, calls = []) {
  return (python, args, cwd) => {
    calls.push({ python, args, cwd });
    const named = { "--stream": STREAM, "--vagal-golden": VAGAL, "--noise-digests": NOISE };
    const fixture = named[args[2]] ?? PACKETS;
    writeFileSync(args[1], outputs[fixture]);
    return { status: 0, stderr: "", error: undefined };
  };
}

/** Run `main` and collect its lines. */
function check(root, options = {}) {
  const lines = [];
  const status = main(options.argv ?? [], options.env ?? {}, root, (line) => lines.push(line), options.run);
  return { status, lines };
}

/** Scratch directories the check created and did not remove. */
function leftovers() {
  return readdirSync(tmpdir()).filter((name) => name.startsWith("ambient-fixtures-"));
}

test("the fixture table names the generator's four outputs", () => {
  assert.equal(GENERATOR, "tests/ambient/build-fixtures.py");
  assert.deepEqual(FIXTURES.map((fixture) => [fixture.path, fixture.args]), [[PACKETS, []], [STREAM, ["--stream"]], [VAGAL, ["--vagal-golden"]], [NOISE, ["--noise-digests"]]]);
});

test("matching renderings pass and run the generator in the backend checkout", () => {
  const root = repository();
  const before = leftovers();
  try {
    const calls = [];
    const { status, lines } = check(root, {
      env: { FLUCTARA_E2E_BACKEND_ROOT: "/srv/backend" },
      run: generator({ [PACKETS]: "packets", [STREAM]: "stream", [VAGAL]: "vagal", [NOISE]: "noise" }, calls),
    });
    assert.equal(status, 0);
    assert.deepEqual(lines, ["Ambient fixtures match the backend rendering (4 files)"]);
    assert.deepEqual(calls.map((call) => [call.python, call.cwd, call.args[0], call.args.slice(2)]), [
      ["/srv/backend/.venv/bin/python", "/srv/backend", join(root, GENERATOR), []],
      ["/srv/backend/.venv/bin/python", "/srv/backend", join(root, GENERATOR), ["--stream"]],
      ["/srv/backend/.venv/bin/python", "/srv/backend", join(root, GENERATOR), ["--vagal-golden"]],
      ["/srv/backend/.venv/bin/python", "/srv/backend", join(root, GENERATOR), ["--noise-digests"]],
    ]);
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("without a configured backend the sibling ../FLUCTARA checkout is used", () => {
  const root = repository();
  try {
    const calls = [];
    check(root, { run: generator({ [PACKETS]: "packets", [STREAM]: "stream", [VAGAL]: "vagal", [NOISE]: "noise" }, calls) });
    assert.equal(calls[0].cwd, resolve(root, "../FLUCTARA"));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a differing or missing fixture fails, names it and is left untouched", () => {
  const root = repository({ [PACKETS]: "packets" });
  try {
    const { status, lines } = check(root, { run: generator({ [PACKETS]: "changed", [STREAM]: "stream", [VAGAL]: "vagal", [NOISE]: "noise" }) });
    assert.equal(status, 1);
    assert.deepEqual(lines, [
      `${PACKETS} differs from the backend rendering; after a deliberate engine change run pnpm ambient:fixtures --write`,
      `${STREAM} differs from the backend rendering; after a deliberate engine change run pnpm ambient:fixtures --write`,
      `${VAGAL} differs from the backend rendering; after a deliberate engine change run pnpm ambient:fixtures --write`,
      `${NOISE} differs from the backend rendering; after a deliberate engine change run pnpm ambient:fixtures --write`,
    ]);
    assert.equal(readFileSync(join(root, PACKETS), "utf8"), "packets");
    assert.equal(existsSync(join(root, STREAM)), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("--write replaces differing fixtures and a second check passes", () => {
  const root = repository();
  try {
    const run = generator({ [PACKETS]: "packets", [STREAM]: "new stream", [VAGAL]: "vagal", [NOISE]: "noise" });
    const written = check(root, { argv: ["--write"], run });
    assert.equal(written.status, 0);
    assert.deepEqual(written.lines, [`${STREAM} rewritten from the backend rendering`, "Ambient fixtures match the backend rendering (4 files)"]);
    assert.equal(readFileSync(join(root, STREAM), "utf8"), "new stream");
    assert.equal(check(root, { run }).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("a generator failure is reported with its stderr, spawn error or exit status", () => {
  const root = repository();
  const before = leftovers();
  try {
    for (const [result, detail] of [
      [{ status: 1, stderr: "ModuleNotFoundError: fluctara\n", error: undefined }, "ModuleNotFoundError: fluctara"],
      [{ status: null, stderr: "", error: "spawnSync python ENOENT" }, "spawnSync python ENOENT"],
      [{ status: null, stderr: "", error: undefined }, "exit status null"],
    ]) {
      const { status, lines } = check(root, { env: { FLUCTARA_E2E_BACKEND_ROOT: "/srv/backend" }, run: () => result });
      assert.equal(status, 1);
      assert.deepEqual(lines, [`${GENERATOR} could not render ${PACKETS} with /srv/backend/.venv/bin/python: ${detail}`]);
    }
    assert.deepEqual(leftovers(), before);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the default writer prints to standard output", (t) => {
  const root = repository();
  const log = t.mock.method(console, "log", () => {});
  try {
    assert.equal(main([], {}, root, undefined, generator({ [PACKETS]: "packets", [STREAM]: "stream", [VAGAL]: "vagal", [NOISE]: "noise" })), 0);
    assert.deepEqual(log.mock.calls.map((call) => call.arguments[0]), ["Ambient fixtures match the backend rendering (4 files)"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("the default runner reports a real process's status, stderr and spawn failure", () => {
  const failed = runPython(process.execPath, ["-e", "process.stderr.write('boom'); process.exit(3)"], tmpdir());
  assert.deepEqual(failed, { status: 3, stderr: "boom", error: undefined });
  const missing = runPython(join(tmpdir(), "no-such-interpreter"), [], tmpdir());
  assert.equal(missing.status, null);
  assert.match(missing.error ?? "", /ENOENT/);
});

test("the CLI entry point reports a missing backend interpreter and stays silent on import", () => {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const script = join(root, "scripts/check-ambient-fixtures.mjs");
  const missingBackend = join(tmpdir(), "fluctara-no-such-backend-root");
  const run = spawnSync(process.execPath, [script], {
    cwd: root,
    env: { ...process.env, FLUCTARA_E2E_BACKEND_ROOT: missingBackend },
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(run.status, 1);
  assert.match(run.stdout, /could not render/);

  const imported = spawnSync(process.execPath, ["--input-type=module", "-e", `await import(${JSON.stringify(script)});`], {
    cwd: root,
    encoding: "utf8",
    timeout: 600_000,
  });
  assert.equal(imported.status, 0, imported.stderr);
  assert.equal(imported.stdout, "");
});
