// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Store (parity with CCW Standalone i18n.js runtime)

/**
 * i18n runtime with:
 *   - 20 locales (en, es, fr, de, it, pt, nl, pl, cs, sk, ru, uk, ja, ko, zh,
 *     zh-TW, ar, he, fa, ur)
 *   - CLDR plural families (default / slavic / arabic / east-asian)
 *   - {{var}} interpolation
 *   - Intl.NumberFormat / currency / percent / DateTimeFormat /
 *     RelativeTimeFormat helpers
 *   - DOM hydration via data-i18n / data-i18n-placeholder / data-i18n-title /
 *     data-i18n-aria attributes
 *   - Static-first fetch: reads from /i18n/locales/{lang}.json served by
 *     FLUCTARA.COM's own static asset pipeline (no backend round-trip)
 *   - Persisted to localStorage under `fluctara:locale`
 *   - fluctara:language-changed window event on switch
 */

const LOCALE_KEY = 'fluctara:locale';

type LocaleMeta = {
	code: string;
	name: string;
	nativeName: string;
	dir: 'ltr' | 'rtl';
};

const AVAILABLE_LOCALES: LocaleMeta[] = [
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

type PluralForm = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

const PLURAL_FAMILIES: Record<string, (n: number) => PluralForm> = {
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

const LANGUAGE_FAMILY: Record<string, keyof typeof PLURAL_FAMILIES> = {
	en: 'default', es: 'default', fr: 'default', de: 'default',
	it: 'default', pt: 'default', nl: 'default',
	ru: 'slavic', pl: 'slavic', uk: 'slavic', cs: 'slavic', sk: 'slavic',
	ar: 'arabic', he: 'arabic', fa: 'arabic', ur: 'arabic',
	ja: 'eastAsian', zh: 'eastAsian', 'zh-TW': 'eastAsian', ko: 'eastAsian'
};

function loadInitialLocale(): string {
	if (typeof localStorage === 'undefined') return 'en';
	const stored = localStorage.getItem(LOCALE_KEY);
	if (stored && AVAILABLE_LOCALES.some((l) => l.code === stored)) return stored;
	if (typeof navigator !== 'undefined') {
		const langs = navigator.languages ?? [navigator.language ?? 'en'];
		for (const lang of langs) {
			if (AVAILABLE_LOCALES.some((l) => l.code === lang)) return lang;
			const base = lang.split('-')[0]?.toLowerCase() ?? '';
			if (AVAILABLE_LOCALES.some((l) => l.code === base)) return base;
		}
	}
	return 'en';
}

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

function interpolate(text: string, values: Record<string, unknown>): string {
	return text.replace(/\{\{(\w+)\}\}/g, (match, key) =>
		values[key] !== undefined ? String(values[key]) : match
	);
}

function pickPlural(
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
		return AVAILABLE_LOCALES.find((l) => l.code === code)?.dir === 'rtl';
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

		const hasInterp = Object.keys(interpolations).length > 0 || count !== undefined;
		if (hasInterp) return interpolate(value, { ...interpolations, count });
		return value;
	},

	async setLocale(code: string): Promise<void> {
		if (!AVAILABLE_LOCALES.some((l) => l.code === code)) code = 'en';
		currentLocale = code;
		if (typeof localStorage !== 'undefined') localStorage.setItem(LOCALE_KEY, code);
		const meta = AVAILABLE_LOCALES.find((l) => l.code === code);
		if (typeof document !== 'undefined') {
			document.documentElement.setAttribute('dir', meta?.dir ?? 'ltr');
			document.documentElement.setAttribute('lang', code);
		}
		await i18n.fetch();
		// Always prime English alongside the active locale so the fallback lookup
		// in `t()` finds the key when the current catalogue is incomplete. No-op
		// when already cached.
		if (code !== 'en' && !cache.en) await i18n.fetch('en');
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
			} else if (code !== 'en') {
				// Fall back to English if the requested locale cannot be loaded.
				await i18n.fetch('en');
			}
		} catch {
			if (code !== 'en') await i18n.fetch('en');
		} finally {
			loading = false;
		}
	},

	async bootstrap(): Promise<void> {
		// Apply direction immediately so first paint doesn't flash the wrong
		// direction for RTL users.
		if (typeof document !== 'undefined') {
			const meta = AVAILABLE_LOCALES.find((l) => l.code === currentLocale);
			document.documentElement.setAttribute('dir', meta?.dir ?? 'ltr');
			document.documentElement.setAttribute('lang', currentLocale);
		}
		await i18n.fetch();
		if (currentLocale !== 'en') await i18n.fetch('en'); // prime fallback
		i18n.translatePage();
	},

	// ---- Intl-based formatters ----

	formatNumber(value: number, options: Intl.NumberFormatOptions = {}): string {
		try {
			return new Intl.NumberFormat(currentLocale, options).format(value);
		} catch {
			return String(value);
		}
	},

	formatCurrency(amount: number, currency: string = 'CHF'): string {
		try {
			return new Intl.NumberFormat(currentLocale, { style: 'currency', currency }).format(amount);
		} catch {
			return `${currency} ${amount}`;
		}
	},

	formatPercent(value: number): string {
		try {
			return new Intl.NumberFormat(currentLocale, {
				style: 'percent',
				minimumFractionDigits: 0,
				maximumFractionDigits: 1
			}).format(value / 100);
		} catch {
			return `${value}%`;
		}
	},

	formatDate(date: Date | string | number, style: 'short' | 'long' = 'short'): string {
		const d = date instanceof Date ? date : new Date(date);
		try {
			const options: Intl.DateTimeFormatOptions =
				style === 'short'
					? { year: 'numeric', month: '2-digit', day: '2-digit' }
					: { year: 'numeric', month: 'long', day: 'numeric' };
			return new Intl.DateTimeFormat(currentLocale, options).format(d);
		} catch {
			return d.toLocaleDateString();
		}
	},

	formatTime(date: Date | string | number): string {
		const d = date instanceof Date ? date : new Date(date);
		try {
			return new Intl.DateTimeFormat(currentLocale, {
				hour: '2-digit',
				minute: '2-digit'
			}).format(d);
		} catch {
			return d.toLocaleTimeString();
		}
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
		const d = date instanceof Date ? date : new Date(date);
		const diff = Date.now() - d.getTime();
		const seconds = Math.floor(diff / 1000);
		const minutes = Math.floor(seconds / 60);
		const hours = Math.floor(minutes / 60);
		const days = Math.floor(hours / 24);
		try {
			const rtf = new Intl.RelativeTimeFormat(currentLocale, { numeric: 'auto' });
			if (days > 0) return rtf.format(-days, 'day');
			if (hours > 0) return rtf.format(-hours, 'hour');
			if (minutes > 0) return rtf.format(-minutes, 'minute');
			return rtf.format(-seconds, 'second');
		} catch {
			if (days > 0) return `${days} days ago`;
			if (hours > 0) return `${hours} hours ago`;
			if (minutes > 0) return `${minutes} minutes ago`;
			return 'just now';
		}
	},

	// ---- DOM hydration (opt-in, for any Svelte page / stray HTML fragment) ----

	translatePage(root: ParentNode | Document = document): void {
		if (typeof document === 'undefined') return;
		root.querySelectorAll('[data-i18n]').forEach((el) => {
			const key = el.getAttribute('data-i18n');
			if (!key) return;
			const rawOpts = el.getAttribute('data-i18n-options');
			let opts: Record<string, unknown> = {};
			if (rawOpts) {
				try {
					opts = JSON.parse(rawOpts);
				} catch {
					/* ignore malformed JSON — leave element as-is */
				}
			}
			el.textContent = i18n.t(key, opts);
		});
		root.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
			const key = el.getAttribute('data-i18n-placeholder');
			if (key) (el as HTMLInputElement).placeholder = i18n.t(key);
		});
		root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach((el) => {
			const key = el.getAttribute('data-i18n-title');
			if (key) el.title = i18n.t(key);
		});
		root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach((el) => {
			const key = el.getAttribute('data-i18n-aria');
			if (key) el.setAttribute('aria-label', i18n.t(key));
		});
	}
};
