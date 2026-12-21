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
import { join, resolve } from "node:path";
import test from "node:test";
import { backendTests, main, widen } from "./dependency-canary.mjs";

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

test("finds exactly the unit tests that start a real backend", () => {
  inCheckout(TREE, (root) => assert.deepEqual(backendTests(root), ["src/lib/real.test.ts", "src/view/Real.test.tsx"]));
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
    const vitest = ["pnpm", "exec", "vitest", "run", "--project", "jsdom", "--exclude", "src/lib/real.test.ts", "--exclude", "src/view/Real.test.tsx"];
    assert.deepEqual(calls, [["pnpm", "update"], vitest, vitest]);
  });
});

test("refuses an unknown mode when run as a script", () => {
  const result = spawnSync(process.execPath, [resolve("scripts/dependency-canary.mjs")], { encoding: "utf8" });
  assert.equal(result.status, 2);
  assert.match(result.stderr, /usage/);
  assert.equal(main([]), 2);
});
