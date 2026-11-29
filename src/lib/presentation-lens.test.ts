// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for Dual Presentation Lens state store and sign-out cleanup
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DEFAULT_PRESENTATION_LENS,
  PRESENTATION_LENS_KEY,
  clearLocalPresentationLens,
  getPresentationLens,
  getServerPresentationLens,
  hydratePresentationLensFromProfile,
  normalisePresentationLens,
  setPresentationLens,
} from "./presentation-lens";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  clearLocalPresentationLens();
});

describe("presentation-lens store", () => {
  it("normalises valid lenses and rejects unknown values", () => {
    expect(normalisePresentationLens("contemplative")).toBe("contemplative");
    expect(normalisePresentationLens("instrumentation")).toBe("instrumentation");
    expect(normalisePresentationLens("invented")).toBeNull();
    expect(normalisePresentationLens(42)).toBeNull();
  });

  it("persists changes locally, hydrates from profile, and clears on sign-out", () => {
    expect(getPresentationLens()).toBe(DEFAULT_PRESENTATION_LENS);
    setPresentationLens("instrumentation");
    expect(getPresentationLens()).toBe("instrumentation");
    expect(localStorage.getItem(PRESENTATION_LENS_KEY)).toBe("instrumentation");

    clearLocalPresentationLens();
    expect(localStorage.getItem(PRESENTATION_LENS_KEY)).toBeNull();
    expect(getPresentationLens()).toBe("contemplative");

    expect(hydratePresentationLensFromProfile({})).toBeNull();
    expect(hydratePresentationLensFromProfile({ presentation_lens: "instrumentation" })).toBe(
      "instrumentation",
    );
    expect(getPresentationLens()).toBe("instrumentation");
  });

  it("hydrates an existing valid localStorage value on cold load and tolerates storage errors", () => {
    clearLocalPresentationLens();
    localStorage.setItem(PRESENTATION_LENS_KEY, "instrumentation");
    expect(getPresentationLens()).toBe("instrumentation");

    clearLocalPresentationLens();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(getPresentationLens()).toBe("contemplative");

    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    setPresentationLens("instrumentation");
    expect(getPresentationLens()).toBe("instrumentation");

    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("denied");
    });
    clearLocalPresentationLens();
    expect(getPresentationLens()).toBe("contemplative");
  });

  it("returns the contemplative default on SSR and when window is undefined", () => {
    expect(getServerPresentationLens()).toBe("contemplative");
    clearLocalPresentationLens();
    vi.stubGlobal("window", undefined);
    try {
      expect(getPresentationLens()).toBe("contemplative");
      setPresentationLens("instrumentation");
      expect(getPresentationLens()).toBe("instrumentation");
      clearLocalPresentationLens();
      expect(getPresentationLens()).toBe("contemplative");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
