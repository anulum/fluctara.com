// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-side interface language store, RTL direction state, and typed locale catalogues.
"use client";

import { EN_CATALOGUE } from "@/locales/en";
import { SK_CATALOGUE } from "@/locales/sk";
import {
  createPseudoRtlCatalogue,
  formatMessage,
  type LocaleCatalogue,
  type SupportedLocale,
} from "@/locales/schema";
import {
  DEFAULT_LANGUAGE,
  LANGUAGE_KEY,
  PSEUDO_RTL_LOCALE,
  REVIEWED_INTERFACE_LANGUAGES,
  interfaceLanguageRevision,
  isRenderedInterfaceLanguage,
  isSupportedInterfaceLanguage,
  normalizedLanguage,
  setInterfaceLanguage,
  textDirectionForLanguage,
  useInterfaceLanguage,
  useTextDirection,
  type InterfaceLanguage,
  type SupportedLanguage,
  type TextDirection,
} from "./language-store";

const LOCALE_CATALOGUES: Record<SupportedLocale, LocaleCatalogue> = {
  en: EN_CATALOGUE,
  sk: SK_CATALOGUE,
};

let cachedPseudoRtl: LocaleCatalogue | null = null;

function pseudoRtlCatalogue(): LocaleCatalogue {
  if (!cachedPseudoRtl) cachedPseudoRtl = createPseudoRtlCatalogue(EN_CATALOGUE);
  return cachedPseudoRtl;
}

/** Canonical shared-shell message catalogue shape. */
export type Messages = LocaleCatalogue;

export {
  DEFAULT_LANGUAGE,
  LANGUAGE_KEY,
  PSEUDO_RTL_LOCALE,
  REVIEWED_INTERFACE_LANGUAGES,
  formatMessage,
  interfaceLanguageRevision,
  isRenderedInterfaceLanguage,
  isSupportedInterfaceLanguage,
  normalizedLanguage,
  setInterfaceLanguage,
  textDirectionForLanguage,
  useInterfaceLanguage,
  useTextDirection,
  type InterfaceLanguage,
  type SupportedLanguage,
  type TextDirection,
};

/** Choose the complete shared-shell dictionary corresponding to `language`. */
export function messagesFor(language: string): Messages {
  const resolved = normalizedLanguage(language);
  if (resolved === PSEUDO_RTL_LOCALE) {
    return pseudoRtlCatalogue();
  }
  return LOCALE_CATALOGUES[resolved];
}

/** Read shared-shell text for the current subscribed interface language. */
export function useMessages(): Messages {
  return messagesFor(useInterfaceLanguage());
}
