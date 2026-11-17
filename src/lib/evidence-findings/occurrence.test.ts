// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Occurrence time of a corrected evidence finding
import { expect, it } from "vitest";
import { correctedOccurrence } from "./occurrence";

// The stored value is the server's string, which need not be JavaScript's
// canonical ISO form (microseconds, an explicit offset, no fraction). An
// unchanged occurrence must come back as exactly that string.
it.each([
  ["2026-11-17T09:50:12.34", "2026-11-17T09:50:12.340000Z"],
  ["2026-11-17T09:50:12.3", "2026-11-17T09:50:12.300000+00:00"],
  ["2026-11-17T09:50", "2026-11-17T09:50:00Z"],
  ["2026-11-17T09:50:12.345", "2026-11-17T09:50:12.345Z"],
])("keeps the stored occurrence when the normalised input %s names the same instant", (time, stored) => {
  expect(correctedOccurrence(time, stored)).toBe(stored);
});

it("submits a changed instant as its canonical UTC string", () => {
  expect(correctedOccurrence("2026-10-01T12:30:00", "2026-11-17T09:50:12.340Z")).toBe("2026-10-01T12:30:00.000Z");
});

it("submits the input's instant when there is no stored occurrence", () => {
  expect(correctedOccurrence("2026-11-17T09:50:12.34", null)).toBe("2026-11-17T09:50:12.340Z");
});

it("refuses a value that is not a date and time", () => {
  expect(() => correctedOccurrence("not-a-time", "2026-11-17T09:50:12.340Z")).toThrow(RangeError);
});
