// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Barrel exports for typed locale catalogues, ICU formatting, and parity auditing.

import { EN_CATALOGUE } from "./en";
import { SK_CATALOGUE } from "./sk";
import {
  createPseudoRtlCatalogue,
  DEFAULT_LOCALE,
  directionForLocale,
  extractPlaceholders,
  flattenCatalogue,
  formatMessage,
  PSEUDO_RTL_LOCALE,
  RTL_LANGUAGE_CODES,
  SUPPORTED_LOCALES,
  type LocaleCatalogue,
  type SupportedLocale,
  type TextDirection,
} from "./schema";

export {
  createPseudoRtlCatalogue,
  DEFAULT_LOCALE,
  directionForLocale,
  EN_CATALOGUE,
  extractPlaceholders,
  flattenCatalogue,
  formatMessage,
  PSEUDO_RTL_LOCALE,
  RTL_LANGUAGE_CODES,
  SK_CATALOGUE,
  SUPPORTED_LOCALES,
  type LocaleCatalogue,
  type SupportedLocale,
  type TextDirection,
};
export {
  auditLocaleCatalogues,
  type LocaleParityIssue,
  type LocaleParityIssueKind,
} from "./parity";

/** Complete shared-shell catalogues indexed by supported BCP-47 locale tag. */
export const LOCALE_CATALOGUES: Record<SupportedLocale, LocaleCatalogue> = {
  en: EN_CATALOGUE,
  sk: SK_CATALOGUE,
};

/** Cached deterministic pseudo-RTL catalogue built from the English reference catalogue. */
export const PSEUDO_RTL_CATALOGUE: LocaleCatalogue = createPseudoRtlCatalogue(EN_CATALOGUE);
