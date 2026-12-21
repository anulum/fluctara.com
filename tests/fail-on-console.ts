// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Turn console warnings of a unit test into failures
import { format } from "node:util";
import { afterEach } from "vitest";

// React reports a duplicate key, a NaN value or an invalid attribute only on the console, so
// the test that caused it would still pass. A test that expects a message mocks console.error
// or console.warn itself; the mock then receives it instead of this guard.
const reported: string[] = [];

// Whether an update lands outside act() depends on machine load, so this message is printed
// but does not fail a test yet. It becomes a failure once the tests that cause it are fixed.
const OUTSIDE_ACT = /not wrapped in act\(|not configured to support act\(/;

for (const level of ["error", "warn"] as const) {
  const print = console[level].bind(console);
  console[level] = (...message: unknown[]) => {
    const text = format(...message);
    if (!OUTSIDE_ACT.test(text)) reported.push(`console.${level}: ${text}`);
    print(...message);
  };
}

// Registered before the hooks of any test file, so it runs after their clean-up.
afterEach(() => {
  const messages = reported.splice(0);
  if (messages.length) throw new Error(`The test wrote ${messages.length} console message(s):\n${messages.join("\n")}`);
});
