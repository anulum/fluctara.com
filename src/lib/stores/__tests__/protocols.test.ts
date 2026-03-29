// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocols Store Tests
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockProtocols = [
	{ id: 'p1', name: 'Focus', category: 'focus', description: 'Deep focus', duration_s: 1800, phases: [] },
	{ id: 'p2', name: 'Sleep', category: 'sleep', description: 'Deep sleep', duration_s: 3600, phases: [] }
];

vi.mock('$lib/api/endpoints', () => ({
	entrainmentApi: {
		protocols: vi.fn()
	}
}));

describe('protocols store', () => {
	let protocols: typeof import('../protocols.svelte')['protocols'];
	let entrainmentApi: any;

	beforeEach(async () => {
		const endpoints = await import('$lib/api/endpoints');
		entrainmentApi = endpoints.entrainmentApi;
		entrainmentApi.protocols.mockClear();
		const mod = await import('../protocols.svelte');
		protocols = mod.protocols;
		protocols.invalidate();
	});

	it('fetch populates items', async () => {
		entrainmentApi.protocols.mockResolvedValue(mockProtocols);
		await protocols.fetch();

		expect(protocols.items).toEqual(mockProtocols);
		expect(protocols.loading).toBe(false);
	});

	it('caches after first fetch (loaded flag)', async () => {
		entrainmentApi.protocols.mockResolvedValue(mockProtocols);
		await protocols.fetch();
		await protocols.fetch(); // second call

		expect(entrainmentApi.protocols).toHaveBeenCalledTimes(1);
	});

	it('error results in empty array', async () => {
		entrainmentApi.protocols.mockRejectedValue(new Error('Network error'));
		await protocols.fetch();

		expect(protocols.items).toEqual([]);
		expect(protocols.loading).toBe(false);
	});

	it('invalidate allows re-fetch', async () => {
		entrainmentApi.protocols.mockResolvedValue(mockProtocols);
		await protocols.fetch();

		protocols.invalidate();
		expect(protocols.items).toEqual([]);

		entrainmentApi.protocols.mockResolvedValue([mockProtocols[0]]);
		await protocols.fetch();
		expect(protocols.items).toHaveLength(1);
		expect(entrainmentApi.protocols).toHaveBeenCalledTimes(2);
	});
});
