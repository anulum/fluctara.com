// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Persisted accessibility preferences and document application.

import type { PreferenceProfile } from "./api";

/** First-party storage key for the validated accessibility preference record. */
export const ACCESSIBILITY_KEY = "fluctara_accessibility";

/** Persisted visual and motion preferences applied to the document root. */
export interface AccessibilityPreferences {
  /** Disable non-essential motion and animated visualisation. */
  reducedMotion: boolean;
  /** Use the explicit higher-contrast colour palette. */
  highContrast: boolean;
  /** Use the wider-spaced system-font alternative. */
  dyslexiaFont: boolean;
  /** Root font scale, bounded from 1 to 2 inclusive. */
  fontScale: number;
}

/** Preferences used when no valid local or authenticated profile exists. */
export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  reducedMotion: false,
  highContrast: false,
  dyslexiaFont: false,
  fontScale: 1,
};

type PreferenceProfileResponse = PreferenceProfile & { settings?: PreferenceProfile };

function boundedFontScale(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(1, Math.min(2, value))
    : 1;
}

function normalisePreferences(
  preferences: Partial<AccessibilityPreferences>,
): AccessibilityPreferences {
  return {
    reducedMotion: preferences.reducedMotion === true,
    highContrast: preferences.highContrast === true,
    dyslexiaFont: preferences.dyslexiaFont === true,
    fontScale: boundedFontScale(preferences.fontScale),
  };
}

/** Return settings from either the flat or wrapped preference API response. */
export function profileSettings(profile: PreferenceProfileResponse): PreferenceProfile {
  return "settings" in profile ? profile.settings ?? {} : profile;
}

/** Convert an authenticated preference profile into the local document model. */
export function accessibilityPreferencesFromProfile(
  profile: PreferenceProfile,
): AccessibilityPreferences {
  return normalisePreferences({
    reducedMotion: profile.reduced_motion ?? false,
    highContrast: profile.high_contrast ?? false,
    dyslexiaFont: profile.dyslexia_friendly ?? false,
    fontScale: profile.font_scale ?? 1,
  });
}

/** Read and validate the first-party accessibility preference record. */
export function readAccessibilityPreferences(): AccessibilityPreferences {
  if (typeof window === "undefined") return DEFAULT_ACCESSIBILITY_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(ACCESSIBILITY_KEY);
    if (!raw) return DEFAULT_ACCESSIBILITY_PREFERENCES;
    return normalisePreferences(
      JSON.parse(raw) as Partial<AccessibilityPreferences>,
    );
  } catch {
    return DEFAULT_ACCESSIBILITY_PREFERENCES;
  }
}

/** Apply validated accessibility preferences to the current document root. */
export function applyAccessibilityPreferences(
  preferences: AccessibilityPreferences,
): void {
  if (typeof document === "undefined") return;
  const normalised = normalisePreferences(preferences);
  const root = document.documentElement;
  root.dataset.reduceMotion = normalised.reducedMotion ? "true" : "false";
  root.dataset.highContrast = normalised.highContrast ? "true" : "false";
  root.dataset.dyslexiaFont = normalised.dyslexiaFont ? "true" : "false";
  root.style.fontSize =
    normalised.fontScale === 1 ? "" : `${normalised.fontScale * 100}%`;
}

/** Persist validated preferences when storage is available and always apply them. */
export function persistAccessibilityPreferences(
  preferences: AccessibilityPreferences,
): void {
  const normalised = normalisePreferences(preferences);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACCESSIBILITY_KEY, JSON.stringify(normalised));
    } catch {
      // Storage can be unavailable while document-level accessibility remains usable.
    }
  }
  applyAccessibilityPreferences(normalised);
}
