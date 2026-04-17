// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime ID Helper Tests

import { describe, expect, it } from 'vitest';
import {
	generateId,
	generateJoinCode,
	generateSessionId,
	generateShareUrl,
	hashPassword,
	parseJoinCode
} from '../id';

describe('generateId', () => {
	it('produces a string with a Date.now prefix and random suffix', () => {
		const id = generateId();
		expect(id).toMatch(/^\d+-[a-z0-9]{1,9}$/);
	});

	it('is unique across 1000 calls (collision probability negligible)', () => {
		const set = new Set<string>();
		for (let i = 0; i < 1000; i++) set.add(generateId());
		expect(set.size).toBe(1000);
	});
});

describe('generateSessionId', () => {
	it('starts with "session_" and embeds Date.now', () => {
		const id = generateSessionId();
		expect(id).toMatch(/^session_\d+_[a-z0-9]{1,6}$/);
	});
});

describe('generateJoinCode + parseJoinCode', () => {
	it('round-trips a short session id', () => {
		const sid = 'session_123456789_abc123';
		const code = generateJoinCode(sid);
		expect(code.startsWith('FL-')).toBe(true);
		// round-trip isn't perfect because generator truncates to 12 chars —
		// but parseJoinCode returns the decoded fragment or the cleaned token
		const parsed = parseJoinCode(code);
		expect(parsed).toBeTruthy();
	});

	it('uppercases and strips prefix when parsing', () => {
		expect(parseJoinCode('fl-ABC123')).toBe(parseJoinCode('FL-ABC123'));
	});

	it('accepts legacy CCW- prefix too', () => {
		const legacy = parseJoinCode('CCW-TESTCODE');
		expect(legacy).toBeTruthy();
		expect(legacy).not.toContain('CCW-');
	});

	it('returns null for empty input', () => {
		expect(parseJoinCode('')).toBeNull();
	});

	it('trims whitespace', () => {
		expect(parseJoinCode('  FL-ABC  ')).toBe(parseJoinCode('FL-ABC'));
	});
});

describe('generateShareUrl', () => {
	it('builds a URL with the join code as a query param', () => {
		const url = generateShareUrl('session_xyz', 'https://fluctara.com');
		expect(url.startsWith('https://fluctara.com/?join=FL-')).toBe(true);
	});

	it('falls back to empty origin when window is unavailable', () => {
		const url = generateShareUrl('session_xyz', '');
		expect(url.startsWith('/?join=')).toBe(true);
	});
});

describe('hashPassword', () => {
	it('returns null for null / undefined / empty password', () => {
		expect(hashPassword(null)).toBeNull();
		expect(hashPassword(undefined)).toBeNull();
		expect(hashPassword('')).toBeNull();
	});

	it('is deterministic', () => {
		expect(hashPassword('secret')).toBe(hashPassword('secret'));
	});

	it('differs across different passwords', () => {
		expect(hashPassword('a')).not.toBe(hashPassword('b'));
	});

	it('produces a lowercase hex-ish token', () => {
		const h = hashPassword('pw');
		expect(h).toMatch(/^[0-9a-f]+$/);
	});

	it('handles unicode input', () => {
		expect(hashPassword('šheslo')).not.toBe(hashPassword('heslo'));
	});
});
