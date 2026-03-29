// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API Endpoints Tests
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
import {
	healthApi, authApi, entrainmentApi, evsApi, sessionsApi, audioApi, scpnApi,
	onboardingApi, membershipApi, biometricsApi, billingApi
} from '../endpoints';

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

	it('entrainmentApi.start sends protocol_id and session_id', async () => {
		await entrainmentApi.start('proto-1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/start', {
			protocol_id: 'proto-1', session_id: 'default'
		});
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

	// --- Onboarding API ---

	it('onboardingApi.goals calls GET /api/v1/onboarding/goals', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ goals: { relax: {} } });
		const result = await onboardingApi.goals();
		expect(api.get).toHaveBeenCalledWith('/api/v1/onboarding/goals');
		expect(result).toEqual({ relax: {} });
	});

	it('onboardingApi.contraindications calls GET /api/v1/onboarding/contraindications', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ contraindications: ['epilepsy'] });
		const result = await onboardingApi.contraindications();
		expect(api.get).toHaveBeenCalledWith('/api/v1/onboarding/contraindications');
		expect(result).toEqual(['epilepsy']);
	});

	it('onboardingApi.experienceLevels calls GET /api/v1/onboarding/experience-levels', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ levels: ['beginner', 'advanced'] });
		const result = await onboardingApi.experienceLevels();
		expect(api.get).toHaveBeenCalledWith('/api/v1/onboarding/experience-levels');
		expect(result).toEqual(['beginner', 'advanced']);
	});

	it('onboardingApi.process sends POST with full payload', async () => {
		const payload = {
			user_id: 'u1',
			goals: ['relax'],
			experience: 'beginner',
			contraindications: [],
			uses_headphones: true,
			accepts_terms: true,
			age: 30
		};
		await onboardingApi.process(payload);
		expect(api.post).toHaveBeenCalledWith('/api/v1/onboarding/process', payload);
	});

	// --- Membership API ---

	it('membershipApi.tiers calls GET /api/v1/membership/tiers', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ tiers: { FREE: {} } });
		const result = await membershipApi.tiers();
		expect(api.get).toHaveBeenCalledWith('/api/v1/membership/tiers');
		expect(result).toEqual({ FREE: {} });
	});

	it('membershipApi.limits calls GET with tier param', async () => {
		await membershipApi.limits('PREMIUM');
		expect(api.get).toHaveBeenCalledWith('/api/v1/membership/limits/PREMIUM');
	});

	it('membershipApi.checkFeature calls GET with feature and tier', async () => {
		await membershipApi.checkFeature('clinical_protocols', 'PRO');
		expect(api.get).toHaveBeenCalledWith(
			'/api/v1/membership/check/feature/clinical_protocols?tier=PRO'
		);
	});

	it('membershipApi.gates calls GET /api/v1/membership/gates', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ gates: {} });
		const result = await membershipApi.gates();
		expect(api.get).toHaveBeenCalledWith('/api/v1/membership/gates');
		expect(result).toEqual({});
	});

	// --- Biometrics API ---

	it('biometricsApi.addHrv sends POST with rr_ms', async () => {
		await biometricsApi.addHrv(812.5);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/hrv/add', { rr_ms: 812.5 });
	});

	it('biometricsApi.analyzeHrv calls GET /api/v1/biometrics/hrv/analyze', async () => {
		await biometricsApi.analyzeHrv();
		expect(api.get).toHaveBeenCalledWith('/api/v1/biometrics/hrv/analyze');
	});

	it('biometricsApi.eegBandPowers sends signal array', async () => {
		const signal = [0.1, -0.2, 0.3];
		await biometricsApi.eegBandPowers(signal);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/eeg/band_powers', { signal });
	});

	it('biometricsApi.eegPeakFrequency sends signal array', async () => {
		const signal = [0.5, -0.1, 0.4];
		await biometricsApi.eegPeakFrequency(signal);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/eeg/peak_frequency', { signal });
	});

	// --- Billing API ---

	it('billingApi.createCheckout calls POST with tier and interval', async () => {
		await billingApi.createCheckout('u1', 'PREMIUM', 'monthly');
		expect(api.post).toHaveBeenCalledWith('/api/v1/billing/checkout/session', {
			user_id: 'u1', tier: 'PREMIUM', interval: 'monthly'
		});
	});

	it('billingApi.completeCheckout calls POST with session_id', async () => {
		await billingApi.completeCheckout('sess123');
		expect(api.post).toHaveBeenCalledWith('/api/v1/billing/checkout/complete/sess123');
	});

	it('billingApi.getSubscription calls GET with userId', async () => {
		await billingApi.getSubscription('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/billing/subscription/u1');
	});

	it('billingApi.cancelSubscription calls POST with user_id', async () => {
		await billingApi.cancelSubscription('u1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/billing/subscription/cancel', { user_id: 'u1' });
	});

	it('billingApi.getTier calls GET with userId', async () => {
		await billingApi.getTier('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/billing/tier/u1');
	});

	it('billingApi.getInvoices calls GET and unwraps invoices', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ invoices: [{ id: 'inv1' }] });
		const result = await billingApi.getInvoices('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/billing/invoices/u1?limit=20');
		expect(result).toEqual([{ id: 'inv1' }]);
	});

	it('billingApi.getMode calls GET /api/v1/billing/mode', async () => {
		await billingApi.getMode();
		expect(api.get).toHaveBeenCalledWith('/api/v1/billing/mode');
	});
});
