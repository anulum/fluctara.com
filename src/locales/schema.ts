// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed locale catalogue schema, ICU plural formatter, and RTL direction helpers.

/** Supported locales backed by complete, CI-verified shared-shell catalogues. */
export type SupportedLocale = "en" | "sk";

/** Ordered list of locales with complete shared-shell dictionaries. */
export const SUPPORTED_LOCALES: readonly SupportedLocale[] = ["en", "sk"];

/** Default fallback locale when no complete catalogue exists for a requested tag. */
export const DEFAULT_LOCALE: SupportedLocale = "en";

/** Deterministic pseudo-RTL locale tag used to audit mirrored layouts without shipping unreviewed RTL copy. */
export const PSEUDO_RTL_LOCALE = "qps-rtl";

/** Inline text progression direction applied to the document root. */
export type TextDirection = "ltr" | "rtl";

/** BCP-47 primary language subtags whose scripts progress right-to-left. */
export const RTL_LANGUAGE_CODES: readonly string[] = [
  "ar",
  "dv",
  "fa",
  "he",
  "ku",
  "ps",
  "sd",
  "ug",
  "ur",
  "yi",
];

/** Canonical shared-shell message catalogue implemented identically by every supported locale. */
export interface LocaleCatalogue {
  /** Shared application chrome, navigation groups, and anatomical audio labels. */
  app: {
    /** Product brand name. */
    brand: string;
    /** Sign-out button label. */
    signOut: string;
    /** Generic loading state copy. */
    loading: string;
    /** Previous navigation scroll label. */
    scrollNavLeft: string;
    /** Next navigation scroll label. */
    scrollNavRight: string;
    /** Theme toggle label for switching to light mode. */
    themeLight: string;
    /** Theme toggle label for switching to dark mode. */
    themeDark: string;
    /** Anatomical left ear / stereo channel label. */
    leftEar: string;
    /** Anatomical right ear / stereo channel label. */
    rightEar: string;
    /** Navigation group headings and route labels keyed by route `navKey`. */
    nav: Record<string, string>;
  };
  /** Language and accessibility settings screen copy. */
  language: {
    /** Screen heading. */
    title: string;
    /** Screen introductory paragraph. */
    intro: string;
    /** Fallback error when language listing fails. */
    loadError: string;
    /** Fallback error when saving preferences fails. */
    saveError: string;
    /** Interface language dropdown label. */
    interfaceLanguage: string;
    /** Which text takes precedence and when reviewed translations are available. */
    languageNotice: string;
    /** Pluralised count of available interface languages. */
    languagesAvailable: string;
    /** Accessibility fieldset legend. */
    accessibility: string;
    /** Reduce motion toggle label. */
    reduceMotion: string;
    /** Reduce motion explanatory hint. */
    reduceMotionHint: string;
    /** Tactile output toggle label. */
    tactileOutput: string;
    /** Tactile output explanatory hint. */
    tactileOutputHint: string;
    /** Vibration cues toggle label. */
    hapticCues: string;
    /** Vibration cues explanatory hint. */
    hapticCuesHint: string;
    /** High contrast toggle label. */
    highContrast: string;
    /** High contrast explanatory hint. */
    highContrastHint: string;
    /** Larger text toggle label. */
    largeText: string;
    /** Larger text explanatory hint. */
    largeTextHint: string;
    /** Dyslexia-friendly font toggle label. */
    dyslexiaFont: string;
    /** Dyslexia-friendly font explanatory hint. */
    dyslexiaFontHint: string;
    /** Calm Chrome toggle label. */
    calmChrome: string;
    /** Calm Chrome explanatory hint. */
    calmChromeHint: string;
    /** Gentle sensory-load governor toggle label. */
    gentleSensoryLoad: string;
    /** Gentle sensory-load governor explanatory hint. */
    gentleSensoryLoadHint: string;
    /** Colour-vision isoluminant palette selector label. */
    cvdPalette: string;
    /** Colour-vision isoluminant palette explanatory hint. */
    cvdPaletteHint: string;
    /** Default isoluminant palette option label. */
    cvdPaletteNone: string;
    /** Protanopia isoluminant palette option label. */
    cvdPaletteProtanopia: string;
    /** Deuteranopia isoluminant palette option label. */
    cvdPaletteDeuteranopia: string;
    /** Tritanopia isoluminant palette option label. */
    cvdPaletteTritanopia: string;
    /** Pending save button copy. */
    saving: string;
    /** Save button copy. */
    save: string;
    /** Saved confirmation status copy. */
    saved: string;
    /** Time-zone setting heading. */
    timeZone: string;
    /** Time-zone setting explanatory hint. */
    timeZoneHint: string;
    /** Save time-zone button label. */
    timeZoneSave: string;
    /** Saved time-zone confirmation text. */
    timeZoneSaved: string;
    /** Time-zone save failure message. */
    timeZoneError: string;
  };
}

/** Return `"rtl"` for right-to-left BCP-47 language tags and the deterministic `qps-rtl` pseudo-locale. */
export function directionForLocale(tag: string | null | undefined): TextDirection {
  const cleaned = tag?.trim().toLowerCase() ?? "";
  if (cleaned.length === 0) return "ltr";
  if (cleaned === PSEUDO_RTL_LOCALE || cleaned.startsWith(`${PSEUDO_RTL_LOCALE}-`)) {
    return "rtl";
  }
  const primary = cleaned.split(/[-_]/)[0];
  return RTL_LANGUAGE_CODES.includes(primary) ? "rtl" : "ltr";
}

interface ParsedPlaceholder {
  readonly name: string;
  readonly endIndex: number;
  readonly rawBody: string;
}

function parseTopLevelPlaceholder(template: string, openIndex: number): ParsedPlaceholder {
  let depth = 0;
  for (let i = openIndex; i < template.length; i++) {
    const ch = template[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        const rawBody = template.slice(openIndex + 1, i);
        const name = rawBody.split(",")[0].trim();
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
          throw new SyntaxError(`Invalid placeholder name "${name}" in template "${template}"`);
        }
        return { name, endIndex: i, rawBody };
      }
    }
  }
  throw new SyntaxError(`Unbalanced opening brace at index ${openIndex} in template "${template}"`);
}

const VALID_PLURAL_KEYWORDS = new Set(["zero", "one", "two", "few", "many", "other"]);

function isValidPluralSelector(key: string): boolean {
  return VALID_PLURAL_KEYWORDS.has(key) || /^=\d+$/.test(key);
}

function parsePluralCases(body: string): Record<string, string> {
  const cases: Record<string, string> = {};
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (i >= body.length) break;
    const keyStart = i;
    while (i < body.length && !/[\s{}]/.test(body[i])) i += 1;
    const caseKey = body.slice(keyStart, i);
    if (!isValidPluralSelector(caseKey)) {
      throw new SyntaxError(`Invalid plural selector "${caseKey}"`);
    }
    while (i < body.length && /\s/.test(body[i])) i += 1;
    if (body[i] !== "{") {
      throw new SyntaxError(`Expected "{" after plural selector "${caseKey}"`);
    }
    let depth = 0;
    const contentStart = i + 1;
    let contentEnd = -1;
    for (; i < body.length; i++) {
      if (body[i] === "{") depth += 1;
      else if (body[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          contentEnd = i;
          i += 1;
          break;
        }
      }
    }
    if (contentEnd < 0 || depth !== 0) {
      throw new SyntaxError(`Unclosed plural branch for selector "${caseKey}"`);
    }
    cases[caseKey] = body.slice(contentStart, contentEnd);
  }
  if (!("other" in cases)) {
    throw new SyntaxError('ICU plural block requires an explicit "other" fallback branch');
  }
  return cases;
}

/**
 * Extract sorted unique placeholder token names from a message template.
 *
 * Enforces balanced braces, valid placeholder identifiers, and strict ICU plural syntax
 * (valid CLDR selectors and a mandatory `other` fallback branch).
 */
export function extractPlaceholders(template: string): string[] {
  const names = new Set<string>();
  for (let i = 0; i < template.length; i++) {
    const ch = template[i];
    if (ch === "}") {
      throw new SyntaxError(`Unmatched closing brace at index ${i} in template "${template}"`);
    }
    if (ch === "{") {
      const parsed = parseTopLevelPlaceholder(template, i);
      names.add(parsed.name);
      const commaIdx = parsed.rawBody.indexOf(",");
      if (commaIdx >= 0) {
        const rest = parsed.rawBody.slice(commaIdx + 1);
        const secondComma = rest.indexOf(",");
        if (secondComma >= 0 && rest.slice(0, secondComma).trim() === "plural") {
          const cases = parsePluralCases(rest.slice(secondComma + 1));
          for (const branch of Object.values(cases)) {
            for (const nested of extractPlaceholders(branch)) names.add(nested);
          }
        }
      }
      i = parsed.endIndex;
    }
  }
  return [...names].sort();
}

function selectPluralCategory(count: number, locale: string): string {
  const tag =
    locale.trim().toLowerCase() === PSEUDO_RTL_LOCALE || locale.trim().length === 0
      ? "en"
      : locale;
  try {
    return new Intl.PluralRules(tag).select(count);
  } catch {
    return new Intl.PluralRules("en").select(count);
  }
}

/**
 * Format a message template supporting `{name}` interpolation and locale-aware ICU
 * `{count, plural, ...}` forms backed by `Intl.PluralRules` with mandatory `other` fallback.
 */
export function formatMessage(
  template: string,
  params: Record<string, string | number> = {},
  locale = "en",
): string {
  let out = "";
  for (let i = 0; i < template.length; i++) {
    const ch = template[i];
    if (ch === "}") {
      throw new SyntaxError(`Unmatched closing brace at index ${i} in template "${template}"`);
    }
    if (ch !== "{") {
      out += ch;
      continue;
    }
    const parsed = parseTopLevelPlaceholder(template, i);
    i = parsed.endIndex;
    const value = params[parsed.name];
    const commaIdx = parsed.rawBody.indexOf(",");
    if (commaIdx < 0) {
      out += value === undefined ? `{${parsed.name}}` : String(value);
      continue;
    }
    const rest = parsed.rawBody.slice(commaIdx + 1);
    const secondComma = rest.indexOf(",");
    const kind = secondComma >= 0 ? rest.slice(0, secondComma).trim() : "";
    if (kind !== "plural") {
      out += value === undefined ? `{${parsed.name}}` : String(value);
      continue;
    }
    const cases = parsePluralCases(rest.slice(secondComma + 1));
    const count = typeof value === "number" ? value : Number(value ?? 0);
    const exactKey = `=${count}`;
    const category = selectPluralCategory(count, locale);
    const branch = cases[exactKey] ?? cases[category] ?? cases.other;
    out += formatMessage(branch.replaceAll("#", String(count)), params, locale);
  }
  return out;
}

/** Flatten a nested locale dictionary into dot-delimited leaf keys. */
export function flattenCatalogue(
  catalogue: Record<string, unknown>,
  prefix = "",
): Record<string, string> {
  const flat: Record<string, string> = {};
  for (const [key, value] of Object.entries(catalogue)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      flat[path] = value;
    } else if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      Object.assign(flat, flattenCatalogue(value as Record<string, unknown>, path));
    }
  }
  return flat;
}

function pseudoRtlTransformString(input: string): string {
  // Preserve every ICU placeholder untouched while expanding visible text with RTL markers.
  return `\u200F⟦${input} · ٠٠⟧\u200F`;
}

function transformRecordPseudoRtl<T>(node: T): T {
  if (typeof node === "string") {
    return pseudoRtlTransformString(node) as T;
  }
  const entries = Object.entries(node as Record<string, unknown>).map(([k, v]) => [
    k,
    transformRecordPseudoRtl(v),
  ]);
  return Object.fromEntries(entries) as T;
}

/** Build a deterministic pseudo-RTL catalogue from a reference catalogue for RTL layout audits. */
export function createPseudoRtlCatalogue(source: LocaleCatalogue): LocaleCatalogue {
  return transformRecordPseudoRtl(source);
}
