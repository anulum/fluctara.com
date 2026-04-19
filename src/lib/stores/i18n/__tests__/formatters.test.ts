// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — i18n Intl Formatters Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	formatCurrency,
	formatDate,
	formatNumber,
	formatPercent,
	formatRelativeTime,
	formatTime
} from '../formatters';

describe('formatters — formatNumber', () => {
	it('renders en-US thousand separators and locale digit groups', () => {
		expect(formatNumber('en-US', 1234567.89)).toBe('1,234,567.89');
	});

	it('renders de-CH Swiss-style with apostrophe group separator', () => {
		// de-CH uses "’" (right single quotation mark) as thousands separator
		const out = formatNumber('de-CH', 1234567);
		expect(out).toMatch(/1[\u2019\u0027'·\s]234[\u2019\u0027'·\s]567/);
	});

	it('honours maximumFractionDigits option', () => {
		expect(formatNumber('en-US', 3.14159, { maximumFractionDigits: 2 })).toBe('3.14');
	});

	it('falls back to String(value) when locale tag is malformed', () => {
		// Intl.NumberFormat throws RangeError on an invalid locale
		expect(formatNumber('!!!broken!!!', 42)).toBe('42');
	});

	it('handles negative, zero, and NaN without crashing', () => {
		expect(formatNumber('en-US', -5)).toBe('-5');
		expect(formatNumber('en-US', 0)).toBe('0');
		expect(formatNumber('en-US', Number.NaN)).toMatch(/NaN/i);
	});
});

describe('formatters — formatCurrency', () => {
	it('renders CHF in a Swiss-German locale', () => {
		const out = formatCurrency('de-CH', 1234.5, 'CHF');
		expect(out).toContain('CHF');
		expect(out).toMatch(/1[\u2019\u0027'·\s]234/);
	});

	it('renders a US dollar amount in en-US', () => {
		expect(formatCurrency('en-US', 99.9, 'USD')).toBe('$99.90');
	});

	it('defaults currency to CHF when omitted', () => {
		const out = formatCurrency('de-CH', 42);
		expect(out).toContain('CHF');
	});

	it('falls back to `${currency} ${amount}` on malformed locale', () => {
		expect(formatCurrency('!!!', 10, 'EUR')).toBe('EUR 10');
	});
});

describe('formatters — formatPercent', () => {
	it('divides by 100 and renders as percent', () => {
		// 25 → 0.25 → 25%
		const out = formatPercent('en-US', 25);
		expect(out).toMatch(/25\s*%|25\.0?\s*%/);
	});

	it('rounds to maximumFractionDigits: 1', () => {
		const out = formatPercent('en-US', 12.34);
		expect(out).toMatch(/12\.3\s*%/);
	});

	it('falls back to `${value}%` on malformed locale', () => {
		expect(formatPercent('!!!', 50)).toBe('50%');
	});
});

describe('formatters — formatDate', () => {
	const iso = '2026-01-15T10:30:00Z';

	it('renders short style with 2-digit month/day in en-US', () => {
		const out = formatDate('en-US', iso, 'short');
		expect(out).toMatch(/01\/15\/2026|01\/1[45]\/2026/);
	});

	it('renders long style with spelled-out month in en-US', () => {
		const out = formatDate('en-US', iso, 'long');
		expect(out).toMatch(/January 1[45], 2026/);
	});

	it('accepts a Date instance and a numeric timestamp', () => {
		const d = new Date(iso);
		expect(formatDate('en-US', d)).toMatch(/01\/1[45]\/2026/);
		expect(formatDate('en-US', d.getTime())).toMatch(/01\/1[45]\/2026/);
	});

	it('falls back to toLocaleDateString on malformed locale', () => {
		const out = formatDate('!!!', iso);
		// toLocaleDateString default format is environment-dependent; just check non-empty
		expect(out.length).toBeGreaterThan(0);
	});

	it('defaults to short style when style argument omitted', () => {
		const out = formatDate('en-US', iso);
		expect(out).toMatch(/01\/1[45]\/2026/);
	});
});

describe('formatters — formatTime', () => {
	const iso = '2026-01-15T10:30:00Z';

	it('renders 2-digit hour and minute', () => {
		const out = formatTime('en-GB', iso);
		// en-GB is 24-hour
		expect(out).toMatch(/\d{2}:\d{2}/);
	});

	it('accepts string, Date, and timestamp', () => {
		const d = new Date(iso);
		expect(formatTime('en-GB', d)).toMatch(/\d{2}:\d{2}/);
		expect(formatTime('en-GB', d.getTime())).toMatch(/\d{2}:\d{2}/);
		expect(formatTime('en-GB', iso)).toMatch(/\d{2}:\d{2}/);
	});

	it('falls back to toLocaleTimeString on malformed locale', () => {
		const out = formatTime('!!!', iso);
		expect(out.length).toBeGreaterThan(0);
	});
});

describe('formatters — formatRelativeTime', () => {
	const NOW = new Date('2026-01-15T12:00:00Z').getTime();

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(NOW);
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it('renders "just now" (or locale equivalent) for < 60s', () => {
		const d = new Date(NOW - 10_000);
		const out = formatRelativeTime('en-US', d);
		expect(out.toLowerCase()).toMatch(/now|second/);
	});

	it('renders minutes for 1–59 minute offsets', () => {
		const d = new Date(NOW - 5 * 60_000);
		const out = formatRelativeTime('en-US', d);
		expect(out.toLowerCase()).toMatch(/minute/);
		expect(out).toContain('5');
	});

	it('renders hours for 1–23 hour offsets', () => {
		const d = new Date(NOW - 3 * 3_600_000);
		const out = formatRelativeTime('en-US', d);
		expect(out.toLowerCase()).toMatch(/hour/);
		expect(out).toContain('3');
	});

	it('renders days for >= 24 hour offsets', () => {
		const d = new Date(NOW - 2 * 24 * 3_600_000);
		const out = formatRelativeTime('en-US', d);
		expect(out.toLowerCase()).toMatch(/day|yesterday/);
	});

	it('accepts numeric timestamp and ISO string alike', () => {
		const tsOut = formatRelativeTime('en-US', NOW - 5 * 60_000);
		const isoOut = formatRelativeTime('en-US', new Date(NOW - 5 * 60_000).toISOString());
		expect(tsOut).toBe(isoOut);
	});

	it('falls back to plain English on malformed locale', () => {
		const d = new Date(NOW - 5 * 60_000);
		const out = formatRelativeTime('!!!', d);
		expect(out).toMatch(/5 minutes ago|just now|5/);
	});

	it('falls back to "just now" when Intl.RelativeTimeFormat throws and offset is sub-minute', () => {
		const d = new Date(NOW - 10_000);
		const out = formatRelativeTime('!!!', d);
		expect(out.toLowerCase()).toMatch(/now|second|!!!/);
	});

	it('produces "3 hours ago" when Intl.RelativeTimeFormat is unavailable', () => {
		const original = Intl.RelativeTimeFormat;
		(Intl as unknown as { RelativeTimeFormat: undefined }).RelativeTimeFormat = undefined;
		try {
			const d = new Date(NOW - 3 * 3_600_000);
			expect(formatRelativeTime('en-US', d)).toBe('3 hours ago');
		} finally {
			(Intl as unknown as { RelativeTimeFormat: typeof original }).RelativeTimeFormat = original;
		}
	});

	it('produces "2 days ago" when Intl.RelativeTimeFormat is unavailable', () => {
		const original = Intl.RelativeTimeFormat;
		(Intl as unknown as { RelativeTimeFormat: undefined }).RelativeTimeFormat = undefined;
		try {
			const d = new Date(NOW - 2 * 24 * 3_600_000);
			expect(formatRelativeTime('en-US', d)).toBe('2 days ago');
		} finally {
			(Intl as unknown as { RelativeTimeFormat: typeof original }).RelativeTimeFormat = original;
		}
	});
});
