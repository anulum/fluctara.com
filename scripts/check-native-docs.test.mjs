// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native-documentation gate tests
import { describe, expect, it } from "vitest";
import { DOCUMENTED_FILE, DOCUMENTED_TREES, runSelfTest, typeScriptFindings } from "./check-native-docs.mjs";

describe("native-documentation gate", () => {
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

  it("reads the scripts tree and rejects an undocumented exported JavaScript function", () => {
    expect(DOCUMENTED_TREES).toEqual(["src", "scripts"]);
    for (const path of ["src/lib/a.ts", "src/app/b.tsx", "scripts/c.mjs", "scripts/d.js", "scripts/e.cjs"]) {
      expect(DOCUMENTED_FILE.test(path), path).toBe(true);
    }
    for (const path of ["config/web-baseline.json", "docs/native-documentation.md", "scripts/run.sh"]) {
      expect(DOCUMENTED_FILE.test(path), path).toBe(false);
    }
    const source = "export async function verify(origin) {\n  return origin;\n}\n";
    expect(typeScriptFindings(source, new Set([1]), "scripts/verify.mjs")).toEqual([
      { path: "scripts/verify.mjs", line: 1, symbol: "verify" },
    ]);
  });
});
