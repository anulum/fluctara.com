// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Turn console warnings of a unit test into failures
import { format } from "node:util";
import { afterEach } from "vitest";

// React reports a duplicate key, a NaN value, an invalid attribute or an update outside act()
// only on the console, so the test that caused it would still pass. A test that expects a
// message mocks console.error or console.warn itself; the mock then receives it instead.
const reported: string[] = [];

for (const level of ["error", "warn"] as const) {
  const print = console[level].bind(console);
  console[level] = (...message: unknown[]) => {
    const text = format(...message);
    reported.push(`console.${level}: ${text}`);
    print(...message);
  };
}

// Registered before the hooks of any test file, so it runs after their clean-up.
afterEach(() => {
  const messages = reported.splice(0);
  if (messages.length) throw new Error(`The test wrote ${messages.length} console message(s):\n${messages.join("\n")}`);
});
