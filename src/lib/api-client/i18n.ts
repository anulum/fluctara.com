// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: interface languages and the accessibility profile

/**
 * Types and client methods for `/api/v1/i18n`: the supported interface languages and the
 * caller's language and accessibility profile. Saving merges validated settings onto the
 * stored profile; unknown settings are ignored and invalid values are refused.
 *
 * @module
 */
import { request } from "./transport";

/** A supported interface language. */
export interface Language {
  /** Language code, for example `en` or `de`. */
  code: string;
  /** English name of the language. */
  name: string;
  /** Name of the language in itself. */
  native: string;
  /** Writing direction: `ltr` or `rtl`. */
  dir: string;
}

/** The supported interface languages. */
export interface LanguageList {
  /** Every supported language. */
  languages: Language[];
}

/** The caller's saved accessibility profile (flat AccessibilityProfile fields). */
export interface PreferenceProfile {
  /** Chosen interface language code, or `null` until one is chosen. */
  language?: string | null;
  /** Whether the high-contrast theme is on. */
  high_contrast?: boolean;
  /** Whether motion is reduced. */
  reduced_motion?: boolean;
  /** Whether the dyslexia-friendly typeface is on. */
  dyslexia_friendly?: boolean;
  /** Whether the interface is tuned for a screen reader. */
  screen_reader?: boolean;
  /** Text scale factor, above 0 and at most 5; 1 is the default size. */
  font_scale?: number;
  /** Account preference for the active presentation lens. */
  presentation_lens?: "contemplative" | "instrumentation";
}

/** Client methods for the language and accessibility routes, merged into the shared `api` object. */
export const i18nApi = {
  /** The supported interface languages. */
  i18nLanguages: () =>
    request<LanguageList>("/api/v1/i18n/languages", {}, true),

  /** The caller's saved language and accessibility profile, or the defaults when none is saved. */
  getPreferenceProfile: () =>
    request<PreferenceProfile>("/api/v1/i18n/profiles", {}, true),

  /** Persist the caller's language + accessibility settings. */
  setPreferenceProfile: (settings: Record<string, unknown>) =>
    request<PreferenceProfile>(
      "/api/v1/i18n/profiles",
      { method: "POST", body: JSON.stringify({ settings }) },
      true,
    ),
};
