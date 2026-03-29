// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API Endpoints
import { api, fetchBlob } from './client';
import type {
	AuthTokens,
	User,
	Protocol,
	BrainwaveBand,
	Session,
	EVSSnapshot,
	EVSSessionSummary,
	EntrainmentSnapshot,
	AudioParams,
	SCPNState,
	SCPNAudioMapping,
	HealthResponse
} from '$lib/types/api';

export const healthApi = {
	check: () => api.get<HealthResponse>('/health')
};

export const authApi = {
	register: (email: string, password: string, display_name: string) =>
		api.post<AuthTokens>('/api/v1/auth/register', { email, password, display_name }),
	login: (email: string, password: string) =>
		api.post<AuthTokens>('/api/v1/auth/login', { email, password }),
	me: () => api.get<User>('/api/v1/auth/me'),
	updatePreferences: (prefs: Record<string, unknown>) =>
		api.patch<{ preferences: Record<string, unknown> }>('/api/v1/auth/preferences', {
			preferences: prefs
		})
};

export const entrainmentApi = {
	protocols: () =>
		api
			.get<{ protocols: Protocol[] }>('/api/v1/entrainment/protocols')
			.then((r) => r.protocols),
	bands: () =>
		api.get<{ bands: BrainwaveBand[] }>('/api/v1/entrainment/bands').then((r) => r.bands),
	start: (protocol_id: string, session_id = 'default') =>
		api.post<EntrainmentSnapshot>('/api/v1/entrainment/start', { protocol_id, session_id }),
	tick: (dt_s: number, session_id = 'default') =>
		api.post<EntrainmentSnapshot>('/api/v1/entrainment/tick', { session_id, dt_s }),
	snapshot: (session_id = 'default') =>
		api.get<EntrainmentSnapshot>(`/api/v1/entrainment/snapshot/${session_id}`),
	pause: (session_id = 'default') =>
		api.post<void>(`/api/v1/entrainment/pause/${session_id}`),
	resume: (session_id = 'default') =>
		api.post<void>(`/api/v1/entrainment/resume/${session_id}`),
	stop: (session_id = 'default') =>
		api.post<void>(`/api/v1/entrainment/stop/${session_id}`)
};

export const evsApi = {
	setTarget: (hz: number) => api.post<void>('/api/v1/evs/target', { hz }),
	baselineStart: () => api.post<void>('/api/v1/evs/baseline/start'),
	baselineFinalize: () => api.post<Record<string, number>>('/api/v1/evs/baseline/finalize'),
	snapshot: () => api.get<EVSSnapshot>('/api/v1/evs/snapshot'),
	history: (n: number) => api.get<EVSSnapshot[]>(`/api/v1/evs/history?n=${n}`),
	sessionStart: () => api.post<void>('/api/v1/evs/session/start'),
	sessionStop: () => api.post<EVSSessionSummary>('/api/v1/evs/session/stop')
};

export const sessionsApi = {
	list: (limit = 20) => api.get<Session[]>(`/api/v1/sessions?limit=${limit}`),
	get: (id: string) => api.get<Session>(`/api/v1/sessions/${id}`),
	create: (protocol_id: string, state: Record<string, unknown> = {}) =>
		api.post<Session>('/api/v1/sessions', { protocol_id, state }),
	update: (id: string, data: Partial<Session>) =>
		api.patch<Session>(`/api/v1/sessions/${id}`, data),
	delete: (id: string) => api.delete<void>(`/api/v1/sessions/${id}`)
};

export const audioApi = {
	binaural: (params: AudioParams) => fetchBlob('/api/v1/audio/binaural', params)
};

export const scpnApi = {
	init: () => api.post<void>('/api/v1/scpn/init'),
	step: (n: number) => api.post<SCPNState>('/api/v1/scpn/step', { n_steps: n }),
	state: () => api.get<SCPNState>('/api/v1/scpn/state'),
	audio: () => api.get<SCPNAudioMapping>('/api/v1/scpn/audio')
};

export const onboardingApi = {
	goals: () =>
		api.get<{ goals: Record<string, unknown> }>('/api/v1/onboarding/goals').then((r) => r.goals),
	contraindications: () =>
		api
			.get<{ contraindications: string[] }>('/api/v1/onboarding/contraindications')
			.then((r) => r.contraindications),
	experienceLevels: () =>
		api.get<{ levels: string[] }>('/api/v1/onboarding/experience-levels').then((r) => r.levels),
	process: (data: {
		user_id: string;
		goals: string[];
		experience: string;
		contraindications: string[];
		uses_headphones: boolean;
		accepts_terms: boolean;
		age: number | null;
	}) => api.post<Record<string, unknown>>('/api/v1/onboarding/process', data)
};

export const membershipApi = {
	tiers: () =>
		api.get<{ tiers: Record<string, unknown> }>('/api/v1/membership/tiers').then((r) => r.tiers),
	limits: (tier: string) =>
		api.get<Record<string, unknown>>(`/api/v1/membership/limits/${tier}`),
	checkFeature: (feature: string, tier = 'FREE') =>
		api.get<{ allowed: boolean }>(`/api/v1/membership/check/feature/${feature}?tier=${tier}`),
	gates: () =>
		api.get<{ gates: Record<string, unknown> }>('/api/v1/membership/gates').then((r) => r.gates)
};

export const billingApi = {
	createCheckout: (user_id: string, tier: string, interval = 'monthly') =>
		api.post<{ session_id: string; url: string; amount_cents: number }>(
			'/api/v1/billing/checkout/session',
			{ user_id, tier, interval }
		),
	completeCheckout: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/billing/checkout/complete/${sessionId}`),
	getSubscription: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/billing/subscription/${userId}`),
	cancelSubscription: (userId: string) =>
		api.post<{ ok: boolean }>('/api/v1/billing/subscription/cancel', { user_id: userId }),
	getTier: (userId: string) =>
		api.get<{ tier: string }>(`/api/v1/billing/tier/${userId}`),
	getInvoices: (userId: string, limit = 20) =>
		api.get<{ invoices: Record<string, unknown>[] }>(`/api/v1/billing/invoices/${userId}?limit=${limit}`)
			.then((r) => r.invoices),
	getMode: () => api.get<{ live: boolean; mode: string }>('/api/v1/billing/mode')
};

export const biometricsApi = {
	addHrv: (rr_ms: number) =>
		api.post<{ buffer_len: number }>('/api/v1/biometrics/hrv/add', { rr_ms }),
	analyzeHrv: () => api.get<Record<string, unknown>>('/api/v1/biometrics/hrv/analyze'),
	eegBandPowers: (signal: number[]) =>
		api.post<Record<string, number>>('/api/v1/biometrics/eeg/band_powers', { signal }),
	eegPeakFrequency: (signal: number[]) =>
		api.post<{ peak_hz: number }>('/api/v1/biometrics/eeg/peak_frequency', { signal })
};
