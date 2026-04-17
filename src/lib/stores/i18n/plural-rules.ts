// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n CLDR Plural Rule Tables
//
// Plural-form selector implementing the four rule families actually used by
// Fluctara's supported locale set. `default` covers Germanic / Romance
// languages, `slavic` covers Russian / Polish / Ukrainian / Czech / Slovak,
// `arabic` covers Arabic / Hebrew / Persian / Urdu, `eastAsian` covers
// Japanese / Chinese / Korean.

export type PluralForm = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

export const PLURAL_FAMILIES: Record<string, (n: number) => PluralForm> = {
	default: (n) => (n === 1 ? 'one' : 'other'),
	slavic: (n) => {
		if (n === 1) return 'one';
		if (n >= 2 && n <= 4) return 'few';
		return 'other';
	},
	arabic: (n) => {
		if (n === 0) return 'zero';
		if (n === 1) return 'one';
		if (n === 2) return 'two';
		if (n >= 3 && n <= 10) return 'few';
		return 'other';
	},
	eastAsian: () => 'other'
};

export const LANGUAGE_FAMILY: Record<string, keyof typeof PLURAL_FAMILIES> = {
	en: 'default', es: 'default', fr: 'default', de: 'default',
	it: 'default', pt: 'default', nl: 'default',
	ru: 'slavic', pl: 'slavic', uk: 'slavic', cs: 'slavic', sk: 'slavic',
	ar: 'arabic', he: 'arabic', fa: 'arabic', ur: 'arabic',
	ja: 'eastAsian', zh: 'eastAsian', 'zh-TW': 'eastAsian', ko: 'eastAsian'
};

/**
 * Pick a plural form string from a `{ one, other, ...}` bucket given `count`
 * and the current locale. Falls back to `other` → `one` → any string value.
 */
export function pickPlural(
	bucket: Record<string, unknown>,
	count: number,
	locale: string
): string | undefined {
	const family = LANGUAGE_FAMILY[locale] ?? 'default';
	const form = PLURAL_FAMILIES[family](count);
	const candidate = bucket[form] ?? bucket.other ?? bucket.one;
	if (typeof candidate === 'string') return candidate;
	const fallback = Object.values(bucket).find((v) => typeof v === 'string');
	return typeof fallback === 'string' ? fallback : undefined;
}

/** Substitute `{{var}}` tokens against a values map. Missing keys are left verbatim. */
export function interpolate(text: string, values: Record<string, unknown>): string {
	return text.replace(/\{\{(\w+)\}\}/g, (match, key) =>
		values[key] !== undefined ? String(values[key]) : match
	);
}
