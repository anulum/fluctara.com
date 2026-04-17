// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Store Facade
//
// Reactive Svelte 5 state + public API. Delegates:
//   - locale registry / detection → ./i18n/locales
//   - CLDR plural rules + interpolation → ./i18n/plural-rules
//   - Intl formatters → ./i18n/formatters
//   - DOM hydration → ./i18n/dom-hydration

import { AVAILABLE_LOCALES, LOCALE_KEY, isSupportedLocale, loadInitialLocale, metaFor } from './i18n/locales';
import { interpolate, pickPlural } from './i18n/plural-rules';
import {
	formatCurrency,
	formatDate,
	formatNumber,
	formatPercent,
	formatRelativeTime,
	formatTime
} from './i18n/formatters';
import { translatePage as translatePageDOM } from './i18n/dom-hydration';

let currentLocale = $state(loadInitialLocale());
let strings = $state<Record<string, unknown>>({});
let loading = $state(false);
let loaded = $state<Set<string>>(new Set());
const cache: Record<string, Record<string, unknown>> = {};

function walkKey(source: unknown, path: string[]): unknown {
	let cursor: unknown = source;
	for (const segment of path) {
		if (cursor && typeof cursor === 'object' && segment in (cursor as Record<string, unknown>)) {
			cursor = (cursor as Record<string, unknown>)[segment];
		} else {
			return undefined;
		}
	}
	return cursor;
}

async function loadCatalogue(code: string): Promise<void> {
	if (cache[code]) {
		if (code === currentLocale) strings = cache[code];
		return;
	}
	loading = true;
	try {
		const res = await fetch(`/i18n/locales/${code}.json`, { cache: 'no-cache' });
		if (res.ok) {
			const data = (await res.json()) as Record<string, unknown>;
			cache[code] = data;
			loaded = new Set([...loaded, code]);
			if (code === currentLocale) strings = data;
			return;
		}
		if (code !== 'en') await loadCatalogue('en');
	} catch {
		if (code !== 'en') await loadCatalogue('en');
	} finally {
		loading = false;
	}
}

export const i18n = {
	get locale() {
		return currentLocale;
	},
	get locales() {
		return AVAILABLE_LOCALES;
	},
	get strings() {
		return strings;
	},
	get loading() {
		return loading;
	},
	get loaded() {
		return loaded;
	},

	isRTL(code: string = currentLocale): boolean {
		return metaFor(code)?.dir === 'rtl';
	},

	t(key: string, opts: { count?: number; fallback?: string } & Record<string, unknown> = {}): string {
		const { count, fallback, ...interpolations } = opts;
		const path = key.split('.');
		let value: unknown = walkKey(strings, path);

		if (value === undefined && currentLocale !== 'en' && cache.en) {
			value = walkKey(cache.en, path);
		}

		if (count !== undefined && value && typeof value === 'object') {
			const plural = pickPlural(value as Record<string, unknown>, count, currentLocale);
			if (plural !== undefined) value = plural;
		}

		if (value === undefined || value === null) return fallback ?? key;
		if (typeof value !== 'string') return fallback ?? key;

		if (count !== undefined || Object.keys(interpolations).length > 0) {
			return interpolate(value, { ...interpolations, count });
		}
		return value;
	},

	async setLocale(code: string): Promise<void> {
		if (!isSupportedLocale(code)) code = 'en';
		currentLocale = code;
		if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_KEY, code);
		const meta = metaFor(code);
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('dir', meta?.dir ?? 'ltr');
			document.documentElement.setAttribute('lang', code);
		}
		await loadCatalogue(code);
		// Always prime English alongside the active locale so `t()` finds the key
		// when the current catalogue is incomplete. No-op when already cached.
		if (code !== 'en' && !cache.en) await loadCatalogue('en');
		i18n.translatePage();
		if (typeof window !== 'undefined') {
			window.dispatchEvent(
				new CustomEvent('fluctara:language-changed', {
					detail: { locale: code, rtl: meta?.dir === 'rtl' }
				})
			);
		}
	},

	async fetch(code: string = currentLocale): Promise<void> {
		return loadCatalogue(code);
	},

	async bootstrap(): Promise<void> {
		if (typeof document !== 'undefined') {
			const meta = metaFor(currentLocale);
			document.documentElement.setAttribute('dir', meta?.dir ?? 'ltr');
			document.documentElement.setAttribute('lang', currentLocale);
		}
		await loadCatalogue(currentLocale);
		if (currentLocale !== 'en') await loadCatalogue('en');
		i18n.translatePage();
	},

	// Intl formatter façades — bound to the current locale.
	formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
		return formatNumber(currentLocale, value, options);
	},
	formatCurrency(amount: number, currency: string = 'CHF'): string {
		return formatCurrency(currentLocale, amount, currency);
	},
	formatPercent(value: number): string {
		return formatPercent(currentLocale, value);
	},
	formatDate(date: Date | string | number, style: 'short' | 'long' = 'short'): string {
		return formatDate(currentLocale, date, style);
	},
	formatTime(date: Date | string | number): string {
		return formatTime(currentLocale, date);
	},
	formatDuration(seconds: number): string {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor((seconds % 3600) / 60);
		const secs = Math.floor(seconds % 60);
		if (hours > 0) return i18n.t('time.duration.hours', { hours, minutes, seconds: secs });
		if (minutes > 0) return i18n.t('time.duration.minutes', { minutes, seconds: secs });
		return i18n.t('time.duration.seconds', { seconds: secs });
	},
	formatRelativeTime(date: Date | string | number): string {
		return formatRelativeTime(currentLocale, date);
	},

	translatePage(root: ParentNode | Document = document): void {
		translatePageDOM((key, opts) => i18n.t(key, opts ?? {}), root);
	}
};
