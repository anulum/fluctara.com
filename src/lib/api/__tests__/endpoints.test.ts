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

	it('entrainmentApi.bands calls GET', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ bands: [{ name: 'Alpha' }] });
		const result = await entrainmentApi.bands();
		expect(api.get).toHaveBeenCalledWith('/api/v1/entrainment/bands');
		expect(result).toEqual([{ name: 'Alpha' }]);
	});

	it('entrainmentApi.tick calls POST', async () => {
		await entrainmentApi.tick(0.5);
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/tick', { session_id: 'default', dt_s: 0.5 });
	});

	it('entrainmentApi.snapshot calls GET', async () => {
		await entrainmentApi.snapshot();
		expect(api.get).toHaveBeenCalledWith('/api/v1/entrainment/snapshot/default');
	});

	it('entrainmentApi.pause calls POST', async () => {
		await entrainmentApi.pause();
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/pause/default');
	});

	it('entrainmentApi.resume calls POST', async () => {
		await entrainmentApi.resume();
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/resume/default');
	});

	it('entrainmentApi.stop calls POST', async () => {
		await entrainmentApi.stop();
		expect(api.post).toHaveBeenCalledWith('/api/v1/entrainment/stop/default');
	});

	it('authApi.updatePreferences calls PATCH', async () => {
		await authApi.updatePreferences({ theme: 'dark' });
		expect(api.patch).toHaveBeenCalledWith('/api/v1/auth/preferences', { preferences: { theme: 'dark' } });
	});

	it('sessionsApi.get calls GET with id', async () => {
		await sessionsApi.get('s-42');
		expect(api.get).toHaveBeenCalledWith('/api/v1/sessions/s-42');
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

	// --- EVS API (uncovered) ---

	it('evsApi.setTarget calls POST with hz', async () => {
		await evsApi.setTarget(10);
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/target', { hz: 10 });
	});

	it('evsApi.baselineStart calls POST', async () => {
		await evsApi.baselineStart();
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/baseline/start');
	});

	it('evsApi.baselineFinalize calls POST', async () => {
		await evsApi.baselineFinalize();
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/baseline/finalize');
	});

	it('evsApi.snapshot calls GET', async () => {
		await evsApi.snapshot();
		expect(api.get).toHaveBeenCalledWith('/api/v1/evs/snapshot');
	});

	it('evsApi.history calls GET with n', async () => {
		await evsApi.history(50);
		expect(api.get).toHaveBeenCalledWith('/api/v1/evs/history?n=50');
	});

	it('evsApi.sessionStart calls POST', async () => {
		await evsApi.sessionStart();
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/session/start');
	});

	it('evsApi.sessionStop calls POST', async () => {
		await evsApi.sessionStop();
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/session/stop');
	});

	// --- Sessions API (uncovered CRUD) ---

	it('sessionsApi.create calls POST', async () => {
		await sessionsApi.create('proto1', { key: 'val' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/sessions', { protocol_id: 'proto1', state: { key: 'val' } });
	});

	it('sessionsApi.update calls PATCH', async () => {
		await sessionsApi.update('s1', { duration_s: 1800 });
		expect(api.patch).toHaveBeenCalledWith('/api/v1/sessions/s1', { duration_s: 1800 });
	});

	it('sessionsApi.delete calls DELETE', async () => {
		await sessionsApi.delete('s1');
		expect(api.delete).toHaveBeenCalledWith('/api/v1/sessions/s1');
	});

	// --- SCPN API (uncovered) ---

	it('scpnApi.init calls POST', async () => {
		await scpnApi.init();
		expect(api.post).toHaveBeenCalledWith('/api/v1/scpn/init');
	});

	it('scpnApi.step calls POST with n_steps', async () => {
		await scpnApi.step(10);
		expect(api.post).toHaveBeenCalledWith('/api/v1/scpn/step', { n_steps: 10 });
	});

	it('scpnApi.state calls GET', async () => {
		await scpnApi.state();
		expect(api.get).toHaveBeenCalledWith('/api/v1/scpn/state');
	});

	it('scpnApi.audio calls GET', async () => {
		await scpnApi.audio();
		expect(api.get).toHaveBeenCalledWith('/api/v1/scpn/audio');
	});

	// --- Audio API ---

	it('audioApi.binaural calls fetchBlob', async () => {
		await audioApi.binaural({ carrier_hz: 400, beat_hz: 10, duration_s: 60 });
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/binaural', { carrier_hz: 400, beat_hz: 10, duration_s: 60 });
	});

	// --- Onboarding API (unwrap paths) ---

	it('onboardingApi.goals unwraps response', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ goals: { relax: true } });
		const result = await onboardingApi.goals();
		expect(result).toEqual({ relax: true });
	});

	it('onboardingApi.contraindications unwraps', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ contraindications: ['epilepsy'] });
		const result = await onboardingApi.contraindications();
		expect(result).toEqual(['epilepsy']);
	});

	it('onboardingApi.experienceLevels unwraps', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ levels: ['beginner', 'advanced'] });
		const result = await onboardingApi.experienceLevels();
		expect(result).toEqual(['beginner', 'advanced']);
	});

	it('onboardingApi.process calls POST', async () => {
		const data = {
			user_id: 'u1', goals: ['relax'], experience: 'beginner',
			contraindications: [], uses_headphones: true, accepts_terms: true, age: 30
		};
		await onboardingApi.process(data);
		expect(api.post).toHaveBeenCalledWith('/api/v1/onboarding/process', data);
	});

	// --- Membership API (uncovered) ---

	it('membershipApi.limits calls GET', async () => {
		await membershipApi.limits('PREMIUM');
		expect(api.get).toHaveBeenCalledWith('/api/v1/membership/limits/PREMIUM');
	});

	it('membershipApi.checkFeature calls GET', async () => {
		await membershipApi.checkFeature('advanced_protocols', 'PRO');
		expect(api.get).toHaveBeenCalledWith('/api/v1/membership/check/feature/advanced_protocols?tier=PRO');
	});

	it('membershipApi.gates unwraps', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ gates: { tier1: true } });
		const result = await membershipApi.gates();
		expect(result).toEqual({ tier1: true });
	});

	// --- Biometrics API (uncovered) ---

	it('biometricsApi.addHrv calls POST', async () => {
		await biometricsApi.addHrv(800);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/hrv/add', { rr_ms: 800 });
	});

	it('biometricsApi.eegBandPowers calls POST', async () => {
		await biometricsApi.eegBandPowers([1, 2, 3]);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/eeg/band_powers', { signal: [1, 2, 3] });
	});

	it('biometricsApi.eegPeakFrequency calls POST', async () => {
		await biometricsApi.eegPeakFrequency([1, 2, 3]);
		expect(api.post).toHaveBeenCalledWith('/api/v1/biometrics/eeg/peak_frequency', { signal: [1, 2, 3] });
	});
});
