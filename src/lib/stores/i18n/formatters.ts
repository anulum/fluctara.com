// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Intl Formatters
//
// Stateless formatters that take a locale string argument. Every helper
// falls back to a plain stringification if Intl is unavailable or throws
// (e.g. jsdom edge cases), so no UI layer ever crashes on formatting.

export function formatNumber(
	locale: string,
	value: number,
	options: Intl.NumberFormatOptions = {}
): string {
	try {
		return new Intl.NumberFormat(locale, options).format(value);
	} catch {
		return String(value);
	}
}

export function formatCurrency(locale: string, amount: number, currency: string = 'CHF'): string {
	try {
		return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
	} catch {
		return `${currency} ${amount}`;
	}
}

export function formatPercent(locale: string, value: number): string {
	try {
		return new Intl.NumberFormat(locale, {
			style: 'percent',
			minimumFractionDigits: 0,
			maximumFractionDigits: 1
		}).format(value / 100);
	} catch {
		return `${value}%`;
	}
}

export function formatDate(
	locale: string,
	date: Date | string | number,
	style: 'short' | 'long' = 'short'
): string {
	const d = date instanceof Date ? date : new Date(date);
	try {
		const options: Intl.DateTimeFormatOptions =
			style === 'short'
				? { year: 'numeric', month: '2-digit', day: '2-digit' }
				: { year: 'numeric', month: 'long', day: 'numeric' };
		return new Intl.DateTimeFormat(locale, options).format(d);
	} catch {
		return d.toLocaleDateString();
	}
}

export function formatTime(locale: string, date: Date | string | number): string {
	const d = date instanceof Date ? date : new Date(date);
	try {
		return new Intl.DateTimeFormat(locale, {
			hour: '2-digit',
			minute: '2-digit'
		}).format(d);
	} catch {
		return d.toLocaleTimeString();
	}
}

export function formatRelativeTime(locale: string, date: Date | string | number): string {
	const d = date instanceof Date ? date : new Date(date);
	const diff = Date.now() - d.getTime();
	const seconds = Math.floor(diff / 1000);
	const minutes = Math.floor(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);
	try {
		const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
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
}
