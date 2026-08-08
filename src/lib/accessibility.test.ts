// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for persisted accessibility preferences.

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACCESSIBILITY_KEY,
  accessibilityPreferencesFromProfile,
  applyAccessibilityPreferences,
  persistAccessibilityPreferences,
  profileSettings,
  readAccessibilityPreferences,
} from "./accessibility";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("data-reduce-motion");
  document.documentElement.removeAttribute("data-high-contrast");
  document.documentElement.removeAttribute("data-dyslexia-font");
  document.documentElement.style.fontSize = "";
});

describe("accessibility preferences", () => {
  it("normalizes flat and nested backend profiles", () => {
    expect(profileSettings({ settings: { reduced_motion: true } })).toEqual({
      reduced_motion: true,
    });
    expect(
      accessibilityPreferencesFromProfile({
        reduced_motion: true,
        high_contrast: true,
        dyslexia_friendly: true,
        font_scale: 1.125,
      }),
    ).toEqual({
      reducedMotion: true,
      highContrast: true,
      dyslexiaFont: true,
      fontScale: 1.125,
    });
  });

  it("persists and applies valid preferences", () => {
    const preferences = {
      reducedMotion: true,
      highContrast: true,
      dyslexiaFont: true,
      fontScale: 1.25,
    };
    persistAccessibilityPreferences(preferences);
    expect(JSON.parse(localStorage.getItem(ACCESSIBILITY_KEY) ?? "null")).toEqual(
      preferences,
    );
    expect(readAccessibilityPreferences()).toEqual(preferences);
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.dataset.highContrast).toBe("true");
    expect(document.documentElement.dataset.dyslexiaFont).toBe("true");
    expect(document.documentElement.style.fontSize).toBe("125%");
  });

  it("fails closed to defaults for corrupt or out-of-range storage", () => {
    localStorage.setItem(ACCESSIBILITY_KEY, "not-json");
    expect(readAccessibilityPreferences().fontScale).toBe(1);
    localStorage.setItem(ACCESSIBILITY_KEY, JSON.stringify({ fontScale: 9 }));
    expect(readAccessibilityPreferences().fontScale).toBe(2);
  });

  it("bounds and applies preferences when browser storage is unavailable", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("storage unavailable", "QuotaExceededError");
    });
    persistAccessibilityPreferences({
      reducedMotion: true,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: Number.POSITIVE_INFINITY,
    });
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("clears the inline scale at the default size", () => {
    document.documentElement.style.fontSize = "125%";
    applyAccessibilityPreferences({
      reducedMotion: false,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: 1,
    });
    expect(document.documentElement.style.fontSize).toBe("");
  });
});
