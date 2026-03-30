// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Store
import { api } from '$lib/api/client';

const LOCALE_KEY = 'fluctara:locale';

const AVAILABLE_LOCALES = [
	{ code: 'en', name: 'English', dir: 'ltr' },
	{ code: 'sk', name: 'Slovensky', dir: 'ltr' },
	{ code: 'de', name: 'Deutsch', dir: 'ltr' },
	{ code: 'cs', name: 'Cesky', dir: 'ltr' },
	{ code: 'fr', name: 'Francais', dir: 'ltr' },
	{ code: 'es', name: 'Espanol', dir: 'ltr' },
	{ code: 'it', name: 'Italiano', dir: 'ltr' },
	{ code: 'pt', name: 'Portugues', dir: 'ltr' },
	{ code: 'nl', name: 'Nederlands', dir: 'ltr' },
	{ code: 'pl', name: 'Polski', dir: 'ltr' },
	{ code: 'ru', name: 'Russkiy', dir: 'ltr' },
	{ code: 'uk', name: 'Ukrainska', dir: 'ltr' },
	{ code: 'ja', name: 'Nihongo', dir: 'ltr' },
	{ code: 'ko', name: 'Hangugeo', dir: 'ltr' },
	{ code: 'zh', name: 'Zhongwen', dir: 'ltr' },
	{ code: 'zh-TW', name: 'Fantizi', dir: 'ltr' },
	{ code: 'ar', name: 'Arabiyya', dir: 'rtl' },
	{ code: 'fa', name: 'Farsi', dir: 'rtl' },
	{ code: 'he', name: 'Ivrit', dir: 'rtl' },
	{ code: 'ur', name: 'Urdu', dir: 'rtl' }
];

function loadLocale(): string {
	if (typeof localStorage === 'undefined') return 'en';
	return localStorage.getItem(LOCALE_KEY) ?? navigator?.language?.split('-')[0] ?? 'en';
}

let currentLocale = $state(loadLocale());
let strings = $state<Record<string, unknown>>({});
let loading = $state(false);

export const i18n = {
	get locale() { return currentLocale; },
	get locales() { return AVAILABLE_LOCALES; },
	get strings() { return strings; },
	get loading() { return loading; },

	t(key: string, fallback?: string): string {
		const parts = key.split('.');
		let val: unknown = strings;
		for (const p of parts) {
			if (val && typeof val === 'object') {
				val = (val as Record<string, unknown>)[p];
			} else {
				return fallback ?? key;
			}
		}
		return typeof val === 'string' ? val : fallback ?? key;
	},

	async setLocale(code: string) {
		currentLocale = code;
		localStorage.setItem(LOCALE_KEY, code);
		const dir = AVAILABLE_LOCALES.find(l => l.code === code)?.dir ?? 'ltr';
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('dir', dir);
			document.documentElement.setAttribute('lang', code);
		}
		await i18n.fetch();
	},

	async fetch() {
		loading = true;
		try {
			const data = await api.get<Record<string, unknown>>(
				`/api/v1/i18n/translations/${currentLocale}`
			);
			strings = data;
		} catch {
			if (currentLocale !== 'en') {
				try {
					const en = await api.get<Record<string, unknown>>('/api/v1/i18n/translations/en');
					strings = en;
				} catch {}
			}
		}
		loading = false;
	}
};
