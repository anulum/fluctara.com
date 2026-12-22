// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Only the files that start a real backend keep their written test order

import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it, type RunnerTestFile } from "vitest";
import BackendOrderRunner from "./backend-order-runner";
import { startsBackend } from "./starts-backend";

const directory = mkdtempSync(join(tmpdir(), "backend-order-"));
afterAll(() => rmSync(directory, { recursive: true }));

/** Describe a collected file that holds one test and one suite with a suite inside it. */
function collected(name: string, source: string): RunnerTestFile {
  const filepath = join(directory, name);
  writeFileSync(filepath, source);
  const inner = { type: "suite", shuffle: true, tasks: [] };
  const outer = { type: "suite", shuffle: true, tasks: [inner] };
  return { type: "suite", filepath, shuffle: true, tasks: [{ type: "test" }, outer] } as unknown as RunnerTestFile;
}

/** Read the order setting of a file, its suite and the suite inside that. */
function orders(file: RunnerTestFile): unknown[] {
  const outer = file.tasks[1] as RunnerTestFile;
  return [file.shuffle, outer.shuffle, (outer.tasks[0] as RunnerTestFile).shuffle];
}

it("recognises a backend started through a shared runtime or its own environment setting", () => {
  expect(startsBackend('import { startRuntime } from "../../tests/neuron-model-runtime";')).toBe(true);
  expect(startsBackend('import { startRuntime } from "./neuron-model-runtime";')).toBe(true);
  expect(startsBackend("const root = process.env.FLUCTARA_E2E_BACKEND_ROOT;")).toBe(true);
  expect(startsBackend('import { play } from "@/lib/audio-runtime";')).toBe(false);
});

it("keeps the written order in every suite of a backend file and leaves other files random", () => {
  const backend = collected("backend.test.ts", 'import "./neuron-model-runtime";');
  const plain = collected("plain.test.ts", 'import "./plain";');
  BackendOrderRunner.prototype.onCollected([backend, plain]);
  expect(orders(backend)).toEqual([false, false, false]);
  expect(orders(plain)).toEqual([true, true, true]);
});
