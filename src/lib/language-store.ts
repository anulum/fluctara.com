// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lightweight client-side interface language and RTL direction store.
"use client";

import { useSyncExternalStore } from "react";

/** Supported locales backed by complete, CI-verified shared-shell catalogues. */
export type SupportedLanguage = "en" | "sk";
/** Deterministic pseudo-RTL locale tag used to audit mirrored layouts without unreviewed RTL copy. */
export const PSEUDO_RTL_LOCALE = "qps-rtl";
/** Active rendered interface language tag (reviewed catalogue or deterministic `qps-rtl` QA locale). */
export type InterfaceLanguage = SupportedLanguage | typeof PSEUDO_RTL_LOCALE;
/** Inline text progression direction applied to the document root. */
export type TextDirection = "ltr" | "rtl";

/** Storage key for the non-private interface language preference. */
export const LANGUAGE_KEY = "fluctara_language";
/** English is the shell fallback when no usable preference is saved. */
export const DEFAULT_LANGUAGE: SupportedLanguage = "en";
/** Reviewed languages with a complete shipped interface dictionary. */
export const REVIEWED_INTERFACE_LANGUAGES: readonly SupportedLanguage[] = ["en", "sk"];

const RTL_PRIMARY_RE = /^(ar|dv|fa|he|ku|ps|sd|ug|ur|yi)(?:[-_]|$)/;

let currentLanguage: InterfaceLanguage = DEFAULT_LANGUAGE;
let languageRevision = 0;
const listeners = new Set<() => void>();

/** Monotonic counter incremented whenever the client applies an interface language change. */
export function interfaceLanguageRevision(): number {
  return languageRevision;
}

/** Identify language tags backed by a reviewed shipped interface dictionary. */
export function isSupportedInterfaceLanguage(language: string): language is SupportedLanguage {
  const lower = language.trim().toLowerCase();
  return lower === "en" || lower === "sk";
}

/** Identify tags backed by a genuinely rendered catalogue (reviewed locales or `qps-rtl`). */
export function isRenderedInterfaceLanguage(language: string): language is InterfaceLanguage {
  const lower = language.trim().toLowerCase();
  return isSupportedInterfaceLanguage(lower) || lower === PSEUDO_RTL_LOCALE;
}

/**
 * Resolve any supplied language tag to the catalogue actually rendered by the interface.
 *
 * Unsupported tags fall back to `"en"` so document `lang` and `dir` always match the rendered text.
 */
export function normalizedLanguage(language: string | null | undefined): InterfaceLanguage {
  const cleaned = language?.trim().toLowerCase() ?? "";
  if (cleaned === PSEUDO_RTL_LOCALE) return PSEUDO_RTL_LOCALE;
  if (cleaned === "sk") return "sk";
  return DEFAULT_LANGUAGE;
}

/** Resolve `"ltr"` or `"rtl"` text direction for any supplied BCP-47 or pseudo-RTL tag. */
export function textDirectionForLanguage(language: string | null | undefined): TextDirection {
  const cleaned = language?.trim().toLowerCase() ?? "";
  return cleaned === PSEUDO_RTL_LOCALE || RTL_PRIMARY_RE.test(cleaned) ? "rtl" : "ltr";
}

/** Read the current browser preference through its actual storage owner. */
function readStoredLanguage(): InterfaceLanguage {
  try {
    return normalizedLanguage(window.localStorage.getItem(LANGUAGE_KEY));
  } catch {
    return currentLanguage;
  }
}

/** Notify mounted language subscribers after an explicit preference change. */
function notify(): void {
  listeners.forEach((listener) => listener());
}

/** Synchronise the in-memory preference with the current browser value. */
function getSnapshot(): InterfaceLanguage {
  const stored = readStoredLanguage();
  if (stored !== currentLanguage) currentLanguage = stored;
  return currentLanguage;
}

/** Return the stable English snapshot used during static rendering. */
function getServerSnapshot(): InterfaceLanguage {
  return DEFAULT_LANGUAGE;
}

/** Register one mounted language listener and return its exact cleanup. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Persist the rendered interface language, apply matching document lang/dir, and notify subscribers. */
export function setInterfaceLanguage(language: string): InterfaceLanguage {
  languageRevision += 1;
  currentLanguage = normalizedLanguage(language);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LANGUAGE_KEY, currentLanguage);
    } catch {
      // Storage can be blocked in restricted browser contexts; retain in-memory language.
    }
    document.documentElement.lang = currentLanguage;
    document.documentElement.dir = textDirectionForLanguage(currentLanguage);
  }
  notify();
  return currentLanguage;
}

/** Subscribe a mounted component to the shared browser and static language snapshots. */
export function useInterfaceLanguage(): InterfaceLanguage {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Subscribe a mounted component to the active document text direction (`"ltr"` or `"rtl"`). */
export function useTextDirection(): TextDirection {
  return textDirectionForLanguage(useInterfaceLanguage());
}
