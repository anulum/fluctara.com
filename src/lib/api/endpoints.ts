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
		api.get<Record<string, unknown>[]>('/api/v1/protocols/sessions')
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
		api.post<void>(`/api/v1/notifications/${notificationId}/dismiss`)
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
		api.patch<void>(`/api/v1/therapy/profile/${userId}`, data)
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
	stages: () => api.get<Record<string, unknown>[]>('/api/v1/sleep/stages')
};

export const researchApi = {
	studies: () => api.get<Record<string, unknown>[]>('/api/v1/research/studies'),
	study: (studyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/research/studies/${studyId}`),
	createStudy: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/research/studies', data),
	exportStudy: (studyId: string, format = 'json') =>
		api.get<Record<string, unknown>>(
			`/api/v1/research/studies/${studyId}/export?format=${format}`
		),
	statistics: (studyId: string) =>
		api.get<Record<string, unknown>>(`/api/v1/research/studies/${studyId}/statistics`),
	templates: () => api.get<Record<string, unknown>[]>('/api/v1/research/templates'),
	dashboard: () => api.get<Record<string, unknown>>('/api/v1/research/dashboard')
};

export const advancedAiApi = {
	recommend: (data: Record<string, unknown>) =>
		api.post<Record<string, unknown>>('/api/v1/advancedai/recommend', data),
	coachChat: (message: string, style?: string) =>
		api.post<Record<string, unknown>>('/api/v1/advancedai/coach/chat', { message, style }),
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
