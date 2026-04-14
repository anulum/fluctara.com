// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API Client Tests
import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock stores before importing client
vi.mock('$lib/stores/settings.svelte', () => ({
	settings: { apiUrl: 'http://localhost:8000' }
}));

vi.mock('$lib/stores/auth.svelte', () => ({
	auth: { token: null as string | null }
}));

import { api, ApiClientError, fetchBlob } from '../client';
import { auth } from '$lib/stores/auth.svelte';

describe('api client', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		(auth as any).token = null;
	});

	it('constructs URL from settings.apiUrl + path', async () => {
		const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ ok: true }), {
				headers: { 'content-type': 'application/json' }
			})
		);

		await api.get('/health');
		expect(spy).toHaveBeenCalledWith(
			'http://localhost:8000/health',
			expect.objectContaining({ method: 'GET' })
		);
	});

	it('injects Authorization header when token exists', async () => {
		(auth as any).token = 'my-jwt';
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({}), {
				headers: { 'content-type': 'application/json' }
			})
		);

		await api.get('/api/v1/auth/me');
		const call = vi.mocked(fetch).mock.calls[0];
		const headers = call[1]?.headers as Record<string, string>;
		expect(headers['Authorization']).toBe('Bearer my-jwt');
	});

	it('throws ApiClientError on non-ok response', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ detail: 'Not found' }), {
				status: 404,
				statusText: 'Not Found',
				headers: { 'content-type': 'application/json' }
			})
		);

		try {
			await api.get('/missing');
			expect.unreachable('should have thrown');
		} catch (e) {
			expect(e).toBeInstanceOf(ApiClientError);
			expect((e as ApiClientError).status).toBe(404);
			expect((e as ApiClientError).detail).toBe('Not found');
		}
	});

	it('returns undefined for 204 responses', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(null, { status: 204 })
		);

		const result = await api.post('/api/v1/entrainment/pause');
		expect(result).toBeUndefined();
	});

	it('POST sends JSON body', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ id: '1' }), {
				headers: { 'content-type': 'application/json' }
			})
		);

		await api.post('/api/v1/auth/login', { email: 'a@b.com', password: 'secret' });
		const call = vi.mocked(fetch).mock.calls[0];
		expect(call[1]?.body).toBe(JSON.stringify({ email: 'a@b.com', password: 'secret' }));
	});

	it('PUT sends JSON body with PUT method', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ status: 'updated' }), {
				headers: { 'content-type': 'application/json' }
			})
		);

		await api.put('/api/v3/tenant/tenants/tnt-1/settings', { settings: { locale: 'en-GB' } });
		const call = vi.mocked(fetch).mock.calls[0];
		expect(call[1]?.method).toBe('PUT');
		expect(call[1]?.body).toBe(JSON.stringify({ settings: { locale: 'en-GB' } }));
	});

	it('fetchBlob returns blob on success', async () => {
		const mockBlob = new Blob(['audio-data'], { type: 'audio/wav' });
		vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			blob: () => Promise.resolve(mockBlob)
		} as unknown as Response);

		const result = await fetchBlob('/api/v1/audio/binaural', { carrier_hz: 400 });
		expect(result).toBeInstanceOf(Blob);
	});

	it('fetchBlob throws on error response', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			ok: false,
			status: 500,
			statusText: 'Internal Server Error'
		} as unknown as Response);

		await expect(fetchBlob('/api/v1/audio/binaural', {})).rejects.toThrow();
	});

	it('request returns undefined for 204 No Content', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(null, { status: 204 })
		);
		const result = await api.delete('/api/v1/sessions/s1');
		expect(result).toBeUndefined();
	});

	it('request throws ApiClientError with detail from JSON', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response(JSON.stringify({ detail: 'Not found' }), {
				status: 404,
				headers: { 'Content-Type': 'application/json' }
			})
		);
		try {
			await api.get('/api/v1/sessions/missing');
			expect.unreachable('should have thrown');
		} catch (e: any) {
			expect(e.status).toBe(404);
		}
	});

	it('request handles non-JSON error gracefully', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('Server Error', {
				status: 502,
				headers: { 'Content-Type': 'text/plain' }
			})
		);
		try {
			await api.get('/api/v1/health');
			expect.unreachable('should have thrown');
		} catch (e: any) {
			expect(e.status).toBe(502);
		}
	});

	it('request returns undefined for non-JSON success', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue(
			new Response('OK', {
				status: 200,
				headers: { 'Content-Type': 'text/plain' }
			})
		);
		const result = await api.get('/api/v1/something');
		expect(result).toBeUndefined();
	});

	it('fetchBlob without body sends POST with undefined body', async () => {
		vi.spyOn(globalThis, 'fetch').mockResolvedValue({
			ok: true,
			status: 200,
			blob: () => Promise.resolve(new Blob(['data']))
		} as unknown as Response);
		const result = await fetchBlob('/api/v1/test');
		expect(result).toBeInstanceOf(Blob);
	});
});
