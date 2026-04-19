// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chakra Catalogue Tests

import { describe, expect, it } from 'vitest';
import { CHAKRAS, getChakra } from '../catalogue';

describe('CHAKRAS', () => {
	it('has all seven canonical chakras', () => {
		expect(CHAKRAS).toHaveLength(7);
		expect(CHAKRAS.map((c) => c.id)).toEqual([
			'muladhara',
			'svadhisthana',
			'manipura',
			'anahata',
			'vishuddha',
			'ajna',
			'sahasrara'
		]);
	});

	it('frequencies ascend from root to crown', () => {
		const freqs = CHAKRAS.map((c) => c.frequencyHz);
		for (let i = 1; i < freqs.length; i++) {
			expect(freqs[i]).toBeGreaterThan(freqs[i - 1]);
		}
	});

	it('every chakra has a valid hex colour', () => {
		for (const c of CHAKRAS) {
			expect(c.color).toMatch(/^#[0-9a-f]{6}$/i);
		}
	});

	it('every chakra maps to at least one SCPN layer in [1, 15]', () => {
		for (const c of CHAKRAS) {
			expect(c.scpnLayers.length).toBeGreaterThan(0);
			for (const l of c.scpnLayers) {
				expect(l).toBeGreaterThanOrEqual(1);
				expect(l).toBeLessThanOrEqual(15);
			}
		}
	});

	it('frequencies fall in the audible range used by solfeggio', () => {
		for (const c of CHAKRAS) {
			expect(c.frequencyHz).toBeGreaterThanOrEqual(396);
			expect(c.frequencyHz).toBeLessThanOrEqual(963);
		}
	});
});

describe('getChakra', () => {
	it('returns the entry for a known id', () => {
		expect(getChakra('anahata')?.english).toBe('Heart');
	});

	it('returns null for an unknown id', () => {
		expect(getChakra('no-such-chakra')).toBeNull();
	});
});
