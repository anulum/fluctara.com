import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../client', () => ({
	api: {
		get: vi.fn().mockResolvedValue({}),
		post: vi.fn().mockResolvedValue({}),
		patch: vi.fn().mockResolvedValue({}),
		delete: vi.fn().mockResolvedValue(undefined)
	},
	fetchBlob: vi.fn().mockResolvedValue(new Blob())
}));

import { api, fetchBlob } from '../client';
import { healthApi, authApi, entrainmentApi, evsApi, sessionsApi, audioApi, scpnApi } from '../endpoints';

describe('endpoints', () => {
	beforeEach(() => {
		vi.mocked(api.get).mockClear();
		vi.mocked(api.post).mockClear();
		vi.mocked(api.patch).mockClear();
		vi.mocked(api.delete).mockClear();
		vi.mocked(fetchBlob).mockClear();
	});

	it('healthApi.check calls GET /health', async () => {
		await healthApi.check();
		expect(api.get).toHaveBeenCalledWith('/health');
	});

	it('authApi.register calls POST /api/v1/auth/register', async () => {
		await authApi.register('a@b.com', 'pass123', 'Alice');
		expect(api.post).toHaveBeenCalledWith('/api/v1/auth/register', {
			email: 'a@b.com', password: 'pass123', display_name: 'Alice'
		});
	});

	it('authApi.login calls POST /api/v1/auth/login', async () => {
		await authApi.login('a@b.com', 'pass');
		expect(api.post).toHaveBeenCalledWith('/api/v1/auth/login', {
			email: 'a@b.com', password: 'pass'
		});
	});

	it('authApi.me calls GET /api/v1/auth/me', async () => {
		await authApi.me();
		expect(api.get).toHaveBeenCalledWith('/api/v1/auth/me');
	});

	it('entrainmentApi.protocols calls GET /api/v1/entrainment/protocols', async () => {
		await entrainmentApi.protocols();
		expect(api.get).toHaveBeenCalledWith('/api/v1/entrainment/protocols');
	});

	it('entrainmentApi.start sends protocol_id', async () => {
		await entrainmentApi.start('proto-1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/start', { protocol_id: 'proto-1' });
	});

	it('sessionsApi.list passes limit param', async () => {
		await sessionsApi.list(10);
		expect(api.get).toHaveBeenCalledWith('/api/v1/sessions?limit=10');
	});

	it('sessionsApi.delete calls DELETE /api/v1/sessions/:id', async () => {
		await sessionsApi.delete('s-1');
		expect(api.delete).toHaveBeenCalledWith('/api/v1/sessions/s-1');
	});

	it('audioApi.binaural calls fetchBlob', async () => {
		const params = { carrier_hz: 400, beat_hz: 10, duration_s: 300, amplitude: 0.8 };
		await audioApi.binaural(params);
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/binaural', params);
	});
});
