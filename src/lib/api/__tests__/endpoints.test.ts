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
		put: vi.fn().mockResolvedValue({}),
		patch: vi.fn().mockResolvedValue({}),
		delete: vi.fn().mockResolvedValue(undefined)
	},
	fetchBlob: vi.fn().mockResolvedValue(new Blob())
}));

import { api, fetchBlob } from '../client';
import {
	healthApi, authApi, entrainmentApi, evsApi, sessionsApi, audioApi, scpnApi,
	onboardingApi, membershipApi, biometricsApi, billingApi,
	protocolsApi, thetaGammaApi, devicesApi, analyticsApi, discoveryApi, wellnessApi,
	therapyApi, communityApi, collabMsgApi, gamificationApi, sleepApi, researchApi, researchCollabApi,
	advancedAiApi, clinicalApi, cymaticsApi, ssgfApi, closedLoopApi,
	cosmicApi, immersiveApi, temporalApi, predictiveApi, reportingApi,
	protocolGenApi, marketplaceApi, spaceweatherApi, cgpApi, presetsApi,
	voiceCommandApi, orchestratorApi, coachApi, knowledgeApi,
	voiceaiApi, lazarusApi, vibranaApi, atlasApi, genusApi, dataApi,
	enterpriseApi, developerApi, partnersApi, tenantApi, multipersonApi,
	monitorApi, breathPacerApi, mobilePwaApi,
} from '../endpoints';

describe('endpoints', () => {
	beforeEach(() => {
		vi.mocked(api.get).mockClear();
		vi.mocked(api.post).mockClear();
		vi.mocked(api.put).mockClear();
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

	it('thetaGammaApi.protocols calls GET /api/v1/theta-gamma/protocols', async () => {
		await thetaGammaApi.protocols();
		expect(api.get).toHaveBeenCalledWith('/api/v1/theta-gamma/protocols');
	});

	it('thetaGammaApi.personalize sends target and IAF', async () => {
		await thetaGammaApi.personalize('working_memory', 10.2);
		expect(api.post).toHaveBeenCalledWith('/api/v1/theta-gamma/personalize', {
			target: 'working_memory',
			iaf_hz: 10.2
		});
	});

	it('thetaGammaApi session helpers call lifecycle endpoints', async () => {
		await thetaGammaApi.startSession('attention', 10);
		await thetaGammaApi.sessionState('session-1', 90);
		await thetaGammaApi.adjustSession('session-1', 0.05);
		await thetaGammaApi.endSession('session-1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/theta-gamma/session/start', {
			target: 'attention',
			iaf_hz: 10
		});
		expect(api.post).toHaveBeenCalledWith('/api/v1/theta-gamma/session/state', {
			session_id: 'session-1',
			elapsed_seconds: 90
		});
		expect(api.post).toHaveBeenCalledWith('/api/v1/theta-gamma/session/adjust', {
			session_id: 'session-1',
			delta: 0.05
		});
		expect(api.post).toHaveBeenCalledWith('/api/v1/theta-gamma/session/session-1/end');
	});

	it('thetaGammaApi.calculateGamma passes query params', async () => {
		await thetaGammaApi.calculateGamma(6, 7);
		expect(api.get).toHaveBeenCalledWith('/api/v1/theta-gamma/calculate-gamma?theta_freq=6&items=7');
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

	it('evsApi.sessionStart posts the target hz', async () => {
		await evsApi.sessionStart(10);
		expect(api.post).toHaveBeenCalledWith('/api/v1/evs/session/start', { hz: 10 });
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

	it('scpnApi.init passes backend query parameters', async () => {
		await scpnApi.init({ dt: 0.02, field_pressure: 0.2, noise_amplitude: 0.03 });
		expect(api.post).toHaveBeenCalledWith(
			'/api/v1/scpn/init?dt=0.02&field_pressure=0.2&noise_amplitude=0.03'
		);
	});

	it('scpnApi.step passes n_steps as backend query parameter', async () => {
		await scpnApi.step(10);
		expect(api.post).toHaveBeenCalledWith('/api/v1/scpn/step?n_steps=10');
	});

	it('scpnApi.state calls GET', async () => {
		await scpnApi.state();
		expect(api.get).toHaveBeenCalledWith('/api/v1/scpn/state');
	});

	it('scpnApi.audio calls GET', async () => {
		await scpnApi.audio();
		expect(api.get).toHaveBeenCalledWith('/api/v1/scpn/audio');
	});

	it('scpnApi knowledge helpers call search and sync endpoints', async () => {
		await scpnApi.knowledgeSearch('theta gamma');
		await scpnApi.knowledgeSync('/opt/fluctara/knowledge');
		expect(api.get).toHaveBeenCalledWith('/api/v1/scpn/knowledge/search?query=theta%20gamma');
		expect(api.post).toHaveBeenCalledWith('/api/v1/scpn/knowledge/sync', {
			path: '/opt/fluctara/knowledge'
		});
	});

	// --- Audio API ---

	it('audioApi.binaural calls fetchBlob', async () => {
		await audioApi.binaural({ carrier_hz: 400, beat_hz: 10, duration_s: 60 });
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/binaural', { carrier_hz: 400, beat_hz: 10, duration_s: 60 });
	});

	it('audioApi exposes every backend core audio generator', async () => {
		await audioApi.isochronic({ carrier_hz: 340, pulse_hz: 40, duration_s: 20 });
		await audioApi.noise({ color: 'pink', amplitude: 0.3, duration_s: 20 });
		await audioApi.mix({
			carriers: [{ carrier_hz: 528, beat_hz: 8, amplitude: 0.5 }],
			master_amplitude: 0.85,
			ramp_seconds: 2,
			duration_s: 20
		});
		await audioApi.multichannel({
			carriers: [{ carrier_hz: 528, beat_hz: 8, amplitude: 0.5 }],
			master_amplitude: 0.85,
			ramp_seconds: 2,
			duration_s: 20
		});
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/isochronic', {
			carrier_hz: 340,
			pulse_hz: 40,
			duration_s: 20
		});
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/noise', {
			color: 'pink',
			amplitude: 0.3,
			duration_s: 20
		});
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/mix', {
			carriers: [{ carrier_hz: 528, beat_hz: 8, amplitude: 0.5 }],
			master_amplitude: 0.85,
			ramp_seconds: 2,
			duration_s: 20
		});
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/audio/multichannel', {
			carriers: [{ carrier_hz: 528, beat_hz: 8, amplitude: 0.5 }],
			master_amplitude: 0.85,
			ramp_seconds: 2,
			duration_s: 20
		});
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

	// ── protocolsApi ────────────────────────────────────────────────

	it('protocolsApi.types unwraps types array from response', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ types: ['gamma', 'vagus', 'hrv', 'tinnitus'] });
		const result = await protocolsApi.types();
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/types');
		expect(result).toEqual(['gamma', 'vagus', 'hrv', 'tinnitus']);
		expect(Array.isArray(result)).toBe(true);
	});

	it('protocolsApi.info passes protocol type in URL path', async () => {
		await protocolsApi.info('gamma');
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/info/gamma');
	});

	it('protocolsApi.gamma calls fetchBlob for binary audio', async () => {
		const params = { duration_s: 60, intensity: 0.8 };
		await protocolsApi.gamma(params);
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/protocols/gamma/generate', params);
	});

	it('protocolsApi.vagus calls fetchBlob with params', async () => {
		await protocolsApi.vagus({ duration_s: 300 });
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/protocols/vagus/generate', { duration_s: 300 });
	});

	it('protocolsApi.iafEstimate sends age and returns iaf_hz', async () => {
		vi.mocked(api.post).mockResolvedValueOnce({ iaf_hz: 10.2 });
		const result = await protocolsApi.iafEstimate(35);
		expect(api.post).toHaveBeenCalledWith('/api/v1/protocols/iaf/estimate', { age: 35 });
		expect(result).toEqual({ iaf_hz: 10.2 });
	});

	it('protocolsApi.sessionsStart sends protocol_type merged with config', async () => {
		await protocolsApi.sessionsStart('gamma', { duration_s: 600 });
		expect(api.post).toHaveBeenCalledWith('/api/v1/protocols/sessions/start', {
			protocol_type: 'gamma', duration_s: 600
		});
	});

	it('protocolsApi.sessionsStop includes session ID in path', async () => {
		await protocolsApi.sessionsStop('sess-42');
		expect(api.post).toHaveBeenCalledWith('/api/v1/protocols/sessions/sess-42/stop');
	});

	it('protocolsApi.sessionsList calls GET', async () => {
		await protocolsApi.sessionsList();
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/sessions');
	});

	it('protocolsApi.templateList unwraps pre-built protocol templates', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ protocols: [{ id: 'deep_focus' }], total: 1 });
		const result = await protocolsApi.templateList();
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates');
		expect(result).toEqual([{ id: 'deep_focus' }]);
	});

	it('protocolsApi.templateCategories unwraps category list', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ categories: [{ id: 'sleep', count: 2 }] });
		const result = await protocolsApi.templateCategories();
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates/categories');
		expect(result).toEqual([{ id: 'sleep', count: 2 }]);
	});

	it('protocolsApi.templatePopular passes bounded limit in query', async () => {
		await protocolsApi.templatePopular(3);
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates/popular?limit=3');
	});

	it('protocolsApi.templateSearch encodes query text', async () => {
		await protocolsApi.templateSearch('deep focus');
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates/search?q=deep+focus');
	});

	it('protocolsApi.templateByCategory encodes category in path', async () => {
		await protocolsApi.templateByCategory('stress_relief');
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates/category/stress_relief');
	});

	it('protocolsApi.templateAudio requests generated WAV blobs', async () => {
		await protocolsApi.templateAudio('deep_focus', {
			duration_s: 30,
			sample_rate: 48000,
			bit_depth: 24,
			amplitude_scale: 0.75
		});
		expect(fetchBlob).toHaveBeenCalledWith('/api/v1/protocols/templates/deep_focus/audio', {
			duration_s: 30,
			sample_rate: 48000,
			bit_depth: 24,
			amplitude_scale: 0.75
		});
	});

	it('protocolsApi.templateSessionStart sends user id as query', async () => {
		await protocolsApi.templateSessionStart('deep_focus', 'u1');
		expect(api.post).toHaveBeenCalledWith(
			'/api/v1/protocols/templates/deep_focus/session/start?user_id=u1'
		);
	});

	it('protocolsApi.templateSession lifecycle methods call backend session routes', async () => {
		await protocolsApi.templateSession('s1');
		await protocolsApi.templateSessionNext('s1');
		await protocolsApi.templateSessionStop('s1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocols/templates/session/s1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/protocols/templates/session/s1/next');
		expect(api.post).toHaveBeenCalledWith('/api/v1/protocols/templates/session/s1/stop');
	});

	// ── devicesApi ──────────────────────────────────────────────────

	it('devicesApi.catalog unwraps devices array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ devices: [{ device_type: 'muse_2' }] });
		const result = await devicesApi.catalog();
		expect(api.get).toHaveBeenCalledWith('/api/v1/devices/catalog');
		expect(result).toEqual([{ device_type: 'muse_2' }]);
	});

	it('devicesApi.connect sends device_type in POST body', async () => {
		await devicesApi.connect('polar_h10', { sample_rate: 256 });
		expect(api.post).toHaveBeenCalledWith('/api/v1/devices/connect', {
			device_type: 'polar_h10', sample_rate: 256
		});
	});

	it('devicesApi.disconnect sends device_id', async () => {
		await devicesApi.disconnect('dev-123');
		expect(api.post).toHaveBeenCalledWith('/api/v1/devices/disconnect', { device_id: 'dev-123' });
	});

	// ── analyticsApi ───────────────────────────────────────────────

	it('analyticsApi.recordSession sends full payload', async () => {
		const data = { user_id: 'u1', protocol_id: 'p1', duration_s: 300 };
		await analyticsApi.recordSession(data);
		expect(api.post).toHaveBeenCalledWith('/api/v1/analytics/sessions/record', data);
	});

	it('analyticsApi.metrics passes userId and timeRange', async () => {
		await analyticsApi.metrics('u1', 'month');
		expect(api.get).toHaveBeenCalledWith('/api/v1/analytics/metrics/u1?time_range=month');
	});

	it('analyticsApi.createGoal sends all required fields', async () => {
		await analyticsApi.createGoal('u1', 'sessions', 10, 30);
		expect(api.post).toHaveBeenCalledWith('/api/v1/analytics/goals', {
			user_id: 'u1', goal_type: 'sessions', target_value: 10, target_days: 30
		});
	});

	// ── discoveryApi ───────────────────────────────────────────────

	it('discoveryApi.readiness sends POST', async () => {
		const data = { user_id: 'u1', session_type: 'gamma' };
		await discoveryApi.readiness(data);
		expect(api.post).toHaveBeenCalledWith('/api/v1/discovery/readiness', data);
	});

	it('discoveryApi.doseGet calls GET with user path param', async () => {
		await discoveryApi.doseGet('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/discovery/dose/u1');
	});

	// ── therapyApi ─────────────────────────────────────────────────

	it('therapyApi.startSession sends framework', async () => {
		await therapyApi.startSession('cbt');
		expect(api.post).toHaveBeenCalledWith('/api/v1/therapy/session/start', { framework: 'cbt' });
	});

	it('therapyApi.sendMessage includes session ID in path', async () => {
		await therapyApi.sendMessage('sess-1', 'I feel anxious');
		expect(api.post).toHaveBeenCalledWith('/api/v1/therapy/session/sess-1/message', { message: 'I feel anxious' });
	});

	it('therapyApi.frameworks calls GET', async () => {
		await therapyApi.frameworks();
		expect(api.get).toHaveBeenCalledWith('/api/v1/therapy/frameworks');
	});

	// ── communityApi ───────────────────────────────────────────────

	it('communityApi.browseProtocols sends POST with params', async () => {
		await communityApi.browseProtocols({ limit: 10 });
		expect(api.post).toHaveBeenCalledWith('/api/v1/community/marketplace/browse', { limit: 10 });
	});

	it('communityApi.experts calls GET', async () => {
		await communityApi.experts();
		expect(api.get).toHaveBeenCalledWith('/api/v1/community/experts');
	});

	// ── collabMsgApi ───────────────────────────────────────────────

	it('collabMsgApi.createChannel posts channel metadata', async () => {
		await collabMsgApi.createChannel('Realtime Ops', 'public', 'u1', 'Coordination', ['u2']);
		expect(api.post).toHaveBeenCalledWith('/api/v3/collab-msg/channels', {
			name: 'Realtime Ops',
			channel_type: 'public',
			created_by: 'u1',
			description: 'Coordination',
			members: ['u2']
		});
	});

	it('collabMsgApi.messages encodes limit and beforeId as query params', async () => {
		await collabMsgApi.messages('ch-1', 25, 'msg-2');
		expect(api.get).toHaveBeenCalledWith('/api/v3/collab-msg/channels/ch-1/messages?limit=25&before_id=msg-2');
	});

	it('collabMsgApi.removeReaction encodes delete query params', async () => {
		await collabMsgApi.removeReaction('msg-1', 'u1', 'fire');
		expect(api.delete).toHaveBeenCalledWith('/api/v3/collab-msg/messages/msg-1/reactions?user_id=u1&emoji=fire');
	});

	it('collabMsgApi.setNotificationPreference posts preference payload', async () => {
		await collabMsgApi.setNotificationPreference('u1', 'ch-1', 'mentions');
		expect(api.post).toHaveBeenCalledWith('/api/v3/collab-msg/notifications', {
			user_id: 'u1',
			channel_id: 'ch-1',
			level: 'mentions',
			muted_until: undefined
		});
	});

	// ── gamificationApi ────────────────────────────────────────────

	it('gamificationApi.progress passes userId in path', async () => {
		await gamificationApi.progress('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/gamification/progress/u1');
	});

	it('gamificationApi.checkAchievements sends user_id in POST', async () => {
		await gamificationApi.checkAchievements('u1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/gamification/achievements/check', { user_id: 'u1' });
	});

	// ── sleepApi ───────────────────────────────────────────────────

	it('sleepApi.startSession sends target_stage', async () => {
		await sleepApi.startSession('n3');
		expect(api.post).toHaveBeenCalledWith('/api/v1/sleep/sessions/start', { target_stage: 'n3' });
	});

	it('sleepApi.circadianProfile calls GET with userId', async () => {
		await sleepApi.circadianProfile('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/sleep/circadian/u1');
	});

	// ── advancedAiApi ──────────────────────────────────────────────

	it('advancedAiApi.coachChat sends message and style', async () => {
		await advancedAiApi.coachChat('help me focus', 'analytical');
		expect(api.post).toHaveBeenCalledWith('/api/v1/advancedai/coach/chat', {
			message: 'help me focus', style: 'analytical'
		});
	});

	it('advancedAiApi.learnPatterns passes userId in path', async () => {
		await advancedAiApi.learnPatterns('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/advancedai/learn/patterns/u1');
	});

	// ── clinicalApi ────────────────────────────────────────────────

	it('clinicalApi.record sends POST', async () => {
		const data = { session_id: 's1', outcome: 'improved' };
		await clinicalApi.record(data);
		expect(api.post).toHaveBeenCalledWith('/api/v1/clinical/record', data);
	});

	it('clinicalApi.fhir passes sessionId in path', async () => {
		await clinicalApi.fhir('sess-42');
		expect(api.get).toHaveBeenCalledWith('/api/v1/clinical/fhir/sess-42');
	});

	// ── cymaticsApi ────────────────────────────────────────────────

	it('cymaticsApi.chladni sends pattern params via POST', async () => {
		await cymaticsApi.chladni({ m: 3, n: 5 });
		expect(api.post).toHaveBeenCalledWith('/api/v1/cymatics/chladni', { m: 3, n: 5 });
	});

	it('cymaticsApi.types calls GET', async () => {
		await cymaticsApi.types();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cymatics/types');
	});

	// ── ssgfApi ────────────────────────────────────────────────────

	it('ssgfApi.step sends n_steps in POST body', async () => {
		await ssgfApi.step(10);
		expect(api.post).toHaveBeenCalledWith('/api/v1/ssgf/step', { n_steps: 10 });
	});

	// ── closedLoopApi ──────────────────────────────────────────────

	it('closedLoopApi.start sends rules array', async () => {
		await closedLoopApi.start([{ threshold: 0.5 }]);
		expect(api.post).toHaveBeenCalledWith('/api/v1/closedloop/start', { rules: [{ threshold: 0.5 }] });
	});

	it('closedLoopApi.status calls GET', async () => {
		await closedLoopApi.status();
		expect(api.get).toHaveBeenCalledWith('/api/v1/closedloop/status');
	});

	// ── cosmicApi ──────────────────────────────────────────────────

	it('cosmicApi.positions calls GET', async () => {
		await cosmicApi.positions();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cosmic/positions');
	});

	it('cosmicApi.body passes name in path', async () => {
		await cosmicApi.body('mars');
		expect(api.get).toHaveBeenCalledWith('/api/v1/cosmic/bodies/mars');
	});

	// ── immersiveApi ───────────────────────────────────────────────

	it('immersiveApi.journeys calls GET', async () => {
		await immersiveApi.journeys();
		expect(api.get).toHaveBeenCalledWith('/api/v1/immersive/journeys');
	});

	it('immersiveApi.start sends config via POST', async () => {
		await immersiveApi.start({ journey_id: 'forest' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/immersive/sessions/start', { journey_id: 'forest' });
	});

	// ── temporalApi ────────────────────────────────────────────────

	it('temporalApi.patterns passes userId in path', async () => {
		await temporalApi.patterns('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/temporal/patterns/u1');
	});

	it('temporalApi.forecast passes userId and days', async () => {
		await temporalApi.forecast('u1', 7);
		expect(api.get).toHaveBeenCalledWith('/api/v1/temporal/forecast/u1?days=7');
	});

	// ── predictiveApi ──────────────────────────────────────────────

	it('predictiveApi.risk passes userId in path', async () => {
		await predictiveApi.risk('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/predictive/risk/u1');
	});

	it('predictiveApi.forecast passes userId and metricType', async () => {
		await predictiveApi.forecast('u1', 'evs');
		expect(api.get).toHaveBeenCalledWith('/api/v1/predictive/forecast/u1/evs');
	});

	// ── reportingApi ───────────────────────────────────────────────

	it('reportingApi.types calls GET', async () => {
		await reportingApi.types();
		expect(api.get).toHaveBeenCalledWith('/api/v1/reporting/types');
	});

	it('reportingApi.dashboard calls GET', async () => {
		await reportingApi.dashboard();
		expect(api.get).toHaveBeenCalledWith('/api/v1/reporting/dashboard');
	});

	// ── protocolGenApi ─────────────────────────────────────────────

	it('protocolGenApi.goals calls GET', async () => {
		await protocolGenApi.goals();
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocolgen/goals');
	});

	it('protocolGenApi.recommendations passes userId', async () => {
		await protocolGenApi.recommendations('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/protocolgen/recommendations/u1');
	});

	// ── marketplaceApi ─────────────────────────────────────────────

	it('marketplaceApi.featured calls GET', async () => {
		await marketplaceApi.featured();
		expect(api.get).toHaveBeenCalledWith('/api/v1/marketplace/featured');
	});

	it('marketplaceApi.install sends POST with pluginId in path', async () => {
		await marketplaceApi.install('plug-1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/marketplace/plugins/plug-1/install');
	});

	// ── spaceweatherApi ────────────────────────────────────────────

	it('spaceweatherApi.current calls GET', async () => {
		await spaceweatherApi.current();
		expect(api.get).toHaveBeenCalledWith('/api/v1/spaceweather/current');
	});

	// ── cgpApi ──────────────────────────────────────────────────────

	it('cgpApi.score calls GET /api/v1/cgp/score', async () => {
		await cgpApi.score();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cgp/score');
	});

	it('cgpApi.transits calls GET', async () => {
		await cgpApi.transits();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cgp/transits');
	});

	it('cgpApi.modulation calls the realtime modulation endpoint', async () => {
		await cgpApi.modulation();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cgp/modulation');
	});

	it('cgpApi.cosmicContext calls the CosmicInfluence endpoint', async () => {
		await cgpApi.cosmicContext();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cgp/cosmic-context');
	});

	it('cgpApi.ccwModulation passes carrier and binaural query values', async () => {
		await cgpApi.ccwModulation(440, 7.83);
		expect(api.get).toHaveBeenCalledWith(
			'/api/v1/cgp/ccw-modulation?base_carrier=440&base_binaural=7.83'
		);
	});

	it('cgpApi.alignments calls GET /api/v1/cgp/alignments', async () => {
		await cgpApi.alignments();
		expect(api.get).toHaveBeenCalledWith('/api/v1/cgp/alignments');
	});

	// ── presetsApi ─────────────────────────────────────────────────

	it('presetsApi.list calls GET /api/v1/presets/', async () => {
		await presetsApi.list();
		expect(api.get).toHaveBeenCalledWith('/api/v1/presets/');
	});

	it('presetsApi.builtin calls GET', async () => {
		await presetsApi.builtin();
		expect(api.get).toHaveBeenCalledWith('/api/v1/presets/builtin');
	});

	// ── voiceCommandApi ────────────────────────────────────────────

	it('voiceCommandApi.command sends POST', async () => {
		await voiceCommandApi.command({ text: 'start focus session' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/voice/command', { text: 'start focus session' });
	});

	it('voiceCommandApi.categories calls GET', async () => {
		await voiceCommandApi.categories();
		expect(api.get).toHaveBeenCalledWith('/api/v1/voice/categories');
	});

	// ── orchestratorApi ────────────────────────────────────────────

	it('orchestratorApi.start sends config via POST', async () => {
		await orchestratorApi.start({ goal: 'relax' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/orchestrator/start', { goal: 'relax' });
	});

	it('orchestratorApi.status calls GET', async () => {
		await orchestratorApi.status();
		expect(api.get).toHaveBeenCalledWith('/api/v1/orchestrator/status');
	});

	it('orchestratorApi.abort calls POST', async () => {
		await orchestratorApi.abort();
		expect(api.post).toHaveBeenCalledWith('/api/v1/orchestrator/abort');
	});

	// ── coachApi ───────────────────────────────────────────────────

	it('coachApi.start sends POST', async () => {
		await coachApi.start({ user_id: 'u1' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/coach/start', { user_id: 'u1' });
	});

	it('coachApi.message includes sessionId in path', async () => {
		await coachApi.message('sess-1', 'What should I focus on?');
		expect(api.post).toHaveBeenCalledWith('/api/v1/coach/sess-1/message', { message: 'What should I focus on?' });
	});

	// ── knowledgeApi ───────────────────────────────────────────────

	it('knowledgeApi.categories calls GET', async () => {
		await knowledgeApi.categories();
		expect(api.get).toHaveBeenCalledWith('/api/v1/knowledge/categories');
	});

	it('knowledgeApi.search sends query via POST', async () => {
		await knowledgeApi.search('entrainment');
		expect(api.post).toHaveBeenCalledWith('/api/v1/knowledge/search', { query: 'entrainment' });
	});

	// ── voiceaiApi ─────────────────────────────────────────────────

	it('voiceaiApi.analyzeVoice sends userId and optional samples', async () => {
		await voiceaiApi.analyzeVoice('u1', [0.1, 0.2]);
		expect(api.post).toHaveBeenCalledWith('/api/v1/voiceai/voice/analyze', {
			user_id: 'u1', audio_samples: [0.1, 0.2]
		});
	});

	it('voiceaiApi.voiceHistory unwraps history array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ history: [{ mood: 'calm' }] });
		const result = await voiceaiApi.voiceHistory('u1', 5);
		expect(api.get).toHaveBeenCalledWith('/api/v1/voiceai/voice/history/u1?limit=5');
		expect(result).toEqual([{ mood: 'calm' }]);
	});

	it('voiceaiApi.updateTwin sends state to specific user', async () => {
		await voiceaiApi.updateTwin('u1', { stress: 0.8 });
		expect(api.post).toHaveBeenCalledWith('/api/v1/voiceai/twin/u1', { stress: 0.8 });
	});

	it('voiceaiApi.getTwin calls GET with userId', async () => {
		await voiceaiApi.getTwin('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/voiceai/twin/u1');
	});

	// ── lazarusApi ─────────────────────────────────────────────────

	it('lazarusApi.startSession sends target', async () => {
		await lazarusApi.startSession('immune_boost');
		expect(api.post).toHaveBeenCalledWith('/api/v1/lazarus/sessions/start', { target: 'immune_boost' });
	});

	it('lazarusApi.update sends dt and biometric_coherence', async () => {
		await lazarusApi.update(0.05, 0.7);
		expect(api.post).toHaveBeenCalledWith('/api/v1/lazarus/sessions/update', {
			dt: 0.05, biometric_coherence: 0.7
		});
	});

	it('lazarusApi.targets unwraps targets array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ targets: ['stress_reduction', 'immune_boost'] });
		const result = await lazarusApi.targets();
		expect(result).toEqual(['stress_reduction', 'immune_boost']);
	});

	// ── vibranaApi ─────────────────────────────────────────────────

	it('vibranaApi.sync sends audio_freq and coherence', async () => {
		await vibranaApi.sync(40.0, 0.9);
		expect(api.post).toHaveBeenCalledWith('/api/v1/vibrana/sync', {
			audio_freq: 40.0, coherence: 0.9
		});
	});

	it('vibranaApi.modes unwraps modes array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ modes: ['meditation', 'healing'] });
		const result = await vibranaApi.modes();
		expect(result).toEqual(['meditation', 'healing']);
	});

	// ── atlasApi ───────────────────────────────────────────────────

	it('atlasApi.chakras unwraps chakras array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ chakras: [{ name: 'Root' }] });
		const result = await atlasApi.chakras();
		expect(result).toEqual([{ name: 'Root' }]);
	});

	it('atlasApi.chakra passes id in path', async () => {
		await atlasApi.chakra('heart');
		expect(api.get).toHaveBeenCalledWith('/api/v1/atlas/chakras/heart');
	});

	it('atlasApi.acupoints passes meridian as query param', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ acupoints: [{ point_id: 'LI-4' }] });
		const result = await atlasApi.acupoints('LI');
		expect(api.get).toHaveBeenCalledWith('/api/v1/atlas/acupoints?meridian=LI');
		expect(result).toEqual([{ point_id: 'LI-4' }]);
	});

	it('atlasApi.scpnMapping passes layer number in path', async () => {
		await atlasApi.scpnMapping(7);
		expect(api.get).toHaveBeenCalledWith('/api/v1/atlas/scpn-mapping/7');
	});

	// ── genusApi ───────────────────────────────────────────────────

	it('genusApi.protocol calls GET', async () => {
		await genusApi.protocol();
		expect(api.get).toHaveBeenCalledWith('/api/v1/genus/protocol');
	});

	it('genusApi.assessPre sends userId in POST', async () => {
		await genusApi.assessPre('u1');
		expect(api.post).toHaveBeenCalledWith('/api/v1/genus/assess/pre', { user_id: 'u1' });
	});

	// ── dataApi ────────────────────────────────────────────────────

	it('dataApi.userData passes userId in path', async () => {
		await dataApi.userData('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/data/user/u1');
	});

	it('dataApi.consentGrant sends POST', async () => {
		await dataApi.consentGrant({ user_id: 'u1', purpose: 'analytics' });
		expect(api.post).toHaveBeenCalledWith('/api/v1/data/consent/grant', { user_id: 'u1', purpose: 'analytics' });
	});

	// ── wellnessApi ────────────────────────────────────────────────

	it('wellnessApi.record sends metric data', async () => {
		await wellnessApi.record('u1', 'stress', 0.7);
		expect(api.post).toHaveBeenCalledWith('/api/v1/wellnessai/data/record', {
			user_id: 'u1', metric: 'stress', value: 0.7, source: 'manual'
		});
	});

	it('wellnessApi.dashboard passes userId in path', async () => {
		await wellnessApi.dashboard('u1');
		expect(api.get).toHaveBeenCalledWith('/api/v1/wellnessai/dashboard/u1');
	});

	// ── researchApi ────────────────────────────────────────────────

	it('researchApi.studies calls GET', async () => {
		await researchApi.studies();
		expect(api.get).toHaveBeenCalledWith('/api/v1/research/studies');
	});

	it('researchApi.dashboard calls GET', async () => {
		await researchApi.dashboard();
		expect(api.get).toHaveBeenCalledWith('/api/v1/research/dashboard');
	});

	// ── researchCollabApi ──────────────────────────────────────────

	it('researchCollabApi.createDsa posts standalone-compatible payload', async () => {
		await researchCollabApi.createDsa('study-1', 'Cross-site Sharing', ['A', 'B'], ['eeg'], 'analysis');
		expect(api.post).toHaveBeenCalledWith('/api/v1/researchcollab/dsa', {
			study_id: 'study-1',
			title: 'Cross-site Sharing',
			parties: ['A', 'B'],
			data_types: ['eeg'],
			purpose: 'analysis',
			expires_at: undefined
		});
	});

	it('researchCollabApi.updateSiteStatus sends the status as a query param', async () => {
		await researchCollabApi.updateSiteStatus('site-1', 'active');
		expect(api.patch).toHaveBeenCalledWith('/api/v1/researchcollab/sites/site-1/status?status=active');
	});

	it('researchCollabApi.activity encodes optional filters', async () => {
		await researchCollabApi.activity('study-1', 20);
		expect(api.get).toHaveBeenCalledWith('/api/v1/researchcollab/activity?study_id=study-1&limit=20');
	});

	// ── enterpriseApi / developerApi / partnersApi / tenantApi / multipersonApi ──

	it('enterpriseApi.status calls GET /api/v3/enterprise/status', async () => {
		await enterpriseApi.status();
		expect(api.get).toHaveBeenCalledWith('/api/v3/enterprise/status');
	});

	it('developerApi.keys unwraps keys array', async () => {
		vi.mocked(api.get).mockResolvedValueOnce({ keys: [{ key_id: 'key-1' }] });
		const result = await developerApi.keys();
		expect(api.get).toHaveBeenCalledWith('/api/v3/developer/keys');
		expect(result).toEqual([{ key_id: 'key-1' }]);
	});

	it('developerApi.createKey posts name and tier', async () => {
		await developerApi.createKey('SDK Key', 'pro');
		expect(api.post).toHaveBeenCalledWith('/api/v3/developer/keys', { name: 'SDK Key', tier: 'pro' });
	});

	it('developerApi.usage targets the key usage route', async () => {
		await developerApi.usage('key-1');
		expect(api.get).toHaveBeenCalledWith('/api/v3/developer/keys/key-1/usage');
	});

	it('partnersApi.register posts partner data', async () => {
		await partnersApi.register({ name: 'Partner', email: 'partner@test.local', company: 'Test Co' });
		expect(api.post).toHaveBeenCalledWith('/api/v4/partners', {
			name: 'Partner',
			email: 'partner@test.local',
			company: 'Test Co'
		});
	});

	it('partnersApi.configureWebhook posts url and events', async () => {
		await partnersApi.configureWebhook('prt-1', 'https://partner.test/webhooks', ['session.started']);
		expect(api.post).toHaveBeenCalledWith('/api/v4/partners/prt-1/webhooks', {
			url: 'https://partner.test/webhooks',
			events: ['session.started']
		});
	});

	it('tenantApi.updateBranding calls PUT on the branding route', async () => {
		await tenantApi.updateBranding('tnt-1', { organization_name: 'Clinic' });
		expect(api.put).toHaveBeenCalledWith('/api/v3/tenant/tenants/tnt-1/branding', {
			organization_name: 'Clinic'
		});
	});

	it('tenantApi.updateSettings wraps settings in PUT payload', async () => {
		await tenantApi.updateSettings('tnt-1', { locale: 'en-GB' });
		expect(api.put).toHaveBeenCalledWith('/api/v3/tenant/tenants/tnt-1/settings', {
			settings: { locale: 'en-GB' }
		});
	});

	it('tenantApi.exportTenant calls POST export route', async () => {
		await tenantApi.exportTenant('tnt-1');
		expect(api.post).toHaveBeenCalledWith('/api/v3/tenant/tenants/tnt-1/export');
	});

	it('multipersonApi.setSyncMode calls PUT with query args', async () => {
		await multipersonApi.setSyncMode('room-1', 'democratic', 'user-1');
		expect(api.put).toHaveBeenCalledWith(
			'/api/v2/multiperson/rooms/room-1/sync-mode?sync_mode=democratic&user_id=user-1'
		);
	});

	it('multipersonApi.updateBiometrics posts participant payload', async () => {
		await multipersonApi.updateBiometrics('room-1', 'user-1', { coherence: 0.9 });
		expect(api.post).toHaveBeenCalledWith(
			'/api/v2/multiperson/rooms/room-1/biometrics?user_id=user-1',
			{ coherence: 0.9 }
		);
	});

	it('monitorApi.startSession posts monitor session data', async () => {
		await monitorApi.startSession({ user_id: 'user-1', sources: ['manual'] });
		expect(api.post).toHaveBeenCalledWith('/api/v2/monitor/session/start', {
			user_id: 'user-1',
			sources: ['manual']
		});
	});

	it('monitorApi.acknowledgeAlert targets the compat acknowledge route', async () => {
		await monitorApi.acknowledgeAlert('session-1', 'alert-9');
		expect(api.post).toHaveBeenCalledWith('/api/v2/monitor/session/session-1/alert/alert-9/acknowledge');
	});

	it('breathPacerApi.startSession appends user_id when present', async () => {
		await breathPacerApi.startSession({ pattern_id: 'coherence', duration_minutes: 6 }, 'user-2');
		expect(api.post).toHaveBeenCalledWith(
			'/api/v2/breath-pacer/session/start?user_id=user-2',
			{ pattern_id: 'coherence', duration_minutes: 6 }
		);
	});

	it('breathPacerApi.recommend encodes goal and optional user', async () => {
		await breathPacerApi.recommend('stress relief', 'user-2');
		expect(api.get).toHaveBeenCalledWith(
			'/api/v2/breath-pacer/recommend?goal=stress%20relief&user_id=user-2'
		);
	});

	it('breathPacerApi.setUserResonance sends the frequency as query string', async () => {
		await breathPacerApi.setUserResonance('user-2', 0.095);
		expect(api.post).toHaveBeenCalledWith(
			'/api/v2/breath-pacer/resonance/user/user-2?frequency_hz=0.095'
		);
	});

	it('mobilePwaApi.manifest calls the compat manifest route', async () => {
		await mobilePwaApi.manifest();
		expect(api.get).toHaveBeenCalledWith('/api/v3/mobile-pwa/manifest.json');
	});

	it('mobilePwaApi.quickSessions calls the quick-session route', async () => {
		await mobilePwaApi.quickSessions();
		expect(api.get).toHaveBeenCalledWith('/api/v3/mobile-pwa/quick-session');
	});

	it('mobilePwaApi.registerDevice posts device registration payload', async () => {
		await mobilePwaApi.registerDevice('device-1', 'android', 'push-123');
		expect(api.post).toHaveBeenCalledWith('/api/v3/mobile-pwa/register-device', {
			device_id: 'device-1',
			platform: 'android',
			push_token: 'push-123'
		});
	});
});
