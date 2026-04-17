// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Supported Locales
//
// 20-locale catalogue shared by the i18n runtime and the language picker UI.
// Matches the locale JSON files under `static/i18n/locales/`.

export const LOCALE_KEY = 'fluctara:locale';

export type LocaleMeta = {
	code: string;
	name: string;
	nativeName: string;
	dir: 'ltr' | 'rtl';
};

export const AVAILABLE_LOCALES: LocaleMeta[] = [
	{ code: 'en', name: 'English', nativeName: 'English', dir: 'ltr' },
	{ code: 'es', name: 'Spanish', nativeName: 'Español', dir: 'ltr' },
	{ code: 'fr', name: 'French', nativeName: 'Français', dir: 'ltr' },
	{ code: 'de', name: 'German', nativeName: 'Deutsch', dir: 'ltr' },
	{ code: 'it', name: 'Italian', nativeName: 'Italiano', dir: 'ltr' },
	{ code: 'pt', name: 'Portuguese', nativeName: 'Português', dir: 'ltr' },
	{ code: 'nl', name: 'Dutch', nativeName: 'Nederlands', dir: 'ltr' },
	{ code: 'pl', name: 'Polish', nativeName: 'Polski', dir: 'ltr' },
	{ code: 'cs', name: 'Czech', nativeName: 'Čeština', dir: 'ltr' },
	{ code: 'sk', name: 'Slovak', nativeName: 'Slovenčina', dir: 'ltr' },
	{ code: 'ru', name: 'Russian', nativeName: 'Русский', dir: 'ltr' },
	{ code: 'uk', name: 'Ukrainian', nativeName: 'Українська', dir: 'ltr' },
	{ code: 'ja', name: 'Japanese', nativeName: '日本語', dir: 'ltr' },
	{ code: 'ko', name: 'Korean', nativeName: '한국어', dir: 'ltr' },
	{ code: 'zh', name: 'Chinese (Simplified)', nativeName: '简体中文', dir: 'ltr' },
	{ code: 'zh-TW', name: 'Chinese (Traditional)', nativeName: '繁體中文', dir: 'ltr' },
	{ code: 'ar', name: 'Arabic', nativeName: 'العربية', dir: 'rtl' },
	{ code: 'he', name: 'Hebrew', nativeName: 'עברית', dir: 'rtl' },
	{ code: 'fa', name: 'Persian', nativeName: 'فارسی', dir: 'rtl' },
	{ code: 'ur', name: 'Urdu', nativeName: 'اردو', dir: 'rtl' }
];

const LOCALE_CODES = new Set(AVAILABLE_LOCALES.map((l) => l.code));

export function isSupportedLocale(code: string): boolean {
	return LOCALE_CODES.has(code);
}

export function metaFor(code: string): LocaleMeta | undefined {
	return AVAILABLE_LOCALES.find((l) => l.code === code);
}

/**
 * Detect the best initial locale:
 *   1. value stored in localStorage under LOCALE_KEY
 *   2. first exact navigator.languages entry we support (e.g. zh-TW)
 *   3. first base-language match (e.g. en-GB → en)
 *   4. 'en' fallback
 */
export function loadInitialLocale(): string {
	if (typeof localStorage !== 'undefined') {
		const stored = localStorage.getItem(LOCALE_KEY);
		if (stored && isSupportedLocale(stored)) return stored;
	}
	if (typeof navigator !== 'undefined') {
		const langs = navigator.languages ?? [navigator.language ?? 'en'];
		for (const lang of langs) {
			if (isSupportedLocale(lang)) return lang;
			const base = lang.split('-')[0]?.toLowerCase() ?? '';
			if (isSupportedLocale(base)) return base;
		}
	}
	return 'en';
}
