// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The dependency canary widens exact pins and skips only backend tests
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import test from "node:test";
import { main, plainTests, widen } from "./dependency-canary.mjs";

/** Run `check` in a disposable checkout that holds the given files. */
function inCheckout(files, check) {
  const root = mkdtempSync(join(tmpdir(), "dependency-canary-"));
  try {
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(join(root, name, ".."), { recursive: true });
      writeFileSync(join(root, name), text);
    }
    check(root);
  } finally {
    rmSync(root, { recursive: true });
  }
}

const TREE = {
  "package.json": JSON.stringify({ dependencies: { next: "16.5.1", react: "^19.0.0" } }),
  "src/lib/plain.test.ts": 'import { a } from "./plain";',
  "src/lib/real.test.ts": 'import { startRuntime } from "../../tests/neuron-model-runtime";',
  "src/view/Real.test.tsx": "const backend = process.env.FLUCTARA_E2E_BACKEND_ROOT;",
  "src/view/Paint.browser.test.tsx": "",
  "scripts/plain.test.mjs": "",
  "tests/plain.test.ts": 'import { b } from "./fixtures";',
  "tests/real.test.ts": 'import { startRuntime } from "./neuron-model-runtime";',
  "src/lib/real.ts": 'export * from "../../tests/neuron-model-runtime";',
};

test("widens exact pins to their major and leaves ranges, tags and other fields alone", () => {
  const manifest = {
    name: "app",
    dependencies: { next: "16.5.1", react: "^19.0.0", local: "workspace:*" },
    devDependencies: { vitest: "5.1.2", beta: "1.0.0-beta.1" },
  };
  assert.deepEqual(widen(manifest), {
    name: "app",
    dependencies: { next: "^16.5.1", react: "^19.0.0", local: "workspace:*" },
    devDependencies: { vitest: "^5.1.2", beta: "1.0.0-beta.1" },
  });
  assert.equal(manifest.dependencies.next, "16.5.1");
  assert.deepEqual(widen({ name: "empty" }), { name: "empty" });
});

test("finds exactly the unit tests that start no real backend", () => {
  inCheckout(TREE, (root) => assert.deepEqual(plainTests(root), ["scripts/plain.test.mjs", "src/lib/plain.test.ts", "tests/plain.test.ts"]));
  inCheckout({ "src/lib/plain.test.ts": "" }, (root) => assert.deepEqual(plainTests(root), ["src/lib/plain.test.ts"]));
});

test("Vitest selects every plain unit test of this repository and none that starts a backend", () => {
  const plain = plainTests(process.cwd());
  const listed = (names) => {
    const vitest = [resolve("node_modules/vitest/vitest.mjs"), "list", "--filesOnly", "--json", "--project", "jsdom", ...names];
    const result = spawnSync(process.execPath, vitest, { encoding: "utf8", maxBuffer: 2 ** 26 });
    assert.equal(result.status, 0, result.stderr);
    return new Set(JSON.parse(result.stdout).map(({ file }) => relative(process.cwd(), file)));
  };
  const selected = listed(plain);
  const all = listed([]);
  const backend = [...all].filter((name) => !plain.includes(name));
  assert.ok(selected.size > 0 && backend.length > 0);
  assert.deepEqual([...selected].sort(), [...all].filter((name) => plain.includes(name)).sort());
  for (const name of backend) assert.match(readFileSync(name, "utf8"), /-runtime"|FLUCTARA_E2E_BACKEND_ROOT/);
});

test("resolves, tests without the backend files, and returns the command's status", () => {
  inCheckout(TREE, (root) => {
    const calls = [];
    const run = (status) => (name, args, options) => {
      calls.push([name, ...args]);
      assert.equal(options.cwd, root);
      return { status };
    };
    assert.equal(main(["resolve"], { root, run: run(0) }), 0);
    assert.equal(JSON.parse(readFileSync(join(root, "package.json"), "utf8")).dependencies.next, "^16.5.1");
    assert.equal(main(["test"], { root, run: run(3) }), 3);
    assert.equal(main(["test"], { root, run: run(null) }), 1);
    const vitest = ["pnpm", "exec", "vitest", "run", "--project", "jsdom", "scripts/plain.test.mjs", "src/lib/plain.test.ts", "tests/plain.test.ts"];
    assert.deepEqual(calls, [["pnpm", "update"], vitest, vitest]);
  });
});

test("refuses an unknown mode when run as a script", () => {
  const result = spawnSync(process.execPath, [resolve("scripts/dependency-canary.mjs")], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage/);
  assert.equal(main([]), 2);
});
