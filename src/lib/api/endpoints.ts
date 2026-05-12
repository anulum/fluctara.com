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
	ProtocolTemplate,
	ProtocolTemplateAudioRequest,
	ProtocolTemplateCategory,
	ProtocolTemplateSession,
	BrainwaveBand,
	Session,
	EVSSnapshot,
	EVSSessionSummary,
	EntrainmentSnapshot,
	AudioParams,
	IsochronicParams,
	NoiseParams,
	MixParams,
	SCPNState,
	SCPNAudioMapping,
	SCPNInitParams,
	HealthResponse,
	RecordingSample,
	SessionRecording,
	RecordingSummary,
	ChaosParams, BinauralChaosParams, GenerativeParams, KnowledgeResult, KnowledgeSyncResponse, XRMappingResponse, HapticPatternResponse, NodeMappingResponse, LocalUpdate, FederatedResponse,
} from '$lib/types/api';

function withQuery(
	path: string,
	params: Record<string, string | number | boolean | null | undefined>
): string {
	const query = new URLSearchParams();
	for (const [key, value] of Object.entries(params)) {
		if (value === undefined || value === null || value === '') continue;
		query.set(key, String(value));
	}
	const suffix = query.toString();
	return suffix ? `${path}?${suffix}` : path;
}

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
	sessionStart: (hz: number) => api.post<void>('/api/v1/evs/session/start', { hz }),
	sessionStop: () => api.post<EVSSessionSummary>('/api/v1/evs/session/stop')
};

export const sessionsApi = {
	list: (limit = 20) => api.get<Session[]>(`/api/v1/sessions?limit=${limit}`),
	get: (id: string) => api.get<Session>(`/api/v1/sessions/${id}`),
	create: (protocol_id: string, state: Record<string, unknown> = {}) =>
		api.post<Session>('/api/v1/sessions', { protocol_id, state }),
	update: (id: string, data: Partial<Session>) =>
		api.patch<Session>(`/api/v1/sessions/${id}`, data),
	delete: (id: string) => api.delete<void>(`/api/v1/sessions/${id}`),
	addRecording: (id: string, samples: RecordingSample[]) =>
		api.post<{ session_id: string; samples_added: number }>(
			`/api/v1/sessions/${id}/recording`, { samples }
		),
	getRecording: (id: string) =>
		api.get<SessionRecording>(`/api/v1/sessions/${id}/recording`),
	recordingSummary: (id: string) =>
		api.get<RecordingSummary>(`/api/v1/sessions/${id}/recording/summary`),
	deleteRecording: (id: string) =>
		api.delete<{ samples_deleted: number }>(`/api/v1/sessions/${id}/recording`)
};

export const audioApi = {
	binaural: (params: AudioParams) => fetchBlob('/api/v1/audio/binaural', params),
	isochronic: (params: IsochronicParams) => fetchBlob('/api/v1/audio/isochronic', params),
	noise: (params: NoiseParams) => fetchBlob('/api/v1/audio/noise', params),
	mix: (params: MixParams) => fetchBlob('/api/v1/audio/mix', params),
	multichannel: (params: MixParams) => fetchBlob('/api/v1/audio/multichannel', params),
	chaos: (params: ChaosParams) => fetchBlob('/api/v1/audio/chaos', params),
	binauralChaos: (params: BinauralChaosParams) => fetchBlob('/api/v1/audio/binaural/chaos', params),
	isochronicChaos: (params: Record<string, unknown>) => fetchBlob('/api/v1/audio/isochronic/chaos', params),
	generative: (params: GenerativeParams) => fetchBlob('/api/v1/audio/generative', params),

};

export const scpnApi = {
	init: (params: SCPNInitParams = {}) =>
		api.post<void>(withQuery('/api/v1/scpn/init', {
			dt: params.dt,
			field_pressure: params.field_pressure,
			noise_amplitude: params.noise_amplitude
		})),
	step: (n: number) => api.post<SCPNState>(withQuery('/api/v1/scpn/step', { n_steps: n })),
	state: () => api.get<SCPNState>('/api/v1/scpn/state'),
	audio: () => api.get<SCPNAudioMapping>('/api/v1/scpn/audio'),
	knowledgeSearch: (query: string) => api.get<KnowledgeResult>(`/api/v1/scpn/knowledge/search?query=${encodeURIComponent(query)}`),
	knowledgeSync: (path?: string) => api.post<KnowledgeSyncResponse>('/api/v1/scpn/knowledge/sync', { path }),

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
		api.post<{ peak_hz: number }>('/api/v1/biometrics/eeg/peak_frequency', { signal }),
	artifactCheck: (signal: number[]) =>
		api.post<{ artifact_type: string }>('/api/v1/biometrics/eeg/artifact_check', { signal }),
	coherence: (eeg: number[], rr_intervals: number[]) =>
		api.post<Record<string, number>>('/api/v1/biometrics/coherence', { eeg, rr_intervals }),
	loopStart: (rules: Record<string, unknown>[]) =>
		api.post<Record<string, unknown>>('/api/v1/biometrics/loop/start', { rules }),
	loopStop: () => api.post<void>('/api/v1/biometrics/loop/stop'),
	loopState: () => api.get<Record<string, unknown>>('/api/v1/biometrics/loop/state'),
	loopAdapt: (metrics: Record<string, number>) =>
		api.post<Record<string, unknown>>('/api/v1/biometrics/loop/adapt', { metrics })
};

export const protocolsApi = {
	types: () => api.get<{ types: string[] }>('/api/v1/protocols/types').then((r) => r.types),
	info: (protocolType: string) =>
		api.get<Record<string, unknown>>(`/api/v1/protocols/info/${protocolType}`),
	gamma: (params: Record<string, unknown>) =>
		fetchBlob('/api/v1/protocols/gamma/generate', params),
	vagus: (params: Record<string, unknown>) =>
		fetchBlob('/api/v1/protocols/vagus/generate', params),
	hrv: (params: Record<string, unknown>) =>
		fetchBlob('/api/v1/protocols/hrv/generate', params),
	tinnitus: (params: Record<string, unknown>) =>
		fetchBlob('/api/v1/protocols/tinnitus/generate', params),
	iafEstimate: (age: number) =>
		api.post<{ iaf_hz: number }>('/api/v1/protocols/iaf/estimate', { age }),
	sessionsStart: (protocolType: string, config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/protocols/sessions/start', {
			protocol_type: protocolType, ...config
		}),
	sessionsStop: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/protocols/sessions/${sessionId}/stop`),
	sessionsList: () =>
		api.get<Record<string, unknown>[]>('/api/v1/protocols/sessions'),
	templateList: () =>
		api
			.get<{ protocols: ProtocolTemplate[] }>('/api/v1/protocols/templates')
			.then((r) => r.protocols),
	templateCategories: () =>
		api
			.get<{ categories: ProtocolTemplateCategory[] }>('/api/v1/protocols/templates/categories')
			.then((r) => r.categories),
	templatePopular: (limit = 10) =>
		api
			.get<{ protocols: ProtocolTemplate[] }>(
				withQuery('/api/v1/protocols/templates/popular', { limit })
			)
			.then((r) => r.protocols),
	templateSearch: (q: string) =>
		api
			.get<{ results: ProtocolTemplate[] }>(
				withQuery('/api/v1/protocols/templates/search', { q })
			)
			.then((r) => r.results),
	templateByCategory: (category: string) =>
		api
			.get<{ protocols: ProtocolTemplate[] }>(
				`/api/v1/protocols/templates/category/${encodeURIComponent(category)}`
			)
			.then((r) => r.protocols),
	templateAudio: (protocolId: string, params: ProtocolTemplateAudioRequest = {}) =>
		fetchBlob(`/api/v1/protocols/templates/${encodeURIComponent(protocolId)}/audio`, params),
	templateSessionStart: (protocolId: string, userId = 'default') =>
		api.post<ProtocolTemplateSession>(
			withQuery(`/api/v1/protocols/templates/${encodeURIComponent(protocolId)}/session/start`, {
				user_id: userId
			})
		),
	templateSession: (sessionId: string) =>
		api.get<ProtocolTemplateSession>(
			`/api/v1/protocols/templates/session/${encodeURIComponent(sessionId)}`
		),
	templateSessionNext: (sessionId: string) =>
		api.post<ProtocolTemplateSession>(
			`/api/v1/protocols/templates/session/${encodeURIComponent(sessionId)}/next`
		),
	templateSessionStop: (sessionId: string) =>
		api.post<ProtocolTemplateSession>(
			`/api/v1/protocols/templates/session/${encodeURIComponent(sessionId)}/stop`
		)
};

export const thetaGammaApi = {
	protocols: () => api.get<Record<string, unknown>>('/api/v1/theta-gamma/protocols'),
	protocol: (target: string) =>
		api.get<Record<string, unknown>>(
			`/api/v1/theta-gamma/protocols/${encodeURIComponent(target)}`
		),
	personalize: (target: string, iafHz: number) =>
		api.post<Record<string, unknown>>('/api/v1/theta-gamma/personalize', {
			target,
			iaf_hz: iafHz
		}),
	startSession: (target: string, iafHz: number) =>
		api.post<Record<string, unknown>>('/api/v1/theta-gamma/session/start', {
			target,
			iaf_hz: iafHz
		}),
	sessionState: (sessionId: string, elapsedSeconds: number) =>
		api.post<Record<string, unknown>>('/api/v1/theta-gamma/session/state', {
			session_id: sessionId,
			elapsed_seconds: elapsedSeconds
		}),
	adjustSession: (sessionId: string, delta: number) =>
		api.post<Record<string, unknown>>('/api/v1/theta-gamma/session/adjust', {
			session_id: sessionId,
			delta
		}),
	endSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/theta-gamma/session/${encodeURIComponent(sessionId)}/end`),
	couplingModes: () => api.get<Record<string, unknown>>('/api/v1/theta-gamma/coupling-modes'),
	cognitiveTargets: () => api.get<Record<string, unknown>>('/api/v1/theta-gamma/cognitive-targets'),
	calculateGamma: (thetaFreq: number, items: number) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/theta-gamma/calculate-gamma', {
				theta_freq: thetaFreq,
				items
			})
		)
};

export const devicesApi = {
	catalog: () =>
		api.get<{ devices: Record<string, unknown>[] }>('/api/v1/devices/catalog')
			.then((r) => r.devices),
	connect: (deviceType: string, config?: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/devices/connect', {
			device_type: deviceType, ...config
		}),
	disconnect: (deviceId: string) =>
		api.post<void>('/api/v1/devices/disconnect', { device_id: deviceId }),
	status: () => api.get<Record<string, unknown>[]>('/api/v1/devices/status'),
	data: () => api.get<Record<string, unknown>>('/api/v1/devices/data')
};

export const devicesCompatApi = {
	scan: () =>
		api.post<{ found: Record<string, unknown>[] }>('/api/v1/devices/scan').then((r) => r.found),
	list: () =>
		api.get<{ devices: Record<string, unknown>[] }>('/api/v1/devices').then((r) => r.devices),
	dashboard: () => api.get<Record<string, unknown>>('/api/v1/devices/dashboard'),
	allHealth: () =>
		api.get<{ devices: Record<string, unknown>[] }>('/api/v1/devices/health').then((r) => r.devices),
	deviceData: (deviceId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/devices/${deviceId}/data`),
	aggregatedData: () => api.get<Record<string, unknown>>('/api/v1/devices/data/aggregated'),
	connectDiscovered: (deviceId: string, userId = 'default') =>
		api.post<Record<string, unknown>>(`/api/v1/devices/${deviceId}/connect`, { user_id: userId }),
	disconnectDiscovered: (deviceId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/devices/${deviceId}/disconnect`),
	startDeviceStream: (deviceId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/devices/${deviceId}/stream/start`),
	stopDeviceStream: (deviceId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/devices/${deviceId}/stream/stop`),
	available: () => api.get<Record<string, unknown>>('/api/v3/devices/available'),
	eegSupported: () =>
		api.get<{ devices: Record<string, unknown>[] }>('/api/v3/devices/eeg/supported').then((r) => r.devices),
	bleScan: () =>
		api.get<{ devices: Record<string, unknown>[] }>('/api/v3/devices/ble/scan').then((r) => r.devices),
	eegConnect: (deviceName: string, port?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/eeg/connect', {
			device_name: deviceName,
			...(port ? { port } : {})
		}),
	bleConnect: (address: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/ble/connect', { address }),
	eegDisconnect: (deviceId?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/eeg/disconnect', deviceId ? { device_id: deviceId } : {}),
	bleDisconnect: (deviceId?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/ble/disconnect', deviceId ? { device_id: deviceId } : {}),
	disconnectAll: () => api.post<Record<string, unknown>>('/api/v3/devices/disconnect-all'),
	startStream: (deviceId?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/stream/start', deviceId ? { device_id: deviceId } : {}),
	stopStream: (deviceId?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/stream/stop', deviceId ? { device_id: deviceId } : {}),
	currentData: () => api.get<Record<string, unknown>>('/api/v3/devices/data/current'),
	eegData: () => api.get<Record<string, unknown>>('/api/v3/devices/data/eeg'),
	hrvData: () => api.get<Record<string, unknown>>('/api/v3/devices/data/hrv'),
	heartRateData: () => api.get<Record<string, unknown>>('/api/v3/devices/data/heart-rate'),
	status: () => api.get<Record<string, unknown>>('/api/v3/devices/status'),
	calibrate: (durationSeconds = 60, deviceId?: string) =>
		api.post<Record<string, unknown>>('/api/v3/devices/calibrate', {
			duration_seconds: durationSeconds,
			...(deviceId ? { device_id: deviceId } : {})
		}),
	librariesStatus: () => api.get<Record<string, unknown>>('/api/v3/devices/libraries/status'),
	serialPorts: () =>
		api.get<{ ports: Record<string, unknown>[] }>('/api/v3/devices/serial-ports').then((r) => r.ports)
};

export const analyticsApi = {
	recordSession: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/analytics/sessions/record', data),
	metrics: (userId: string, timeRange = 'week') =>
		api.get<Record<string, unknown>>(
			`/api/v1/analytics/metrics/${userId}?time_range=${timeRange}`
		),
	history: (userId: string, limit = 20) =>
		api.get<Record<string, unknown>[]>(`/api/v1/analytics/history/${userId}?limit=${limit}`),
	trends: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/analytics/trends/${userId}`),
	createGoal: (userId: string, goalType: string, targetValue: number, targetDays: number) =>
		api.post<Record<string, unknown>>('/api/v1/analytics/goals', {
			user_id: userId, goal_type: goalType, target_value: targetValue, target_days: targetDays
		}),
	goals: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/analytics/goals/${userId}`),
	updateGoal: (userId: string, goalId: string, progress: number) =>
		api.patch<Record<string, unknown>>(
			`/api/v1/analytics/goals/${userId}/${goalId}`, { progress }
		),
	insights: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/analytics/insights/${userId}`),
	dismissInsight: (userId: string, insightId: string) =>
		api.post<void>(`/api/v1/analytics/insights/${userId}/${insightId}/dismiss`)
};

export const intelligenceApi = {
	recommend: () =>
		api.get<Record<string, unknown>[]>('/api/v1/intelligence/recommend'),
	sessionInsights: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/intelligence/insights/${sessionId}`),
	optimize: (userId: string, goal: string) =>
		api.post<Record<string, unknown>>('/api/v1/intelligence/optimize', { user_id: userId, goal }),
	adaptRealtime: (userId: string, biometricState: Record<string, number>) =>
		api.post<Record<string, unknown>>('/api/v1/intelligence/optimize/adapt', {
			user_id: userId, biometric_state: biometricState
		}),
	recordOutcome: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/intelligence/optimize/outcome', data),
	effectiveness: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/intelligence/effectiveness', data),
	monitorStart: (sessionId: string, config: Record<string, unknown>) =>
		api.post<void>('/api/v1/intelligence/monitor/start', { session_id: sessionId, ...config }),
	monitorSample: (sessionId: string, metrics: Record<string, number>) =>
		api.post<void>('/api/v1/intelligence/monitor/sample', { session_id: sessionId, metrics }),
	monitorTrends: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/intelligence/monitor/trends/${sessionId}`),
	monitorState: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/intelligence/monitor/state/${sessionId}`),
	monitorStop: (sessionId: string) =>
		api.post<void>(`/api/v1/intelligence/monitor/stop/${sessionId}`)
};

export const naturalLanguageApi = {
	process: (text: string) =>
		api.post<Record<string, unknown>>('/api/v2/nlp/process', { text })
};

export const discoveryApi = {
	insights: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/discovery/insights/${userId}`),
	readiness: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/discovery/readiness', data),
	doseAdd: (userId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(`/api/v1/discovery/dose/${userId}`, data),
	doseGet: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/discovery/dose/${userId}`),
	doseOptimalTiming: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/discovery/dose/${userId}/optimal-timing`),
	reproducibility: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/discovery/reproducibility', data),
	polyvagal: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/discovery/polyvagal', data),
	washoutPeak: (userId: string, data: Record<string, unknown>) =>
		api.post<void>(`/api/v1/discovery/washout/${userId}/peak`, data),
	washoutBaseline: (userId: string, data: Record<string, unknown>) =>
		api.post<void>(`/api/v1/discovery/washout/${userId}/baseline`, data),
	washoutRemaining: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/discovery/washout/${userId}/remaining`)
};

export const wellnessApi = {
	record: (userId: string, metric: string, value: number, source = 'manual') =>
		api.post<void>('/api/v1/wellnessai/data/record', {
			user_id: userId, metric, value, source
		}),
	batchRecord: (data: Record<string, unknown>[]) =>
		api.post<void>('/api/v1/wellnessai/data/batch', { records: data }),
	dataHistory: (userId: string, metric?: string) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/wellnessai/data/${userId}/history${metric ? `?metric=${metric}` : ''}`
		),
	predict: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/predict', data),
	trajectory: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/predict/trajectory', data),
	predictTypes: () =>
		api.get<string[]>('/api/v1/wellnessai/predict/types'),
	riskAssess: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/risk/assess', data),
	riskTypes: () =>
		api.get<string[]>('/api/v1/wellnessai/risk/types'),
	riskMonitor: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/risk/monitor', data),
	recommendations: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>[]>('/api/v1/wellnessai/recommendations', data),
	recommendationGoals: () =>
		api.get<string[]>('/api/v1/wellnessai/recommendations/goals'),
	interventions: () =>
		api.get<Record<string, unknown>[]>('/api/v1/wellnessai/recommendations/interventions'),
	trends: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/trends', data),
	patterns: (userId: string, metric: string) =>
		api.get<Record<string, unknown>>(`/api/v1/wellnessai/patterns/${userId}/${metric}`),
	dailyInsights: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/wellnessai/insights/daily', data),
	insightsSummary: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/wellnessai/insights/${userId}/summary`),
	dashboard: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/wellnessai/dashboard/${userId}`)
};

export const notificationsApi = {
	templates: () =>
		api.get<Record<string, unknown>[]>('/api/v1/notifications/templates'),
	send: (userId: string, templateId: string, context: Record<string, unknown> = {}) =>
		api.post<Record<string, unknown>>('/api/v1/notifications/send', {
			user_id: userId, template_id: templateId, context
		}),
	list: (userId: string, limit = 20) =>
		api.get<Record<string, unknown>[]>(`/api/v1/notifications/${userId}?limit=${limit}`),
	unreadCount: (userId: string) =>
		api.get<{ count: number }>(`/api/v1/notifications/${userId}/unread_count`),
	markRead: (notificationId: string) =>
		api.post<void>(`/api/v1/notifications/${notificationId}/read`),
	markAllRead: (userId: string) =>
		api.post<void>(`/api/v1/notifications/${userId}/read_all`),
	dismiss: (notificationId: string) =>
		api.post<void>(`/api/v1/notifications/${notificationId}/dismiss`),
	userNotifications: (userId: string, status?: string, limit = 50) =>
		api.get<Record<string, unknown>[]>(
			withQuery(`/api/v3/notifications/user/${userId}`, { status, limit })
		),
	userStats: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/notifications/user/${userId}/stats`),
	digest: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v3/notifications/user/${userId}/digest`),
	preferences: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/notifications/preferences/${userId}`),
	setPreferences: (userId: string, payload: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v3/notifications/preferences', {
			user_id: userId,
			...payload
		}),
	rules: (ownerId?: string, status?: string) =>
		api.get<Record<string, unknown>[]>(
			withQuery('/api/v3/notifications/rules', { owner_id: ownerId, status })
		),
	rule: (ruleId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/notifications/rules/${ruleId}`),
	createRule: (payload: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v3/notifications/rules', payload),
	pauseRule: (ruleId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/notifications/rules/${ruleId}/pause`),
	resumeRule: (ruleId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/notifications/rules/${ruleId}/resume`),
	evaluateRule: (ruleId: string, metricValues: Record<string, number>) =>
		api.post<Record<string, unknown>>(`/api/v3/notifications/rules/${ruleId}/evaluate`, {
			metric_values: metricValues
		}),
	escalation: () =>
		api.get<Record<string, unknown>[]>('/api/v3/notifications/escalation'),
	createEscalation: (name: string, steps: Record<string, unknown>[]) =>
		api.post<Record<string, unknown>>('/api/v3/notifications/escalation', { name, steps })
};

export const therapyApi = {
	startSession: (framework: string) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/session/start', { framework }),
	sendMessage: (sessionId: string, message: string) =>
		api.post<Record<string, unknown>>(
			`/api/v1/therapy/session/${sessionId}/message`, { message }
		),
	endSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/therapy/session/${sessionId}/end`),
	getSession: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/session/${sessionId}`),
	analyseText: (text: string) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/analyze/text', { text }),
	exercises: (framework?: string) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/therapy/exercises${framework ? `?framework=${framework}` : ''}`
		),
	exerciseCategories: () =>
		api.get<string[]>('/api/v1/therapy/exercises/categories'),
	exercise: (exerciseId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/exercises/${exerciseId}`),
	assessments: () =>
		api.get<Record<string, unknown>[]>('/api/v1/therapy/assessments'),
	assessment: (measureId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/assessments/${measureId}`),
	scoreAssessment: (measureId: string, answers: number[]) =>
		api.post<Record<string, unknown>>(
			`/api/v1/therapy/assessments/${measureId}/score`, { answers }
		),
	moodEntry: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/therapy/mood/entry', data),
	moodHistory: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/therapy/mood/entries/${userId}`),
	moodSummary: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/mood/summary/${userId}`),
	frameworks: () => api.get<string[]>('/api/v1/therapy/frameworks'),
	crisisResources: () =>
		api.get<Record<string, unknown>[]>('/api/v1/therapy/crisis-resources'),
	profile: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/profile/${userId}`),
	updateProfile: (userId: string, data: Record<string, unknown>) =>
		api.patch<void>(`/api/v1/therapy/profile/${userId}`, data),
	recommend: (userId: string, emotionalState: string, framework: string) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/interventions/recommend', {
			user_id: userId, emotional_state: emotionalState, framework
		}),
	affirmation: (category: string, context?: string) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/content/affirmation', { category, context }),
	journalingPrompt: (category: string) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/content/journaling', { category }),
	meditationScript: (theme: string, durationMinutes: number) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/content/meditation', {
			theme, duration_minutes: durationMinutes
		}),
	cognitiveReframe: (thought: string, distortions: string[]) =>
		api.post<Record<string, unknown>>('/api/v1/therapy/content/reframe', { thought, distortions }),
	assessmentProgress: (measureId: string, userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/therapy/assessments/${measureId}/progress/${userId}`)
};

export const communityApi = {
	createProfile: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/community/profiles', data),
	getProfile: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/community/profiles/${userId}`),
	updateProfile: (userId: string, data: Record<string, unknown>) =>
		api.patch<void>(`/api/v1/community/profiles/${userId}`, data),
	follow: (userId: string, targetId: string) =>
		api.post<void>('/api/v1/community/profiles/follow', {
			user_id: userId, target_id: targetId
		}),
	unfollow: (userId: string, targetId: string) =>
		api.post<void>('/api/v1/community/profiles/unfollow', {
			user_id: userId, target_id: targetId
		}),
	experts: () => api.get<Record<string, unknown>[]>('/api/v1/community/experts'),
	shareProtocol: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/community/marketplace/share', data),
	browseProtocols: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>[]>('/api/v1/community/marketplace/browse', params),
	getSharedProtocol: (protocolId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/community/marketplace/${protocolId}`),
	downloadProtocol: (protocolId: string, userId: string) =>
		api.post<void>(`/api/v1/community/marketplace/${protocolId}/download`, { user_id: userId }),
	likeProtocol: (protocolId: string, userId: string) =>
		api.post<void>(`/api/v1/community/marketplace/${protocolId}/like`, { user_id: userId }),
	rateProtocol: (protocolId: string, userId: string, stars: number) =>
		api.post<void>(`/api/v1/community/marketplace/${protocolId}/rate`, {
			user_id: userId, stars
		}),
	activeSessions: () =>
		api.get<Record<string, unknown>[]>('/api/v1/community/sessions/active'),
	challenges: () =>
		api.get<Record<string, unknown>[]>('/api/v1/community/challenges/active'),
	joinChallenge: (challengeId: string, userId: string) =>
		api.post<void>(`/api/v1/community/challenges/${challengeId}/join`, { user_id: userId })
};

export const collabMsgApi = {
	status: () => api.get<Record<string, unknown>>('/api/v3/collab-msg/status'),
	createChannel: (
		name: string,
		channelType: string,
		createdBy: string,
		description = '',
		members?: string[]
	) =>
		api.post<Record<string, unknown>>('/api/v3/collab-msg/channels', {
			name,
			channel_type: channelType,
			created_by: createdBy,
			description,
			members
		}),
	channels: (channelType?: string, memberId?: string, includeArchived = false) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v3/collab-msg/channels', {
				channel_type: channelType,
				member_id: memberId,
				include_archived: includeArchived
			})
		),
	channel: (channelId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}`),
	join: (channelId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/channels/${channelId}/join`, { user_id: userId })
		),
	leave: (channelId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/channels/${channelId}/leave`, { user_id: userId })
		),
	archive: (channelId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/archive`),
	dm: (userA: string, userB: string) =>
		api.post<Record<string, unknown>>('/api/v3/collab-msg/dm', {
			user_a: userA,
			user_b: userB
		}),
	sendMessage: (
		channelId: string,
		senderId: string,
		content: string,
		messageType = 'text',
		replyTo?: string
	) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/messages`, {
			sender_id: senderId,
			content,
			message_type: messageType,
			reply_to: replyTo
		}),
	messages: (channelId: string, limit = 50, beforeId?: string) =>
		api.get<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/channels/${channelId}/messages`, {
				limit,
				before_id: beforeId
			})
		),
	search: (query: string, channelId?: string) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v3/collab-msg/messages/search', {
				query,
				channel_id: channelId
			})
		),
	editMessage: (messageId: string, senderId: string, content: string) =>
		api.put<Record<string, unknown>>(`/api/v3/collab-msg/messages/${messageId}`, {
			sender_id: senderId,
			content
		}),
	deleteMessage: (messageId: string, senderId: string) =>
		api.delete<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/messages/${messageId}`, {
				sender_id: senderId
			})
		),
	addReaction: (messageId: string, userId: string, emoji: string) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/messages/${messageId}/reactions`, {
			user_id: userId,
			emoji
		}),
	removeReaction: (messageId: string, userId: string, emoji: string) =>
		api.delete<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/messages/${messageId}/reactions`, {
				user_id: userId,
				emoji
			})
		),
	pin: (messageId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/messages/${messageId}/pin`),
	unpin: (messageId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/messages/${messageId}/unpin`),
	pins: (channelId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/pins`),
	setPresence: (userId: string, status: string, statusText = '') =>
		api.post<Record<string, unknown>>('/api/v3/collab-msg/presence', {
			user_id: userId,
			status,
			status_text: statusText
		}),
	presence: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/presence/${userId}`),
	channelPresence: (channelId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/presence`),
	setTyping: (channelId: string, userId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/typing`, {
			user_id: userId
		}),
	clearTyping: (channelId: string, userId: string) =>
		api.delete<Record<string, unknown>>(
			withQuery(`/api/v3/collab-msg/channels/${channelId}/typing`, {
				user_id: userId
			})
		),
	typing: (channelId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/channels/${channelId}/typing`),
	setNotificationPreference: (
		userId: string,
		channelId: string,
		level = 'all',
		mutedUntil?: string
	) =>
		api.post<Record<string, unknown>>('/api/v3/collab-msg/notifications', {
			user_id: userId,
			channel_id: channelId,
			level,
			muted_until: mutedUntil
		}),
	notificationPreferences: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/collab-msg/notifications/${userId}`)
};

export const enterpriseApi = {
	status: () => api.get<Record<string, unknown>>('/api/v3/enterprise/status')
};

export const developerApi = {
	catalogue: () => api.get<Record<string, unknown>>('/api/v3/developer/catalogue'),
	tiers: () => api.get<Record<string, unknown>>('/api/v3/developer/tiers'),
	keys: () =>
		api.get<{ keys: Record<string, unknown>[] }>('/api/v3/developer/keys').then((r) => r.keys),
	createKey: (name: string, tier = 'free') =>
		api.post<Record<string, unknown>>('/api/v3/developer/keys', { name, tier }),
	revokeKey: (keyId: string) =>
		api.post<Record<string, unknown>>('/api/v3/developer/keys/revoke', { key_id: keyId }),
	usage: (keyId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/developer/keys/${keyId}/usage`)
};

export const partnersApi = {
	register: (data: { name: string; email: string; company: string }) =>
		api.post<Record<string, unknown>>('/api/v4/partners', data),
	details: (partnerId: string) =>
		api.get<Record<string, unknown>>(`/api/v4/partners/${partnerId}`),
	updateTier: (partnerId: string, tier: string) =>
		api.patch<Record<string, unknown>>(
			`/api/v4/partners/${partnerId}/tier?tier=${encodeURIComponent(tier)}`
		),
	regenerateKey: (partnerId: string) =>
		api.post<Record<string, unknown>>(`/api/v4/partners/${partnerId}/regenerate-key`),
	configureWebhook: (partnerId: string, url: string, events: string[]) =>
		api.post<Record<string, unknown>>(`/api/v4/partners/${partnerId}/webhooks`, {
			url,
			events
		}),
	webhookHistory: (partnerId: string, limit = 50) =>
		api.get<Record<string, unknown>>(
			`/api/v4/partners/${partnerId}/webhooks/history?limit=${limit}`
		),
	usage: (partnerId: string, days = 30) =>
		api.get<Record<string, unknown>>(`/api/v4/partners/${partnerId}/usage?days=${days}`),
	rateLimit: (partnerId: string) =>
		api.get<Record<string, unknown>>(`/api/v4/partners/${partnerId}/rate-limit`)
};

export const tenantApi = {
	status: () => api.get<Record<string, unknown>>('/api/v3/tenant/status'),
	createTenant: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v3/tenant/tenants', data),
	listTenants: (limit = 50, offset = 0) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants?offset=${offset}&limit=${limit}`),
	getTenant: (tenantId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}`),
	updateTenant: (tenantId: string, data: Record<string, unknown>) =>
		api.put<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}`, data),
	updateBranding: (tenantId: string, data: Record<string, unknown>) =>
		api.put<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/branding`, data),
	getBranding: (tenantId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/branding`),
	addMember: (tenantId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/members`, data),
	listMembers: (tenantId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/members`),
	usage: (tenantId: string, period = 'current_month') =>
		api.get<Record<string, unknown>>(
			`/api/v3/tenant/tenants/${tenantId}/usage?period=${encodeURIComponent(period)}`
		),
	audit: (tenantId: string, limit = 100) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/audit?limit=${limit}`),
	getSettings: (tenantId: string) =>
		api.get<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/settings`),
	updateSettings: (tenantId: string, settings: Record<string, unknown>) =>
		api.put<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/settings`, { settings }),
	addDomain: (tenantId: string, domain: string) =>
		api.post<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/domains`, { domain }),
	exportTenant: (tenantId: string) =>
		api.post<Record<string, unknown>>(`/api/v3/tenant/tenants/${tenantId}/export`)
};

export const multipersonApi = {
	status: () => api.get<Record<string, unknown>>('/api/v2/multiperson/status'),
	createRoom: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v2/multiperson/rooms', data),
	joinRoom: (joinCode: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/join/${encodeURIComponent(joinCode)}`,
			data
		),
	leaveRoom: (roomId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/leave?user_id=${encodeURIComponent(userId)}`
		),
	startSession: (roomId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/start?user_id=${encodeURIComponent(userId)}`
		),
	pauseSession: (roomId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/pause?user_id=${encodeURIComponent(userId)}`
		),
	endSession: (roomId: string, userId: string) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/end?user_id=${encodeURIComponent(userId)}`
		),
	setSyncMode: (roomId: string, syncMode: string, userId: string) =>
		api.put<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/sync-mode?sync_mode=${encodeURIComponent(syncMode)}&user_id=${encodeURIComponent(userId)}`
		),
	updateBiometrics: (roomId: string, userId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(
			`/api/v2/multiperson/rooms/${roomId}/biometrics?user_id=${encodeURIComponent(userId)}`,
			data
		),
	room: (roomId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/multiperson/rooms/${roomId}`),
	coherence: (roomId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/multiperson/rooms/${roomId}/coherence`)
};

export const monitorApi = {
	status: () => api.get<Record<string, unknown>>('/api/v2/monitor/status'),
	startSession: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v2/monitor/session/start', data),
	addSample: (sessionId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(`/api/v2/monitor/session/${sessionId}/sample`, data),
	sessionState: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/monitor/session/${sessionId}/state`),
	stopSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/monitor/session/${sessionId}/stop`),
	setBaseline: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v2/monitor/baseline', data),
	baseline: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/monitor/baseline/${encodeURIComponent(userId)}`),
	calculateBaseline: (userId: string, samples: Record<string, unknown>[]) =>
		api.post<Record<string, unknown>>('/api/v2/monitor/baseline/calculate', { user_id: userId, samples }),
	acknowledgeAlert: (sessionId: string, alertId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/monitor/session/${sessionId}/alert/${alertId}/acknowledge`)
};

export const breathPacerApi = {
	status: () => api.get<Record<string, unknown>>('/api/v2/breath-pacer/status'),
	patterns: () => api.get<Record<string, unknown>>('/api/v2/breath-pacer/patterns'),
	pattern: (patternId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/breath-pacer/patterns/${encodeURIComponent(patternId)}`),
	startSession: (config: Record<string, unknown>, userId?: string) =>
		api.post<Record<string, unknown>>(
			`/api/v2/breath-pacer/session/start${userId ? `?user_id=${encodeURIComponent(userId)}` : ''}`,
			config
		),
	sessionState: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/breath-pacer/session/${sessionId}`),
	updateHrv: (sessionId: string, rrIntervals: number[], heartRate?: number) =>
		api.post<Record<string, unknown>>(`/api/v2/breath-pacer/session/${sessionId}/hrv`, {
			rr_intervals: rrIntervals,
			heart_rate: heartRate
		}),
	pauseSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/breath-pacer/session/${sessionId}/pause`),
	resumeSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/breath-pacer/session/${sessionId}/resume`),
	stopSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/breath-pacer/session/${sessionId}/stop`),
	recommend: (goal: string, userId?: string) =>
		api.get<Record<string, unknown>>(
			`/api/v2/breath-pacer/recommend?goal=${encodeURIComponent(goal)}${userId ? `&user_id=${encodeURIComponent(userId)}` : ''}`
		),
	userResonance: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/breath-pacer/resonance/user/${encodeURIComponent(userId)}`),
	setUserResonance: (userId: string, frequencyHz: number) =>
		api.post<Record<string, unknown>>(
			`/api/v2/breath-pacer/resonance/user/${encodeURIComponent(userId)}?frequency_hz=${encodeURIComponent(String(frequencyHz))}`
		)
};

export const mobilePwaApi = {
	manifest: () => api.get<Record<string, unknown>>('/api/v3/mobile-pwa/manifest.json'),
	config: () => api.get<Record<string, unknown>>('/api/v3/mobile-pwa/config'),
	health: () => api.get<Record<string, unknown>>('/api/v3/mobile-pwa/health'),
	quickSessions: () => api.get<Record<string, unknown>>('/api/v3/mobile-pwa/quick-session'),
	registerDevice: (deviceId: string, platform: string, pushToken?: string) =>
		api.post<Record<string, unknown>>('/api/v3/mobile-pwa/register-device', {
			device_id: deviceId,
			platform,
			push_token: pushToken
		})
};

export const gamificationApi = {
	progress: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/gamification/progress/${userId}`),
	levels: () => api.get<Record<string, unknown>[]>('/api/v1/gamification/levels'),
	achievements: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/gamification/achievements/user/${userId}`),
	allAchievements: () =>
		api.get<Record<string, unknown>[]>('/api/v1/gamification/achievements/all'),
	checkAchievements: (userId: string) =>
		api.post<Record<string, unknown>[]>('/api/v1/gamification/achievements/check', {
			user_id: userId
		}),
	skillTrees: () =>
		api.get<Record<string, unknown>[]>('/api/v1/gamification/skill-trees'),
	skillTree: (tree: string) =>
		api.get<Record<string, unknown>>(`/api/v1/gamification/skill-trees/${tree}`),
	unlockSkill: (nodeId: string, userId: string) =>
		api.post<void>('/api/v1/gamification/skill-trees/unlock', {
			node_id: nodeId, user_id: userId
		}),
	globalLeaderboard: (limit = 20) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/gamification/leaderboard/global?limit=${limit}`
		),
	friendsLeaderboard: (userId: string) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/gamification/leaderboard/friends/${userId}`
		),
	summary: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/gamification/summary/${userId}`)
};

export const sleepApi = {
	startSession: (targetStage: string) =>
		api.post<Record<string, unknown>>('/api/v1/sleep/sessions/start', {
			target_stage: targetStage
		}),
	updateStage: (sessionId: string, stage: string) =>
		api.post<void>(`/api/v1/sleep/sessions/${sessionId}/stage`, { stage }),
	stopSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/sleep/sessions/${sessionId}/stop`),
	sessions: () => api.get<Record<string, unknown>[]>('/api/v1/sleep/sessions'),
	circadianProfile: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/sleep/circadian/${userId}`),
	setCircadian: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/sleep/circadian/profile', data),
	circadianRecommend: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/sleep/circadian/${userId}/recommend`),
	stages: () => api.get<Record<string, unknown>[]>('/api/v1/sleep/stages'),
	dreamStart: (protocol: string) =>
		api.post<Record<string, unknown>>('/api/v1/sleep/dreams/start', { protocol }),
	dreamCue: (sessionId: string, cue: string) =>
		api.post<Record<string, unknown>>(`/api/v1/sleep/dreams/${sessionId}/cue`, { cue }),
	dreamStop: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/sleep/dreams/${sessionId}/stop`),
	dreams: () => api.get<Record<string, unknown>[]>('/api/v1/sleep/dreams')
};

export const researchApi = {
	studies: () => api.get<Record<string, unknown>[]>('/api/v1/research/studies'),
	study: (studyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/research/studies/${studyId}`),
	createStudy: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/research/studies', data),
	exportStudy: (
		studyId: string,
		format = 'json',
		options: { includeDemographics?: boolean; granularity?: string; includeRaw?: boolean } = {}
	) =>
		api.get<Record<string, unknown>>(
			withQuery(`/api/v1/research/studies/${studyId}/export`, {
				format,
				include_demographics: options.includeDemographics,
				granularity: options.granularity,
				include_raw: options.includeRaw
			})
		),
	statistics: (studyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/research/studies/${studyId}/statistics`),
	templates: () => api.get<Record<string, unknown>[]>('/api/v1/research/templates'),
	dashboard: () => api.get<Record<string, unknown>>('/api/v1/research/dashboard')
};

export const researchCollabApi = {
	createDsa: (
		studyId: string,
		title: string,
		parties: string[],
		dataTypes: string[] = [],
		purpose = '',
		expiresAt?: string
	) =>
		api.post<Record<string, unknown>>('/api/v1/researchcollab/dsa', {
			study_id: studyId,
			title,
			parties,
			data_types: dataTypes,
			purpose,
			expires_at: expiresAt
		}),
	dsas: (studyId?: string) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/researchcollab/dsa', { study_id: studyId })
		),
	dsa: (dsaId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/researchcollab/dsa/${dsaId}`),
	activateDsa: (dsaId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/researchcollab/dsa/${dsaId}/activate`),
	revokeDsa: (dsaId: string, actor = 'system') =>
		api.post<Record<string, unknown>>(
			withQuery(`/api/v1/researchcollab/dsa/${dsaId}/revoke`, { actor })
		),
	requestAccess: (dsaId: string, requester: string, justification: string) =>
		api.post<Record<string, unknown>>('/api/v1/researchcollab/access', {
			dsa_id: dsaId,
			requester,
			justification
		}),
	reviewAccess: (requestId: string, approved: boolean, reviewer = 'admin', note = '') =>
		api.post<Record<string, unknown>>(`/api/v1/researchcollab/access/${requestId}/review`, {
			approved,
			reviewer,
			note
		}),
	accessRequests: (dsaId?: string) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/researchcollab/access', { dsa_id: dsaId })
		),
	addComment: (studyId: string, author: string, body: string, parentId?: string) =>
		api.post<Record<string, unknown>>(`/api/v1/researchcollab/studies/${studyId}/comments`, {
			author,
			body,
			parent_id: parentId
		}),
	comments: (studyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/researchcollab/studies/${studyId}/comments`),
	thread: (studyId: string, parentId: string) =>
		api.get<Record<string, unknown>>(
			`/api/v1/researchcollab/studies/${studyId}/comments/${parentId}/thread`
		),
	publishVersion: (
		datasetId: string,
		versionTag: string,
		recordCount = 0,
		sizeBytes = 0,
		contentHash = '',
		publishedBy = ''
	) =>
		api.post<Record<string, unknown>>(`/api/v1/researchcollab/datasets/${datasetId}/versions`, {
			version_tag: versionTag,
			record_count: recordCount,
			size_bytes: sizeBytes,
			content_hash: contentHash,
			published_by: publishedBy
		}),
	versions: (datasetId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/researchcollab/datasets/${datasetId}/versions`),
	version: (datasetId: string, versionTag: string) =>
		api.get<Record<string, unknown>>(
			`/api/v1/researchcollab/datasets/${datasetId}/versions/${versionTag}`
		),
	addSite: (
		studyId: string,
		name: string,
		institution: string,
		piName: string,
		targetEnrollment = 0
	) =>
		api.post<Record<string, unknown>>('/api/v1/researchcollab/sites', {
			study_id: studyId,
			name,
			institution,
			pi_name: piName,
			target_enrollment: targetEnrollment
		}),
	sites: (studyId?: string) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/researchcollab/sites', { study_id: studyId })
		),
	site: (siteId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/researchcollab/sites/${siteId}`),
	updateSiteStatus: (siteId: string, status: string) =>
		api.patch<Record<string, unknown>>(
			withQuery(`/api/v1/researchcollab/sites/${siteId}/status`, { status })
		),
	updateEnrollment: (siteId: string, count: number) =>
		api.patch<Record<string, unknown>>(
			withQuery(`/api/v1/researchcollab/sites/${siteId}/enrollment`, { count })
		),
	activity: (studyId?: string, limit = 50) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/researchcollab/activity', { study_id: studyId, limit })
		)
};

export const advancedAiApi = {
	recommend: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/advancedai/recommend', data),
	coachChat: (message: string, style?: string, biometric_context?: string) =>
		api.post<Record<string, unknown>>('/api/v1/advancedai/coach/chat', { message, style, biometric_context }),
	coachStyles: () => api.get<string[]>('/api/v1/advancedai/coach/styles'),
	learnPatterns: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/advancedai/learn/patterns/${userId}`),
	learnSession: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/advancedai/learn/session', data),
	generateProtocol: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/advancedai/protocol/generate', data),
	biorhythm: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/advancedai/biorhythm/${userId}`),
	setBirthdate: (userId: string, birthdate: string) =>
		api.post<void>('/api/v1/advancedai/biorhythm/set-birthdate', {
			user_id: userId, birthdate
		}),
	biorhythmForecast: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/advancedai/biorhythm/${userId}/forecast`)
};

export const clinicalApi = {
	record: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/clinical/record', data),
	compliance: () => api.get<Record<string, unknown>>('/api/v1/clinical/compliance'),
	outcomes: () => api.get<Record<string, unknown>[]>('/api/v1/clinical/outcomes'),
	fhir: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/clinical/fhir/${sessionId}`),
	insuranceCodes: (serviceType?: string) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/clinicalcert/insurance/codes${serviceType ? `/${serviceType}` : ''}`
		),
	regulatoryChecklist: () =>
		api.get<Record<string, unknown>>('/api/v1/clinicalcert/regulatory/510k/checklist'),
	ceRequirements: () =>
		api.get<Record<string, unknown>>('/api/v1/clinicalcert/regulatory/ce/requirements'),
	complianceGap: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/clinicalcert/regulatory/compliance-gap', data)
};

export const webxrApi = {
	
	mapping: (radius = 2.0, pattern = 'metatron') => api.post<XRMappingResponse>('/api/v1/webxr/mapping', { radius, pattern }),
	status: () => api.get<{ webxr_supported: boolean }>('/api/v1/webxr/status'),
	environments: () =>
		api.get<Record<string, unknown>[]>('/api/v1/webxr/environments'),
	environment: (envId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/webxr/environments/${envId}`),
	visualisations: () =>
		api.get<Record<string, unknown>[]>('/api/v1/webxr/visualizations'),
	rooms: () => api.get<Record<string, unknown>[]>('/api/v1/webxr/rooms'),
	createRoom: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/webxr/rooms', data),
	joinRoom: (roomId: string) =>
		api.post<void>(`/api/v1/webxr/rooms/${roomId}/join`),
	leaveRoom: (roomId: string) =>
		api.post<void>(`/api/v1/webxr/rooms/${roomId}/leave`),
	roomState: (roomId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/webxr/rooms/${roomId}/state`),
	sessions: () => api.get<Record<string, unknown>[]>('/api/v1/webxr/sessions'),
	createSession: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/webxr/sessions', data),
	session: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/webxr/sessions/${sessionId}`),
	endSession: (sessionId: string) =>
		api.post<void>(`/api/v1/webxr/sessions/${sessionId}/end`),
	audioSources: (sessionId: string) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/webxr/sessions/${sessionId}/audio-sources`
		)
};

export const cymaticsApi = {
	types: () => api.get<string[]>('/api/v1/cymatics/types'),
	chladni: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cymatics/chladni', params),
	faraday: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cymatics/faraday', params),
	lissajous: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cymatics/lissajous', params),
	oscilloscope: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cymatics/oscilloscope', params),
	spectrum: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cymatics/spectrum', params),
	scpnLayer: (layer: number) =>
		api.get<Record<string, unknown>>(`/api/v1/cymatics/scpn/${layer}`)
};

export const ssgfApi = {
	state: () => api.get<Record<string, unknown>>('/api/v1/ssgf/state'),
	init: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/ssgf/init', params),
	step: (nSteps: number) =>
		api.post<Record<string, unknown>>('/api/v1/ssgf/step', { n_steps: nSteps }),
	audio: () => api.get<Record<string, unknown>>('/api/v1/ssgf/audio'),
	reset: () => api.post<void>('/api/v1/ssgf/reset')
};

export const evsDashboardApi = {
	baselineStart: () => api.post<void>('/api/v1/evs/baseline/start'),
	baselineSample: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/evs/baseline/sample', data),
	baselineFinalize: () =>
		api.post<Record<string, number>>('/api/v1/evs/baseline/finalize'),
	snapshot: () => api.get<Record<string, unknown>>('/api/v1/evs/snapshot'),
	history: (n: number) =>
		api.get<Record<string, unknown>[]>(`/api/v1/evs/history?n=${n}`),
	sample: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/evs/sample', data),
	samples: () => api.get<Record<string, unknown>[]>('/api/v1/evs/samples'),
	sessionStart: (hz: number) => api.post<void>('/api/v1/evs/session/start', { hz }),
	sessionStop: () =>
		api.post<Record<string, unknown>>('/api/v1/evs/session/stop'),
	reset: () => api.post<void>('/api/v1/evs/reset')
};

export const closedLoopApi = {
	start: (rules: Record<string, unknown>[]) =>
		api.post<Record<string, unknown>>('/api/v1/closedloop/start', { rules }),
	stop: () => api.post<void>('/api/v1/closedloop/stop'),
	status: () => api.get<Record<string, unknown>>('/api/v1/closedloop/status'),
	history: () => api.get<Record<string, unknown>[]>('/api/v1/closedloop/history')
};

export const workflowsApi = {
	list: (category?: string, tags?: string[], includeDetails = false) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v2/workflows', {
				category,
				tags: tags?.length ? tags.join(',') : undefined,
				include_details: includeDetails
			})
		),
	categories: () => api.get<Record<string, unknown>>('/api/v2/workflows/categories'),
	guidanceLevels: () => api.get<Record<string, unknown>>('/api/v2/workflows/guidance-levels'),
	details: (templateId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/workflows/${templateId}`),
	recommend: (timeOfDay?: string, availableMinutes = 20, userState?: string) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v2/workflows/recommend', {
				time_of_day: timeOfDay,
				available_minutes: availableMinutes,
				user_state: userState
			})
		),
	startSession: (
		templateId: string,
		userId: string,
		guidanceLevel?: string,
		customizations?: Record<string, unknown>
	) =>
		api.post<Record<string, unknown>>('/api/v2/workflows/session/start', {
			template_id: templateId,
			user_id: userId,
			guidance_level: guidanceLevel,
			customizations
		}),
	sessionState: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v2/workflows/session/${sessionId}`),
	advanceSession: (sessionId: string, feedback?: string) =>
		api.post<Record<string, unknown>>('/api/v2/workflows/session/advance', {
			session_id: sessionId,
			feedback
		}),
	pauseSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/workflows/session/${sessionId}/pause`),
	resumeSession: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v2/workflows/session/${sessionId}/resume`),
	endSession: (sessionId: string, reason = 'user_ended') =>
		api.delete<Record<string, unknown>>(
			withQuery(`/api/v2/workflows/session/${sessionId}`, { reason })
		)
};

export const closedLoopCompatApi = {
	start: (config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v2/closedloop/start', config),
	stop: () => api.post<Record<string, unknown>>('/api/v2/closedloop/stop'),
	ingest: (sample: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v2/closedloop/ingest', sample),
	status: () => api.get<Record<string, unknown>>('/api/v2/closedloop/status'),
	parameters: () => api.get<Record<string, unknown>>('/api/v2/closedloop/parameters'),
	setAggressiveness: (value: number) =>
		api.post<Record<string, unknown>>(`/api/v2/closedloop/aggressiveness/${value}`),
	adaptationHistory: (limit = 20) =>
		api.get<Record<string, unknown>[]>(`/api/v2/closedloop/history/adaptations?limit=${limit}`),
	signatureHistory: (limit = 60) =>
		api.get<Record<string, unknown>[]>(`/api/v2/closedloop/history/signatures?limit=${limit}`),
	rules: () => api.get<Record<string, unknown>[]>('/api/v2/closedloop/rules')
};

export const fnirsApi = {
	info: () => api.get<Record<string, unknown>>('/api/v1/fnirs/info'),
	deviceList: () => api.get<Record<string, unknown>[]>('/api/v1/fnirs/device/list'),
	deviceSupported: () => api.get<Record<string, unknown>[]>('/api/v1/fnirs/device/supported'),
	connect: (deviceId: string) =>
		api.post<Record<string, unknown>>('/api/v1/fnirs/device/connect', { device_id: deviceId }),
	disconnect: (deviceId: string) =>
		api.post<void>(`/api/v1/fnirs/device/${deviceId}/disconnect`),
	deviceStatus: (deviceId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/fnirs/device/${deviceId}/status`),
	regions: () => api.get<Record<string, unknown>[]>('/api/v1/fnirs/regions'),
	protocols: () => api.get<Record<string, unknown>[]>('/api/v1/fnirs/protocols'),
	protocol: (protocolId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/fnirs/protocols/${protocolId}`),
	analyzeActivation: () => api.get<Record<string, unknown>>('/api/v1/fnirs/analyze/activation'),
	analyzeHemodynamics: () => api.get<Record<string, unknown>>('/api/v1/fnirs/analyze/hemodynamics'),
	analyzeLaterality: () => api.get<Record<string, unknown>>('/api/v1/fnirs/analyze/laterality'),
	signalQuality: () => api.get<Record<string, unknown>>('/api/v1/fnirs/analyze/signal-quality'),
	mappingHeatmap: () => api.get<Record<string, unknown>>('/api/v1/fnirs/mapping/heatmap'),
	mappingActivation: () => api.get<Record<string, unknown>>('/api/v1/fnirs/mapping/activation'),
	sessionStart: (config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/fnirs/session/start', config),
	sessionActive: () => api.get<Record<string, unknown>>('/api/v1/fnirs/session/active'),
	session: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/fnirs/session/${sessionId}`),
	sessionStop: (sessionId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/fnirs/session/${sessionId}/stop`)
};

export const crossmodalApi = {
	patterns: () => api.get<Record<string, unknown>[]>('/api/v1/crossmodal/patterns'),
	pattern: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/crossmodal/pattern', data),
	register: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/crossmodal/register', data),
	state: () => api.get<Record<string, unknown>>('/api/v1/crossmodal/state'),
	tick: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/crossmodal/tick', data),
	update: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/crossmodal/update', data),
	master: () => api.get<Record<string, unknown>>('/api/v1/crossmodal/master'),
	solfeggio: () => api.get<Record<string, unknown>[]>('/api/v1/crossmodal/frequencies/solfeggio'),
	schumann: () => api.get<Record<string, unknown>[]>('/api/v1/crossmodal/frequencies/schumann'),
	golden: () => api.get<Record<string, unknown>[]>('/api/v1/crossmodal/frequencies/golden')
};

export const cosmicApi = {
	positions: () => api.get<Record<string, unknown>>('/api/v1/cosmic/positions'),
	bodies: () => api.get<Record<string, unknown>[]>('/api/v1/cosmic/bodies'),
	body: (name: string) => api.get<Record<string, unknown>>(`/api/v1/cosmic/bodies/${name}`),
	frequencies: () => api.get<Record<string, unknown>[]>('/api/v1/cosmic/frequencies'),
	alignments: () => api.get<Record<string, unknown>[]>('/api/v1/cosmic/alignments'),
	chart: () => api.get<Record<string, unknown>>('/api/v1/cosmic/chart'),
	fixedStars: () => api.get<Record<string, unknown>[]>('/api/v1/cosmic/fixed-stars'),
	pulsarBrainwave: () => api.get<Record<string, unknown>>('/api/v1/cosmic/pulsars/brainwave')
};

export const immersiveApi = {
	journeys: () => api.get<Record<string, unknown>[]>('/api/v1/immersive/journeys'),
	journey: (journeyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/immersive/journeys/${journeyId}`),
	noiseTypes: () => api.get<Record<string, unknown>[]>('/api/v1/immersive/noise/types'),
	noiseGenerate: (params: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/immersive/noise/generate', params),
	coloredNoiseWav: (params: Record<string, unknown>) =>
		fetchBlob('/api/v3/immersive/colored-noise', params),
	sessions: () => api.get<Record<string, unknown>[]>('/api/v1/immersive/sessions'),
	start: (config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/immersive/sessions/start', config),
	stop: (sessionId: string) =>
		api.post<void>(`/api/v1/immersive/sessions/${sessionId}/stop`),
	spatialCompute: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/immersive/spatial/compute', data)
};

export const temporalApi = {
	patterns: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/temporal/patterns/${userId}`),
	rhythms: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/temporal/rhythms/${userId}`),
	optimal: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/temporal/optimal/${userId}`),
	forecast: (userId: string, days: number) =>
		api.get<Record<string, unknown>[]>(
			`/api/v1/temporal/forecast/${userId}?days=${days}`
		)
};

export const predictiveApi = {
	metrics: () => api.get<Record<string, unknown>[]>('/api/v1/predictive/metrics'),
	userMetrics: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/predictive/metrics/${userId}`),
	risk: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/predictive/risk/${userId}`),
	forecast: (userId: string, metricType: string) =>
		api.get<Record<string, unknown>>(`/api/v1/predictive/forecast/${userId}/${metricType}`),
	trends: (userId: string, metricType: string) =>
		api.get<Record<string, unknown>>(`/api/v1/predictive/trends/${userId}/${metricType}`),
	population: () => api.get<Record<string, unknown>>('/api/v1/predictive/population'),
	interventions: () => api.get<Record<string, unknown>[]>('/api/v1/predictive/interventions'),
	cohorts: () => api.get<Record<string, unknown>[]>('/api/v1/predictive/cohorts')
};

export const reportingApi = {
	types: () => api.get<Record<string, unknown>[]>('/api/v1/reporting/types'),
	reports: () => api.get<Record<string, unknown>[]>('/api/v1/reporting/reports'),
	report: (reportId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/reporting/reports/${reportId}`),
	dashboard: () => api.get<Record<string, unknown>>('/api/v1/reporting/dashboard'),
	schedules: () => api.get<Record<string, unknown>[]>('/api/v1/reporting/schedules'),
	submissions: () => api.get<Record<string, unknown>[]>('/api/v1/reporting/submissions')
};

export const protocolGenApi = {
	goals: () => api.get<Record<string, unknown>[]>('/api/v1/protocolgen/goals'),
	templates: () => api.get<Record<string, unknown>[]>('/api/v1/protocolgen/templates'),
	template: (templateId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/protocolgen/templates/${templateId}`),
	blueprints: () => api.get<Record<string, unknown>[]>('/api/v1/protocolgen/blueprints'),
	blueprint: (blueprintId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/protocolgen/blueprints/${blueprintId}`),
	blueprintStatus: (blueprintId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/protocolgen/blueprints/${blueprintId}/status`),
	efficacy: (goal: string) =>
		api.get<Record<string, unknown>>(`/api/v1/protocolgen/efficacy/${goal}`),
	recommendations: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/protocolgen/recommendations/${userId}`),
	outcomes: () => api.get<Record<string, unknown>[]>('/api/v1/protocolgen/outcomes')
};

export const personalizationApi = {
	profile: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/personalization/profile/${userId}`),
	update: (userId: string, data: Record<string, unknown>) =>
		api.patch<void>(`/api/v1/personalization/profile/${userId}`, data),
	recommend: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/personalization/recommend/${userId}`),
	preferences: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/personalization/preferences/${userId}`),
	setPreferences: (userId: string, data: Record<string, unknown>) =>
		api.post<void>(`/api/v1/personalization/preferences/${userId}`, data),
	questionnaires: () =>
		api.get<Record<string, unknown>[]>('/api/v1/personalization/questionnaires'),
	contraindications: () =>
		api.get<Record<string, unknown>[]>('/api/v1/personalization/contraindications'),
	personalize: (userId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(`/api/v1/personalization/personalize/${userId}`, data),
	validate: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/personalization/validate/${userId}`)
};

export const marketplaceApi = {
	plugins: () => api.get<Record<string, unknown>[]>('/api/v1/marketplace/plugins'),
	plugin: (pluginId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/marketplace/plugins/${pluginId}`),
	pluginBySlug: (slug: string) =>
		api.get<Record<string, unknown>>(`/api/v1/marketplace/plugins/slug/${slug}`),
	install: (pluginId: string) =>
		api.post<void>(`/api/v1/marketplace/plugins/${pluginId}/install`),
	uninstall: (pluginId: string) =>
		api.post<void>(`/api/v1/marketplace/plugins/${pluginId}/uninstall`),
	reviews: (pluginId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/marketplace/plugins/${pluginId}/reviews`),
	versions: (pluginId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/marketplace/plugins/${pluginId}/versions`),
	featured: () => api.get<Record<string, unknown>[]>('/api/v1/marketplace/featured'),
	trending: () => api.get<Record<string, unknown>[]>('/api/v1/marketplace/trending'),
	search: (query: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/marketplace/search?q=${encodeURIComponent(query)}`),
	collections: () => api.get<Record<string, unknown>[]>('/api/v1/marketplace/collections'),
	installs: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/marketplace/installs/${userId}`)
};

export const spaceweatherApi = {
	current: () => api.get<Record<string, unknown>>('/api/v1/spaceweather/current'),
	correlations: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/spaceweather/correlations/${userId}`),
	history: (days: number) =>
		api.get<Record<string, unknown>>(`/api/v1/spaceweather/history?days=${days}`),
	recommendations: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/spaceweather/recommendations/${userId}`),
	alertsEvaluate: () =>
		api.post<Record<string, unknown>>('/api/v1/spaceweather/alerts/evaluate', {}),
	hrvCorrelation: () =>
		api.get<Record<string, unknown>>('/api/v1/spaceweather/alerts/hrv-correlation')
};

export const cgpApi = {
	score: () => api.get<Record<string, unknown>>('/api/v1/cgp/score'),
	temporal: () => api.get<Record<string, unknown>>('/api/v1/cgp/temporal'),
	transits: () => api.get<Record<string, unknown>[]>('/api/v1/cgp/transits'),
	modulation: () => api.get<Record<string, unknown>>('/api/v1/cgp/modulation'),
	cosmicContext: () => api.get<Record<string, unknown>>('/api/v1/cgp/cosmic-context'),
	ccwModulation: (baseCarrier = 432, baseBinaural = 10) =>
		api.get<Record<string, unknown>>(
			withQuery('/api/v1/cgp/ccw-modulation', {
				base_carrier: baseCarrier,
				base_binaural: baseBinaural
			})
		),
	alignments: () => api.get<Record<string, unknown>>('/api/v1/cgp/alignments'),
	realtimeStatus: () =>
		api.get<Record<string, unknown>>('/api/v1/cgp/realtime/status'),
	realtimePositions: () =>
		api.get<Record<string, unknown>>('/api/v1/cgp/realtime/positions'),
	realtimeLunar: () =>
		api.get<Record<string, unknown>>('/api/v1/cgp/realtime/lunar'),
	realtimeAspects: (includeMinor = true) =>
		api.get<Record<string, unknown>>(
			`/api/v1/cgp/realtime/aspects?include_minor=${includeMinor}`
		),
	realtimeComplete: () =>
		api.get<Record<string, unknown>>('/api/v1/cgp/realtime/complete')
};

export const cosmicCompatApi = {
	stats: () => api.get<Record<string, unknown>>('/api/v1/cosmic/stats'),
	catalogue: () => api.get<Record<string, unknown>>('/api/v1/cosmic/catalogue'),
	bodies: () => api.get<Record<string, unknown>[]>('/api/v1/cosmic/bodies'),
	galacticCenter: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/galactic/center'),
	galacticFeatures: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/galactic/features'),
	galacticPosition: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/galactic/position'),
	galaxies: () => api.get<Record<string, unknown>>('/api/v1/cosmic/galaxies'),
	andromeda: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/galaxies/andromeda'),
	clusters: () => api.get<Record<string, unknown>>('/api/v1/cosmic/clusters'),
	pleiades: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/clusters/pleiades'),
	hyades: () => api.get<Record<string, unknown>>('/api/v1/cosmic/clusters/hyades'),
	superclusters: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/superclusters'),
	greatAttractor: () =>
		api.get<Record<string, unknown>>(
			'/api/v1/cosmic/superclusters/great-attractor'
		),
	stars: () => api.get<Record<string, unknown>>('/api/v1/cosmic/stars'),
	royalStars: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/stars/royal'),
	star: (name: string) =>
		api.get<Record<string, unknown>>(
			`/api/v1/cosmic/stars/${encodeURIComponent(name)}`
		),
	pulsars: () => api.get<Record<string, unknown>>('/api/v1/cosmic/pulsars'),
	pulsarFrequencies: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/pulsars/frequencies'),
	alignments: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/alignments'),
	cosmicFrequencies: () =>
		api.get<Record<string, unknown>>('/api/v1/cosmic/frequencies'),
	frequenciesFor: (bodyName: string) =>
		api.get<Record<string, unknown>>(
			`/api/v1/cosmic/frequencies/${encodeURIComponent(bodyName)}`
		),
	zodiac: () => api.get<Record<string, unknown>>('/api/v1/cosmic/zodiac')
};

export const cgmApi = {
	hourly: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cgm/hourly', data),
	summary: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cgm/summary', data),
	exportCsv: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/cgm/export/csv', data),
	adaptation: () =>
		api.get<Record<string, unknown>>('/api/v1/cgm/adaptation'),
	demoReadings: () =>
		api.post<Record<string, unknown>>('/api/v1/cgm/demo-readings', {})
};

export const presetsApi = {
	list: () => api.get<Record<string, unknown>[]>('/api/v1/presets/'),
	builtin: () => api.get<Record<string, unknown>[]>('/api/v1/presets/builtin'),
	get: (presetId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/presets/${presetId}`),
	search: (query: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/presets/search/${encodeURIComponent(query)}`)
};

export const profileApi = {
	sections: () => api.get<Record<string, unknown>[]>('/api/v1/profile/sections'),
	exportProfile: () =>
		api.get<Record<string, unknown>>('/api/v1/profile/export'),
	importProfile: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/profile/import', data)
};

export const privacyApi = {
	consent: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/privacy/consent/${userId}`),
	grantConsent: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/privacy/consent', data),
	withdrawConsent: (userId: string, purpose: string) =>
		api.post<void>(`/api/v1/privacy/consent/${userId}/withdraw/${purpose}`),
	exportData: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/privacy/export/${userId}`),
	userData: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/privacy/data/${userId}`),
	audit: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/privacy/audit/${userId}`),
	anonymize: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/privacy/anonymize', data)
};

export const syncApi = {
	share: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/sync/share', data),
	browse: () => api.get<Record<string, unknown>[]>('/api/v1/sync/browse'),
	download: (protocolId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/sync/download/${protocolId}`),
	rate: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/sync/rate', data),
	backup: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/sync/backup', data),
	backups: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/sync/backups/${userId}`),
	restore: (backupId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/sync/restore/${backupId}`)
};

export const voiceCommandApi = {
	command: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/voice/command', data),
	categories: () =>
		api.get<Record<string, unknown>[]>('/api/v1/voice/categories'),
	intents: () =>
		api.get<Record<string, unknown>[]>('/api/v1/voice/intents'),
	history: () =>
		api.get<Record<string, unknown>[]>('/api/v1/voice/history'),
	suggest: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/voice/suggest', data),
	detectWake: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/voice/detect-wake', data)
};

export const orchestratorApi = {
	start: (config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/orchestrator/start', config),
	status: () =>
		api.get<Record<string, unknown>>('/api/v1/orchestrator/status'),
	abort: () =>
		api.post<void>('/api/v1/orchestrator/abort'),
	telemetry: () =>
		api.get<Record<string, unknown>>('/api/v1/orchestrator/telemetry')
};

export const coachApi = {
	start: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/coach/start', data),
	message: (sessionId: string, message: string) =>
		api.post<Record<string, unknown>>(`/api/v1/coach/${sessionId}/message`, { message }),
	debrief: (sessionId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/coach/${sessionId}/debrief`)
};

export const knowledgeApi = {
	categories: () =>
		api.get<Record<string, unknown>[]>('/api/v1/knowledge/categories'),
	entry: (entryId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/knowledge/${entryId}`),
	search: (query: string) =>
		api.post<Record<string, unknown>[]>('/api/v1/knowledge/search', { query })
};

export const dataApi = {
	userData: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/data/user/${userId}`),
	exportData: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/data/export/${userId}`),
	consent: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/data/consent/${userId}`),
	consentGrant: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/data/consent/grant', data),
	consentRevoke: (data: Record<string, unknown>) =>
		api.post<void>('/api/v1/data/consent/revoke', data),
	consentCheck: (userId: string, purpose: string) =>
		api.get<Record<string, unknown>>(`/api/v1/data/consent/${userId}/check/${purpose}`),
	outcomes: () =>
		api.get<Record<string, unknown>[]>('/api/v1/data/outcomes'),
	userOutcomes: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/data/outcomes/${userId}`),
	reports: () =>
		api.get<Record<string, unknown>[]>('/api/v1/data/reports'),
	userReports: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/data/reports/${userId}`)
};

export const voiceaiApi = {
	analyzeVoice: (userId: string, audioSamples?: number[]) =>
		api.post<Record<string, unknown>>('/api/v1/voiceai/voice/analyze', {
			user_id: userId, audio_samples: audioSamples
		}),
	voiceHistory: (userId: string, limit = 20) =>
		api.get<{ history: Record<string, unknown>[] }>(`/api/v1/voiceai/voice/history/${userId}?limit=${limit}`)
			.then((r) => r.history),
	generateSoundscape: (config: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/voiceai/soundscape/generate', config),
	generateSoundscapeWav: (config: Record<string, unknown>) =>
		fetchBlob('/api/v3/ai-voice/generative-soundscape', config),
	soundscapeTypes: () =>
		api.get<{ types: Record<string, unknown>[] }>('/api/v1/voiceai/soundscape/types')
			.then((r) => r.types),
	updateTwin: (userId: string, data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>(`/api/v1/voiceai/twin/${userId}`, data),
	getTwin: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/voiceai/twin/${userId}`)
};

export const lazarusApi = {
	startSession: (target: string) =>
		api.post<Record<string, unknown>>('/api/v1/lazarus/sessions/start', { target }),
	update: (dt: number, biometricCoherence: number) =>
		api.post<Record<string, unknown>>('/api/v1/lazarus/sessions/update', { dt, biometric_coherence: biometricCoherence }),
	stopSession: () =>
		api.post<Record<string, unknown>>('/api/v1/lazarus/sessions/stop'),
	session: () =>
		api.get<Record<string, unknown>>('/api/v1/lazarus/session'),
	targets: () =>
		api.get<{ targets: string[] }>('/api/v1/lazarus/targets').then((r) => r.targets)
};

export const vibranaApi = {
	modes: () =>
		api.get<{ modes: string[] }>('/api/v1/vibrana/modes').then((r) => r.modes),
	patterns: () =>
		api.get<{ patterns: string[] }>('/api/v1/vibrana/patterns').then((r) => r.patterns),
	configure: (mode?: string, pattern?: string) =>
		api.post<Record<string, unknown>>('/api/v1/vibrana/configure', { mode, pattern }),
	startSession: () =>
		api.post<Record<string, unknown>>('/api/v1/vibrana/session/start'),
	stopSession: () =>
		api.post<Record<string, unknown>>('/api/v1/vibrana/session/stop'),
	sync: (audioFreq: number, coherence: number) =>
		api.post<Record<string, unknown>>('/api/v1/vibrana/sync', { audio_freq: audioFreq, coherence }),
	geometry: (pattern?: string) =>
		api.get<Record<string, unknown>>(`/api/v1/vibrana/geometry${pattern ? `?pattern=${pattern}` : ''}`),
	state: () =>
		api.get<Record<string, unknown>>('/api/v1/vibrana/state'),
	audio: (duration_s: number, sample_rate = 44100, bit_depth = 16) => fetchBlob('/api/v1/vibrana/audio', { duration_s, sample_rate, bit_depth })
};

export const atlasApi = {
	chakras: () =>
		api.get<{ chakras: Record<string, unknown>[] }>('/api/v1/atlas/chakras').then((r) => r.chakras),
	chakra: (id: string) =>
		api.get<Record<string, unknown>>(`/api/v1/atlas/chakras/${id}`),
	meridians: () =>
		api.get<{ meridians: Record<string, unknown>[] }>('/api/v1/atlas/meridians').then((r) => r.meridians),
	meridian: (id: string) =>
		api.get<Record<string, unknown>>(`/api/v1/atlas/meridians/${id}`),
	acupoints: (meridian?: string) =>
		api.get<{ acupoints: Record<string, unknown>[] }>(
			`/api/v1/atlas/acupoints${meridian ? `?meridian=${meridian}` : ''}`
		).then((r) => r.acupoints),
	activeMeridian: (hour: number) =>
		api.get<Record<string, unknown>>(`/api/v1/atlas/active-meridian?hour=${hour}`),
	scpnMapping: (layer: number) =>
		api.get<Record<string, unknown>>(`/api/v1/atlas/scpn-mapping/${layer}`)
};

export const genusApi = {
	protocol: () =>
		api.get<Record<string, unknown>>('/api/v1/genus/protocol'),
	tests: () =>
		api.get<{ tests: string[] }>('/api/v1/genus/tests').then((r) => r.tests),
	assessPre: (userId: string) =>
		api.post<Record<string, unknown>>('/api/v1/genus/assess/pre', { user_id: userId }),
	assessPost: (userId: string) =>
		api.post<Record<string, unknown>>('/api/v1/genus/assess/post', { user_id: userId }),
	results: (userId: string) =>
		api.get<Record<string, unknown>[]>(`/api/v1/genus/results/${userId}`)
};

export const educationApi = {
	lessons: () => api.get<Record<string, unknown>[]>('/api/v1/education/lessons'),
	lesson: (lessonId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/education/lessons/${lessonId}`),
	complete: (lessonId: string) =>
		api.post<Record<string, unknown>>(`/api/v1/education/lessons/${lessonId}/complete`, {}),
	progress: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/education/progress/${userId}`),
	next: (userId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/education/next/${userId}`)
};

export const somaticApi = {
	pattern: (pattern: string, frequency_hz: number, intensity: number, duration_s = 5.0) => api.post<HapticPatternResponse>('/api/v1/somatic/pattern', { pattern, frequency_hz, intensity, duration_s }),
	mapping: (frequencies: number[]) => api.post<NodeMappingResponse>('/api/v1/somatic/mapping', { frequencies }),
	status: () => api.get<{ supported_devices: string[], channels: number }>('/api/v1/somatic/status')
};

export const federatedApi = {
	aggregate: (updates: LocalUpdate[], epsilon = 1.0) => api.post<FederatedResponse>('/api/v1/federated/aggregate', { updates, epsilon }),
	status: () => api.get<{ algorithm: string, privacy: string, active_nodes: number }>('/api/v1/federated/status')
};
