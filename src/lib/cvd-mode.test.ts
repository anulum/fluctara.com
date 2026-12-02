// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared colour-vision deficiency mode reader.

import { afterEach, describe, expect, it, vi } from "vitest";
import { readDocumentCvdPalette } from "./cvd-mode";
import { readDocumentCvdPalette as readFromPalettes } from "./cymatics/palettes";
import { readDocumentCvdPalette as readFromAccessibility } from "./accessibility";

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("data-cvd-palette");
});

describe("readDocumentCvdPalette", () => {
  it("returns each supported deficiency set on the document root", () => {
    for (const mode of ["protanopia", "deuteranopia", "tritanopia"] as const) {
      document.documentElement.dataset.cvdPalette = mode;
      expect(readDocumentCvdPalette()).toBe(mode);
      expect(readDocumentCvdPalette(document)).toBe(mode);
    }
  });

  it("returns null for none, unknown values and a missing attribute", () => {
    expect(readDocumentCvdPalette(document)).toBeNull();
    document.documentElement.dataset.cvdPalette = "none";
    expect(readDocumentCvdPalette(document)).toBeNull();
    document.documentElement.dataset.cvdPalette = "achromatopsia";
    expect(readDocumentCvdPalette(document)).toBeNull();
  });

  it("returns null without a document", () => {
    expect(readDocumentCvdPalette(undefined)).toBeNull();
  });

  it("returns null by default where no global document exists (server rendering)", () => {
    vi.stubGlobal("document", undefined);
    expect(readDocumentCvdPalette()).toBeNull();
  });

  it("is the same function the palettes and accessibility modules re-export", () => {
    expect(readFromPalettes).toBe(readDocumentCvdPalette);
    expect(readFromAccessibility).toBe(readDocumentCvdPalette);
  });
});
