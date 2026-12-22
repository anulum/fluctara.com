// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Run the tests of a file that starts a real backend in their written order

import { readFileSync } from "node:fs";
import { TestRunner, type RunnerTestFile, type RunnerTestSuite } from "vitest";
import { startsBackend } from "./starts-backend";

/** Keep the written order in a suite and in every suite inside it. */
function keepOrder(suite: RunnerTestSuite): void {
  suite.shuffle = false;
  for (const task of suite.tasks) if (task.type === "suite") keepOrder(task);
}

/**
 * Exempt the files that start a real backend from the random test order.
 *
 * Starting the backend takes most of a file's time, so its tests share one, and later tests
 * read, correct or refuse the records that earlier ones created. Every other file stays random.
 */
export default class BackendOrderRunner extends TestRunner {
  onCollected(files: RunnerTestFile[]): void {
    for (const file of files) if (startsBackend(readFileSync(file.filepath, "utf8"))) keepOrder(file);
  }
}
