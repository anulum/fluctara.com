// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Persisted accessibility preferences and document application.

import type { PreferenceProfile } from "./api";
import { readDocumentCvdPalette, type CvdDeficiency } from "./cymatics/palettes";
export { readDocumentCvdPalette };
import {
  normaliseSensoryLoadMode,
  notifySensoryLoadPolicyChanged,
  type SensoryLoadMode,
} from "./sensory-load-governor";

/** First-party storage key for the validated accessibility preference record. */
export const ACCESSIBILITY_KEY = "fluctara_accessibility";

let accessibilityRevision = 0;

/** Monotonic counter incremented whenever client code writes accessibility preferences. */
export function accessibilityPreferencesRevision(): number {
  return accessibilityRevision;
}

/** Colour-vision deficiency isoluminant LUT override mode stored on this device. */
export type CvdPaletteMode = "none" | CvdDeficiency;

const VALID_CVD_MODES = new Set<CvdPaletteMode>([
  "none",
  "protanopia",
  "deuteranopia",
  "tritanopia",
]);

/** Coerce an arbitrary stored value into a supported CVD palette mode. */
export function normaliseCvdPalette(value: unknown): CvdPaletteMode {
  if (typeof value === "string" && VALID_CVD_MODES.has(value as CvdPaletteMode)) {
    return value as CvdPaletteMode;
  }
  return "none";
}

/**
 * Validated accessibility preferences applied to the document root.
 *
 * `reducedMotion`, `tactileOutput`, and `hapticCues` are independent axes:
 * lowering visual motion never silences tactile transducers or breath-cue
 * vibration, and turning either off leaves visual motion unchanged.
 */
export interface AccessibilityPreferences {
  /** Reduce visual animations and motion transitions only. */
  reducedMotion: boolean;
  /** Allow tactile/sub-bass transducer playback; device-held, independent of reduced motion. */
  tactileOutput: boolean;
  /** Allow device vibration breath cues; device-held, independent of reduced motion. */
  hapticCues: boolean;
  /** Increase text, border, and focus contrast. */
  highContrast: boolean;
  /** Use the wider-spaced system-font alternative. */
  dyslexiaFont: boolean;
  /** Root font scale, bounded from 1 to 2 inclusive. */
  fontScale: number;
  /** Warm low-contrast palette, predictable transitions, and zero surprise popups. */
  calmChrome: boolean;
  /** Neurodivergent sensory-load governance profile (`standard` or `gentle`). */
  sensoryLoadMode: SensoryLoadMode;
  /** Optional Brettel/Viénot dichromatic isoluminant LUT override for live cymatic visuals. */
  cvdPalette: CvdPaletteMode;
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
  cvdPalette: "none",
};

type PreferenceProfileResponse = PreferenceProfile & { settings?: PreferenceProfile };

function boundedFontScale(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 1) return 1;
  return Math.min(2, value);
}

function normalisePreferences(
  raw: Partial<AccessibilityPreferences> | null | undefined,
): AccessibilityPreferences {
  const preferences = raw && typeof raw === "object" ? raw : {};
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
    cvdPalette: normaliseCvdPalette(preferences.cvdPalette),
  };
}

/** Return settings from either the flat or wrapped preference API response. */
export function profileSettings(profile: PreferenceProfileResponse): PreferenceProfile {
  return "settings" in profile ? profile.settings ?? {} : profile;
}

/**
 * Convert an authenticated preference profile into the local document model.
 *
 * Device-held axes (tactile, haptic, Calm Chrome, sensory-load mode, and colour-vision LUT)
 * are preserved from this device's own record (`device`).
 */
export function accessibilityPreferencesFromProfile(
  profile: PreferenceProfile,
  device: Pick<AccessibilityPreferences, "tactileOutput" | "hapticCues"> &
    Partial<Pick<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode" | "cvdPalette">>,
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
    cvdPalette: normaliseCvdPalette(device.cvdPalette),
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
  preferences: Omit<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode" | "cvdPalette"> &
    Partial<Pick<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode" | "cvdPalette">>,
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
  root.dataset.cvdPalette = normalised.cvdPalette;
  root.style.fontSize =
    normalised.fontScale === 1 ? "" : `${normalised.fontScale * 100}%`;
  notifySensoryLoadPolicyChanged(root.ownerDocument);
}

/** Persist validated preferences when storage is available and always apply them. */
export function persistAccessibilityPreferences(
  preferences: Omit<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode" | "cvdPalette"> &
    Partial<Pick<AccessibilityPreferences, "calmChrome" | "sensoryLoadMode" | "cvdPalette">>,
): void {
  accessibilityRevision += 1;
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
