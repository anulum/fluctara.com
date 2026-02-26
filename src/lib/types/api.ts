export interface User {
	id: string;
	email: string;
	display_name: string;
	created_at: string;
	preferences: Record<string, unknown>;
}

export interface AuthTokens {
	token: string;
	user: User;
}

export interface Protocol {
	id: string;
	name: string;
	category: string;
	description: string;
	duration_s: number;
	phases: ProtocolPhase[];
}

export interface ProtocolPhase {
	name: string;
	duration_s: number;
	target_hz: number;
	intensity: number;
}

export interface BrainwaveBand {
	name: string;
	min_hz: number;
	max_hz: number;
}

export interface Session {
	id: string;
	created_at: string;
	updated_at: string;
	protocol_id: string | null;
	duration_s: number;
	evs_grade: string | null;
	evs_avg: number | null;
	evs_peak: number | null;
	state: Record<string, unknown>;
}

export interface EVSSnapshot {
	evs_score: number;
	is_verified: boolean;
	confidence: number;
	relative_increase: number;
	peak_alignment: number;
	band_dominance: number;
	temporal_consistency: number;
	target_hz: number;
	peak_hz: number;
	timestamp: number;
}

export interface EVSSessionSummary {
	evs_avg: number;
	evs_peak: number;
	evs_grade: string;
	time_verified_pct: number;
	snapshot_count: number;
	duration_s: number;
}

export interface EntrainmentSnapshot {
	state: string;
	progress: number;
	protocol_id: string;
	phase_name: string;
	target_hz: number;
	intensity: number;
	elapsed_s: number;
}

export interface AudioParams {
	carrier_hz: number;
	beat_hz: number;
	duration_s: number;
	amplitude?: number;
}

export interface SCPNState {
	theta: number[];
	r_global: number;
	step_count: number;
	t: number;
}

export interface SCPNAudioMapping {
	beat_hz: number;
	intensity: number;
	spatial_angle: number;
	theurgic_mode: boolean;
}

export interface HealthResponse {
	status: string;
	version: string;
}

export interface ApiError {
	detail: string;
	status: number;
}

export type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped';

export interface WsMessage<T = unknown> {
	type: string;
	data: T;
}
