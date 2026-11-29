// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Persisted accessibility preferences and document application.

import type { PreferenceProfile } from "./api";
import {
  normaliseSensoryLoadMode,
  notifySensoryLoadPolicyChanged,
  type SensoryLoadMode,
} from "./sensory-load-governor";

/** First-party storage key for the validated accessibility preference record. */
export const ACCESSIBILITY_KEY = "fluctara_accessibility";

/**
 * Persisted visual, motion and non-visual output preferences applied to the document root.
 *
 * Visual motion, tactile output and haptic cues are three separate axes. Reduced motion
 * governs only the visual axis: people who turn animation off, often for photosensitivity
 * or migraine, keep the non-visual channels unless they switch those off too.
 */
export interface AccessibilityPreferences {
  /** Disable non-essential motion and animated visualisation. */
  reducedMotion: boolean;
  /** Allow tactile output (the tactile stem) once the listener starts it. */
  tactileOutput: boolean;
  /** Allow vibration cues (for example the breathing pacer's) once the listener asks for them. */
  hapticCues: boolean;
  /** Use the explicit higher-contrast colour palette. */
  highContrast: boolean;
  /** Use the wider-spaced system-font alternative. */
  dyslexiaFont: boolean;
  /** Root font scale, bounded from 1 to 2 inclusive. */
  fontScale: number;
  /** Warm low-contrast palette, predictable transitions, and zero surprise popups. */
  calmChrome: boolean;
  /** Neurodivergent sensory-load governance profile (`standard` or `gentle`). */
  sensoryLoadMode: SensoryLoadMode;
}

/** Preferences used when no valid local or authenticated profile exists. */
export const DEFAULT_ACCESSIBILITY_PREFERENCES: AccessibilityPreferences = {
  reducedMotion: false,
  tactileOutput: true,
  hapticCues: true,
  highContrast: false,
  dyslexiaFont: false,
  fontScale: 1,
  calmChrome: false,
  sensoryLoadMode: "standard",
};

type PreferenceProfileResponse = PreferenceProfile & { settings?: PreferenceProfile };

function boundedFontScale(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(1, Math.min(2, value))
    : 1;
}

/**
 * Validate a stored or supplied record.
 *
 * A record written before the tactile and haptic axes existed has neither field. Reduced
 * motion used to silence both, so such a record keeps that effect: each missing axis is
 * off when reduced motion is on and on otherwise. Nobody's tactile or haptic behaviour
 * changes silently; the settings page shows all three axes for an explicit change.
 */
function normalisePreferences(
  preferences: Partial<AccessibilityPreferences>,
): AccessibilityPreferences {
  const reducedMotion = preferences.reducedMotion === true;
  const legacyDefault = !reducedMotion;
  return {
    reducedMotion,
    tactileOutput:
      typeof preferences.tactileOutput === "boolean" ? preferences.tactileOutput : legacyDefault,
    hapticCues:
      typeof preferences.hapticCues === "boolean" ? preferences.hapticCues : legacyDefault,
    highContrast: preferences.highContrast === true,
    dyslexiaFont: preferences.dyslexiaFont === true,
    fontScale: boundedFontScale(preferences.fontScale),
    calmChrome: preferences.calmChrome === true,
    sensoryLoadMode: normaliseSensoryLoadMode(preferences.sensoryLoadMode),
  };
}

/** Return settings from either the flat or wrapped preference API response. */
export function profileSettings(profile: PreferenceProfileResponse): PreferenceProfile {
  return "settings" in profile ? profile.settings ?? {} : profile;
}

/**
 * Convert an authenticated preference profile into the local document model.
 *
 * The account profile has no tactile or haptic field, so those two axes come from this
 * device's own record (`device`, normally `readAccessibilityPreferences()`): a choice made
 * on this device, or a migrated legacy record, survives every profile refresh. Reduced
 * motion in the profile does not switch them off.
 */
export function accessibilityPreferencesFromProfile(
  profile: PreferenceProfile,
  device: Pick<AccessibilityPreferences, "tactileOutput" | "hapticCues"> &
    Partial<Pick<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode">>,
): AccessibilityPreferences {
  return normalisePreferences({
    reducedMotion: profile.reduced_motion ?? false,
    tactileOutput: device.tactileOutput,
    hapticCues: device.hapticCues,
    highContrast: profile.high_contrast ?? false,
    dyslexiaFont: profile.dyslexia_friendly ?? false,
    fontScale: profile.font_scale ?? 1,
    calmChrome: device.calmChrome === true,
    sensoryLoadMode: normaliseSensoryLoadMode(device.sensoryLoadMode),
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
  root.dataset.tactileOutput = normalised.tactileOutput ? "on" : "off";
  root.dataset.hapticCues = normalised.hapticCues ? "on" : "off";
  root.dataset.highContrast = normalised.highContrast ? "true" : "false";
  root.dataset.dyslexiaFont = normalised.dyslexiaFont ? "true" : "false";
  root.dataset.calmChrome = normalised.calmChrome ? "true" : "false";
  root.dataset.sensoryLoad = normalised.sensoryLoadMode;
  root.style.fontSize =
    normalised.fontScale === 1 ? "" : `${normalised.fontScale * 100}%`;
  notifySensoryLoadPolicyChanged(root.ownerDocument);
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
