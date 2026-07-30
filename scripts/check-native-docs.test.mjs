// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — TypeScript native-documentation gate tests
import { describe, expect, it } from "vitest";
import { runSelfTest, typeScriptFindings } from "./check-native-docs.mjs";

describe("TypeScript native-documentation gate", () => {
  it("rejects the embedded undocumented public fixture", () => {
    expect(() => runSelfTest()).not.toThrow();
  });

  it("ignores non-exported implementation details", () => {
    expect(
      typeScriptFindings("function internal(): void {}\n", new Set([1])),
    ).toEqual([]);
  });

  it("accepts a changed signature with existing JSDoc", () => {
    const source =
      "/** Load the selected sound preset. */\n" +
      "export const loadPreset = (id: string): string => id;\n";
    expect(typeScriptFindings(source, new Set([2]))).toEqual([]);
  });
});
