// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Locale catalogue parity auditor enforcing key, placeholder, and marker invariants.

import { extractPlaceholders, flattenCatalogue } from "./schema";

/** Category of defect discovered by the locale catalogue parity gate. */
export type LocaleParityIssueKind =
  | "missing"
  | "extra"
  | "empty"
  | "placeholder_marker"
  | "unbalanced_braces"
  | "placeholder_mismatch";

/** Single parity violation reported against a locale catalogue key. */
export interface LocaleParityIssue {
  /** Locale tag where the violation occurred. */
  readonly locale: string;
  /** Dot-delimited catalogue key path. */
  readonly key: string;
  /** Machine-readable defect category. */
  readonly kind: LocaleParityIssueKind;
  /** Concise explanation of the defect. */
  readonly detail: string;
}

const UNFINISHED_MARKER_RE = /\b(?:TODO|TBD|FIXME|XXX)\b|\?\?\?/i;

function safePlaceholders(
  locale: string,
  key: string,
  value: string,
  issues: LocaleParityIssue[],
): string[] | null {
  try {
    return extractPlaceholders(value);
  } catch (err) {
    issues.push({
      locale,
      key,
      kind: "unbalanced_braces",
      detail: (err as Error).message,
    });
    return null;
  }
}

/**
 * Audit every locale catalogue against `reference`, refusing missing keys, extra keys,
 * blank strings, unfinished translation markers, unbalanced braces, and mismatched placeholders.
 */
export function auditLocaleCatalogues(
  reference: Record<string, unknown>,
  catalogues: Record<string, Record<string, unknown>>,
  referenceLocale = "en",
): LocaleParityIssue[] {
  const issues: LocaleParityIssue[] = [];
  const refFlat = flattenCatalogue(reference);
  const refPlaceholders = new Map<string, string[]>();

  for (const [key, value] of Object.entries(refFlat)) {
    if (value.trim().length === 0) {
      issues.push({
        locale: referenceLocale,
        key,
        kind: "empty",
        detail: "Reference translation value must not be empty",
      });
    } else if (UNFINISHED_MARKER_RE.test(value)) {
      issues.push({
        locale: referenceLocale,
        key,
        kind: "placeholder_marker",
        detail: "Reference translation contains an unfinished placeholder marker",
      });
    }
    const tokens = safePlaceholders(referenceLocale, key, value, issues);
    if (tokens !== null) refPlaceholders.set(key, tokens);
  }

  for (const [locale, catalogue] of Object.entries(catalogues)) {
    const flat = flattenCatalogue(catalogue);
    for (const key of Object.keys(refFlat)) {
      if (!(key in flat)) {
        issues.push({
          locale,
          key,
          kind: "missing",
          detail: `Key "${key}" is missing from locale "${locale}"`,
        });
        continue;
      }
      const value = flat[key];
      if (value.trim().length === 0) {
        issues.push({
          locale,
          key,
          kind: "empty",
          detail: `Key "${key}" in locale "${locale}" is empty`,
        });
        continue;
      }
      if (UNFINISHED_MARKER_RE.test(value)) {
        issues.push({
          locale,
          key,
          kind: "placeholder_marker",
          detail: `Key "${key}" in locale "${locale}" contains an unfinished marker`,
        });
      }
      const tokens = safePlaceholders(locale, key, value, issues);
      const expectedTokens = refPlaceholders.get(key);
      if (tokens !== null && expectedTokens !== undefined) {
        if (tokens.join(",") !== expectedTokens.join(",")) {
          issues.push({
            locale,
            key,
            kind: "placeholder_mismatch",
            detail: `Expected placeholders [${expectedTokens.join(", ")}], got [${tokens.join(", ")}]`,
          });
        }
      }
    }
    for (const key of Object.keys(flat)) {
      if (!(key in refFlat)) {
        issues.push({
          locale,
          key,
          kind: "extra",
          detail: `Unexpected key "${key}" not present in reference locale "${referenceLocale}"`,
        });
      }
    }
  }

  return issues;
}
