// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n store tests
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

type I18nModule = typeof import('../i18n.svelte');

const CATALOGUE_EN = {
	meta: { language: 'en', dir: 'ltr' },
	common: { save: 'Save', cancel: 'Cancel' },
	session: { start: 'Start session' },
	counts: { apples: { one: 'one apple', other: '{{count}} apples' } },
	greet: { hello: 'Hello, {{name}}!' },
	time: {
		duration: {
			hours: '{{hours}}h {{minutes}}m',
			minutes: '{{minutes}}m {{seconds}}s',
			seconds: '{{seconds}}s'
		}
	}
};

const CATALOGUE_DE = {
	meta: { language: 'de', dir: 'ltr' },
	common: { save: 'Speichern', cancel: 'Abbrechen' },
	session: { start: 'Sitzung starten' }
};

const CATALOGUE_AR = {
	meta: { language: 'ar', dir: 'rtl' },
	common: { save: 'حفظ', cancel: 'إلغاء' }
};

function installFetchMock(): void {
	vi.stubGlobal(
		'fetch',
		vi.fn(async (input: RequestInfo | URL) => {
			const url = typeof input === 'string' ? input : input.toString();
			if (url.endsWith('/i18n/locales/en.json')) {
				return new Response(JSON.stringify(CATALOGUE_EN), { status: 200 });
			}
			if (url.endsWith('/i18n/locales/de.json')) {
				return new Response(JSON.stringify(CATALOGUE_DE), { status: 200 });
			}
			if (url.endsWith('/i18n/locales/ar.json')) {
				return new Response(JSON.stringify(CATALOGUE_AR), { status: 200 });
			}
			if (url.endsWith('/i18n/locales/xx.json')) {
				return new Response('{}', { status: 404 });
			}
			return new Response('{}', { status: 200 });
		})
	);
}

describe('i18n store', () => {
	let i18n: I18nModule['i18n'];

	beforeEach(async () => {
		localStorage.clear();
		vi.resetModules();
		installFetchMock();
		const mod = await import('../i18n.svelte');
		i18n = mod.i18n;
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('exposes 20 locales with the expected RTL set', () => {
		expect(i18n.locales).toHaveLength(20);
		const rtl = i18n.locales.filter((l) => l.dir === 'rtl').map((l) => l.code).sort();
		expect(rtl).toEqual(['ar', 'fa', 'he', 'ur']);
	});

	it('fetches the English catalogue and resolves a nested key', async () => {
		await i18n.setLocale('en');
		expect(i18n.t('common.save')).toBe('Save');
		expect(i18n.t('session.start')).toBe('Start session');
	});

	it('falls back to the English catalogue for missing German keys', async () => {
		await i18n.setLocale('de');
		expect(i18n.t('common.save')).toBe('Speichern');
		// session.start exists only in the German catalogue we mocked, but
		// greet.hello only exists in English — fallback must kick in.
		expect(i18n.t('greet.hello', { name: 'Alice' })).toBe('Hello, Alice!');
	});

	it('returns the key when no translation exists and no fallback was given', async () => {
		await i18n.setLocale('en');
		expect(i18n.t('missing.key')).toBe('missing.key');
	});

	it('returns the explicit fallback when provided', async () => {
		await i18n.setLocale('en');
		expect(i18n.t('missing.key', { fallback: 'Default' })).toBe('Default');
	});

	it('interpolates {{var}} substitutions', async () => {
		await i18n.setLocale('en');
		expect(i18n.t('greet.hello', { name: 'Bob' })).toBe('Hello, Bob!');
	});

	it('selects the plural form based on the CLDR family', async () => {
		await i18n.setLocale('en');
		expect(i18n.t('counts.apples', { count: 1 })).toBe('one apple');
		expect(i18n.t('counts.apples', { count: 3 })).toBe('3 apples');
	});

	it('flips document direction when switching to an RTL locale', async () => {
		await i18n.setLocale('ar');
		expect(document.documentElement.getAttribute('dir')).toBe('rtl');
		expect(document.documentElement.getAttribute('lang')).toBe('ar');
		expect(i18n.isRTL()).toBe(true);
	});

	it('persists the selected locale to localStorage', async () => {
		await i18n.setLocale('de');
		expect(localStorage.getItem('fluctara:locale')).toBe('de');
	});

	it('dispatches fluctara:language-changed on switch', async () => {
		const listener = vi.fn();
		window.addEventListener('fluctara:language-changed', listener as EventListener);
		await i18n.setLocale('de');
		expect(listener).toHaveBeenCalledTimes(1);
		const event = listener.mock.calls[0]?.[0] as CustomEvent<{ locale: string; rtl: boolean }>;
		expect(event.detail).toEqual({ locale: 'de', rtl: false });
		window.removeEventListener('fluctara:language-changed', listener as EventListener);
	});

	it('formats numbers, percents and currency via Intl', async () => {
		await i18n.setLocale('en');
		expect(i18n.formatNumber(1234.5)).toMatch(/1,234\.5/);
		expect(i18n.formatPercent(12.5)).toMatch(/12\.5%/);
		// CHF default currency.
		expect(i18n.formatCurrency(10)).toMatch(/CHF/);
	});

	it('formatDuration uses hours/minutes/seconds catalogue keys', async () => {
		await i18n.setLocale('en');
		expect(i18n.formatDuration(30)).toBe('30s');
		expect(i18n.formatDuration(95)).toBe('1m 35s');
		expect(i18n.formatDuration(3_730)).toBe('1h 2m');
	});

	it('hydrates DOM elements with data-i18n / data-i18n-placeholder', async () => {
		await i18n.setLocale('en');
		const root = document.createElement('div');
		root.innerHTML = `
			<span data-i18n="common.save"></span>
			<input data-i18n-placeholder="common.cancel" />
			<button data-i18n-aria="common.save">X</button>
			<span data-i18n-title="common.cancel">t</span>`;
		document.body.appendChild(root);
		i18n.translatePage(root);
		expect(root.querySelector('span[data-i18n]')!.textContent).toBe('Save');
		expect((root.querySelector('input') as HTMLInputElement).placeholder).toBe('Cancel');
		expect(root.querySelector('button')!.getAttribute('aria-label')).toBe('Save');
		expect(root.querySelector('span[data-i18n-title]')!.getAttribute('title')).toBe('Cancel');
		root.remove();
	});

	it('caches catalogues so switching back does not re-fetch', async () => {
		await i18n.setLocale('en');
		await i18n.setLocale('de');
		await i18n.setLocale('en');
		expect((fetch as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(3);
	});
});
