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
  normaliseCvdPalette,
  persistAccessibilityPreferences,
  profileSettings,
  readAccessibilityPreferences,
  readDocumentCvdPalette,
} from "./accessibility";
import { isHapticCuesAllowed, isTactileOutputAllowed } from "./sensory-axes";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  document.documentElement.removeAttribute("data-reduce-motion");
  document.documentElement.removeAttribute("data-tactile-output");
  document.documentElement.removeAttribute("data-haptic-cues");
  document.documentElement.removeAttribute("data-high-contrast");
  document.documentElement.removeAttribute("data-dyslexia-font");
  document.documentElement.removeAttribute("data-calm-chrome");
  document.documentElement.removeAttribute("data-sensory-load");
  document.documentElement.removeAttribute("data-cvd-palette");
  document.documentElement.style.fontSize = "";
});

describe("accessibility preferences", () => {
  it("normalizes flat and nested backend profiles", () => {
    expect(profileSettings({ settings: { reduced_motion: true } })).toEqual({
      reduced_motion: true,
    });
    expect(
      accessibilityPreferencesFromProfile(
        {
          reduced_motion: true,
          high_contrast: true,
          dyslexia_friendly: true,
          font_scale: 1.125,
        },
        { tactileOutput: true, hapticCues: true },
      ),
    ).toEqual({
      reducedMotion: true,
      tactileOutput: true,
      hapticCues: true,
      highContrast: true,
      dyslexiaFont: true,
      fontScale: 1.125,
      calmChrome: false,
      sensoryLoadMode: "standard",
      cvdPalette: "none",
    });
  });

  it("takes the tactile and haptic axes from the device, never from the profile", () => {
    const profile = { reduced_motion: false, high_contrast: false };
    expect(
      accessibilityPreferencesFromProfile(profile, { tactileOutput: false, hapticCues: true }),
    ).toMatchObject({ reducedMotion: false, tactileOutput: false, hapticCues: true });
    expect(
      accessibilityPreferencesFromProfile(profile, { tactileOutput: true, hapticCues: false }),
    ).toMatchObject({ tactileOutput: true, hapticCues: false });
  });

  it("persists and applies valid preferences", () => {
    const preferences = {
      reducedMotion: true,
      tactileOutput: false,
      hapticCues: true,
      highContrast: true,
      dyslexiaFont: true,
      fontScale: 1.25,
      calmChrome: true,
      sensoryLoadMode: "gentle" as const,
      cvdPalette: "deuteranopia" as const,
    };
    persistAccessibilityPreferences(preferences);
    expect(JSON.parse(localStorage.getItem(ACCESSIBILITY_KEY) ?? "null")).toEqual(
      preferences,
    );
    expect(readAccessibilityPreferences()).toEqual(preferences);
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.dataset.tactileOutput).toBe("off");
    expect(document.documentElement.dataset.hapticCues).toBe("on");
    expect(document.documentElement.dataset.highContrast).toBe("true");
    expect(document.documentElement.dataset.dyslexiaFont).toBe("true");
    expect(document.documentElement.dataset.calmChrome).toBe("true");
    expect(document.documentElement.dataset.sensoryLoad).toBe("gentle");
    expect(document.documentElement.dataset.cvdPalette).toBe("deuteranopia");
    expect(readDocumentCvdPalette(document)).toBe("deuteranopia");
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
      tactileOutput: true,
      hapticCues: true,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: Number.POSITIVE_INFINITY,
      calmChrome: false,
      sensoryLoadMode: "standard",
    });
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("clears the inline scale at the default size", () => {
    document.documentElement.style.fontSize = "125%";
    applyAccessibilityPreferences({
      reducedMotion: false,
      tactileOutput: true,
      hapticCues: true,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: 1,
      calmChrome: false,
      sensoryLoadMode: "standard",
    });
    expect(document.documentElement.style.fontSize).toBe("");
  });

  it("migrates a record from before the tactile and haptic axes without changing its effect", () => {
    // Reduced motion used to silence both, so a legacy record with it keeps both off ...
    localStorage.setItem(
      ACCESSIBILITY_KEY,
      JSON.stringify({ reducedMotion: true, highContrast: false, dyslexiaFont: false, fontScale: 1 }),
    );
    expect(readAccessibilityPreferences()).toMatchObject({
      reducedMotion: true,
      tactileOutput: false,
      hapticCues: false,
    });
    // ... and a legacy record without it keeps both on.
    localStorage.setItem(ACCESSIBILITY_KEY, JSON.stringify({ reducedMotion: false, fontScale: 1 }));
    expect(readAccessibilityPreferences()).toMatchObject({ tactileOutput: true, hapticCues: true });
    // Explicit choices are kept whatever reduced motion says.
    localStorage.setItem(
      ACCESSIBILITY_KEY,
      JSON.stringify({ reducedMotion: true, tactileOutput: true, hapticCues: false }),
    );
    expect(readAccessibilityPreferences()).toMatchObject({
      reducedMotion: true,
      tactileOutput: true,
      hapticCues: false,
    });
  });

  it("keeps the three axes independent on the document", () => {
    expect(isTactileOutputAllowed(document)).toBe(true);
    expect(isHapticCuesAllowed(document)).toBe(true);
    applyAccessibilityPreferences({
      reducedMotion: true,
      tactileOutput: true,
      hapticCues: true,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: 1,
      calmChrome: false,
      sensoryLoadMode: "standard",
    });
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(isTactileOutputAllowed(document)).toBe(true);
    expect(isHapticCuesAllowed(document)).toBe(true);
    applyAccessibilityPreferences({
      reducedMotion: false,
      tactileOutput: false,
      hapticCues: true,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: 1,
      calmChrome: false,
      sensoryLoadMode: "standard",
    });
    expect(isTactileOutputAllowed(document)).toBe(false);
    expect(isHapticCuesAllowed(document)).toBe(true);
    applyAccessibilityPreferences({
      reducedMotion: false,
      tactileOutput: true,
      hapticCues: false,
      highContrast: false,
      dyslexiaFont: false,
      fontScale: 1,
      calmChrome: false,
      sensoryLoadMode: "standard",
    });
    expect(isTactileOutputAllowed(document)).toBe(true);
    expect(isHapticCuesAllowed(document)).toBe(false);
  });

  it("preserves device-held Calm Chrome and gentle sensory-load mode across profile refresh", () => {
    const merged = accessibilityPreferencesFromProfile(
      { reduced_motion: false, high_contrast: false },
      { tactileOutput: true, hapticCues: true, calmChrome: true, sensoryLoadMode: "gentle" },
    );
    expect(merged.calmChrome).toBe(true);
    expect(merged.sensoryLoadMode).toBe("gentle");
  });

  it("validates CVD palette modes and preserves device CVD preference on profile refresh", () => {
    expect(normaliseCvdPalette("protanopia")).toBe("protanopia");
    expect(normaliseCvdPalette("tritanopia")).toBe("tritanopia");
    expect(normaliseCvdPalette("unknown")).toBe("none");
    expect(readDocumentCvdPalette(document)).toBeNull();
    expect(
      accessibilityPreferencesFromProfile(
        { reduced_motion: false },
        { tactileOutput: true, hapticCues: true, cvdPalette: "tritanopia" },
      ).cvdPalette,
    ).toBe("tritanopia");
  });
});
