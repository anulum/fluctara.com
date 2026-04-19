// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Profile Completeness Tests

import { describe, expect, it } from 'vitest';
import {
	computeCompleteness,
	recommendedActions,
	summariseConsent
} from '../score';

describe('computeCompleteness', () => {
	it('100% when every required field is filled', () => {
		const out = computeCompleteness(
			{ display_name: 'M', email: 'x@y', chronotype: 'lion', primary_goal: 'sleep', time_zone: 'Europe/Zurich' }
		);
		expect(out.completenessPct).toBe(100);
		expect(out.missingRequired).toEqual([]);
	});

	it('0% when profile is empty / null / undefined', () => {
		expect(computeCompleteness(null).completenessPct).toBe(0);
		expect(computeCompleteness(undefined).completenessPct).toBe(0);
		expect(computeCompleteness({}).completenessPct).toBe(0);
	});

	it('fractional score reflects filled/required ratio', () => {
		const out = computeCompleteness(
			{ display_name: 'M', email: 'x@y' },
			['display_name', 'email', 'chronotype', 'primary_goal']
		);
		expect(out.completenessPct).toBe(50);
		expect(out.missingRequired).toEqual(['chronotype', 'primary_goal']);
	});

	it('empty string, null, 0 are treated as empty', () => {
		const out = computeCompleteness({ display_name: '', email: null, chronotype: '   ' }, [
			'display_name',
			'email',
			'chronotype'
		]);
		expect(out.completenessPct).toBe(0);
	});

	it('finite numbers and booleans count as filled', () => {
		const out = computeCompleteness({ count: 5, enabled: true }, ['count', 'enabled']);
		expect(out.completenessPct).toBe(100);
	});

	it('empty array / object are treated as empty', () => {
		const out = computeCompleteness({ tags: [], prefs: {} }, ['tags', 'prefs']);
		expect(out.completenessPct).toBe(0);
	});

	it('non-finite numbers count as empty', () => {
		expect(computeCompleteness({ x: Number.NaN }, ['x']).completenessPct).toBe(0);
	});

	it('optional fields are reported but do not drag the percentage', () => {
		const out = computeCompleteness(
			{ display_name: 'M', email: 'x@y', chronotype: 'lion', primary_goal: 'sleep', time_zone: 'UTC', extra: '' },
			['display_name', 'email', 'chronotype', 'primary_goal', 'time_zone']
		);
		expect(out.completenessPct).toBe(100);
		expect(out.fields.some((f) => f.key === 'extra' && !f.required)).toBe(true);
	});

	it('empty required list returns 100%', () => {
		const out = computeCompleteness({}, []);
		expect(out.completenessPct).toBe(100);
	});

	it('marks nested partial objects as "partial"', () => {
		const out = computeCompleteness({ address: { city: 'Zürich', street: '' } }, ['address']);
		const field = out.fields.find((f) => f.key === 'address');
		expect(field?.status).toBe('partial');
	});

	it('unknown types (function, symbol) fall through to empty', () => {
		const fn = () => 42;
		const sym = Symbol('x');
		const out = computeCompleteness({ fn, sym } as unknown as Record<string, unknown>, ['fn', 'sym']);
		expect(out.completenessPct).toBe(0);
	});

	it('marks a partially-populated array as "partial"', () => {
		const out = computeCompleteness({ tags: ['alpha', ''] }, ['tags']);
		const field = out.fields.find((f) => f.key === 'tags');
		expect(field?.status).toBe('partial');
	});
});

describe('summariseConsent', () => {
	it('counts granted / denied / pending', () => {
		const out = summariseConsent({
			health_data: 'granted',
			personalization: 'denied',
			analytics: 'pending'
		});
		expect(out.granted).toBe(1);
		expect(out.denied).toBe(1);
		expect(out.pending).toBe(1);
	});

	it('accepts boolean input', () => {
		const out = summariseConsent({ health_data: true, personalization: false });
		expect(out.granted).toBe(1);
		expect(out.denied).toBe(1);
	});

	it('accepts yes/no/accepted/declined/true/false/revoked string forms', () => {
		const out = summariseConsent({
			a: 'yes',
			b: 'no',
			c: 'ACCEPTED',
			d: 'declined',
			e: 'true',
			f: 'false',
			g: 'revoked'
		});
		expect(out.granted).toBe(3);
		expect(out.denied).toBe(4);
	});

	it('pending for unrecognised string values', () => {
		const out = summariseConsent({ a: 'maybe', b: 42 });
		expect(out.pending).toBe(2);
	});

	it('accepts the array envelope { consents: [...] }', () => {
		const out = summariseConsent({
			consents: [
				{ category: 'a', state: 'granted', timestamp: '2026-04-18T00:00:00Z' },
				{ category: 'b', status: 'denied' },
				{ key: 'c', granted: true }
			]
		});
		expect(out.totalCategories).toBe(3);
		expect(out.granted).toBe(2);
	});

	it('skips list entries without a category', () => {
		const out = summariseConsent({ consents: [{ state: 'granted' }, 'nonsense', null, 42] });
		expect(out.totalCategories).toBe(0);
	});

	it('ignores internal "_" keys in the flat-map form', () => {
		const out = summariseConsent({ _internal: 'granted', health_data: 'granted' });
		expect(out.totalCategories).toBe(1);
	});

	it('missingCritical = critical categories not in granted set', () => {
		const out = summariseConsent({ health_data: 'granted', analytics: 'denied' });
		// default critical = [health_data, personalization, analytics]
		// granted = {health_data}
		// missing = [personalization, analytics]
		expect(out.missingCritical).toEqual(['personalization', 'analytics']);
	});

	it('empty / null / undefined input returns a zero summary', () => {
		expect(summariseConsent(null).granted).toBe(0);
		expect(summariseConsent(undefined).totalCategories).toBe(0);
		expect(summariseConsent({}).entries).toEqual([]);
	});
});

describe('recommendedActions', () => {
	it('lists one action per missing required field + missing critical consent', () => {
		const card = computeCompleteness({ display_name: 'M' });
		const consent = summariseConsent({ health_data: 'granted' });
		const actions = recommendedActions(card, consent);
		expect(actions.length).toBeGreaterThan(0);
		expect(actions.some((a) => a.includes('email'))).toBe(true);
		expect(actions.some((a) => a.includes('personalization'))).toBe(true);
	});

	it('empty action list when everything is complete and every critical consent granted', () => {
		const card = computeCompleteness({
			display_name: 'M',
			email: 'x@y',
			chronotype: 'lion',
			primary_goal: 'sleep',
			time_zone: 'UTC'
		});
		const consent = summariseConsent({
			health_data: 'granted',
			personalization: 'granted',
			analytics: 'granted'
		});
		expect(recommendedActions(card, consent)).toEqual([]);
	});
});
