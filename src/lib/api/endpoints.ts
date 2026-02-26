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
		api.patch<User>('/api/v1/auth/preferences', prefs)
};

export const entrainmentApi = {
	protocols: () => api.get<Protocol[]>('/api/v1/entrainment/protocols'),
	bands: () => api.get<BrainwaveBand[]>('/api/v1/entrainment/bands'),
	start: (protocol_id: string) => api.post<EntrainmentSnapshot>('/api/v1/entrainment/start', { protocol_id }),
	tick: (dt_s: number) => api.post<EntrainmentSnapshot>('/api/v1/entrainment/tick', { dt_s }),
	snapshot: () => api.get<EntrainmentSnapshot>('/api/v1/entrainment/snapshot'),
	pause: () => api.post<void>('/api/v1/entrainment/pause'),
	resume: () => api.post<void>('/api/v1/entrainment/resume'),
	stop: () => api.post<void>('/api/v1/entrainment/stop')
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
	update: (id: string, data: Partial<Session>) => api.patch<Session>(`/api/v1/sessions/${id}`, data),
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
