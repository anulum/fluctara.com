// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — API Types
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
	duration_s: number;
	phase_count: number;
}

export interface ProtocolTemplatePhase {
	name: string;
	phase_type: string;
	duration_minutes: number;
	description: string;
	frequencies: {
		carrier_hz: number;
		beat_hz: number;
		modulation_depth: number;
		pan_frequency: number;
		volume: number;
	};
	transition_time_seconds: number;
}

export interface ProtocolTemplate {
	id: string;
	name: string;
	category: string;
	difficulty: string;
	total_duration_minutes: number;
	popularity_score: number;
	phases: ProtocolTemplatePhase[];
}

export interface ProtocolTemplateCategory {
	id: string;
	name: string;
	count: number;
}

export interface ProtocolTemplateAudioRequest {
	duration_s?: number;
	sample_rate?: number;
	bit_depth?: BitDepth;
	amplitude_scale?: number;
}

export interface ProtocolTemplateSession {
	session_id: string;
	protocol_id: string;
	protocol_name: string;
	user_id: string;
	status: 'active' | 'completed' | 'stopped';
	current_phase_index: number;
	phase_started_at: string;
	session_started_at: string;
	completed_at?: string;
	stopped_at?: string;
	total_phases: number;
	total_duration_minutes: number;
	current_phase: ProtocolTemplatePhase;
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
	carrier_hz?: number;
	intensity: number;
	elapsed_s: number;
	phase_remaining_s?: number;
}


export interface ChaosParams { attractor_type: string; dt: number; initial_state?: [number, number, number]; duration_s: number; sample_rate?: number; bit_depth?: 16|24|32; }
export interface BinauralChaosParams extends AudioParams { chaos_type: string; chaos_intensity: number; bit_depth?: 16|24|32; }
export interface GenerativeParams { model_path?: string; latent_dim?: number; carrier_hz: number; beat_hz: number; duration_s: number; sample_rate?: number; bit_depth?: 16|24|32; }
export interface IsochronicParams { carrier_hz: number; pulse_hz: number; amplitude?: number; duty_cycle?: number; edge_samples?: number; duration_s: number; sample_rate?: number; bit_depth?: 16|24|32; }
export interface NoiseParams { color: 'white' | 'pink' | 'brown' | 'blue' | 'violet'; amplitude?: number; duration_s: number; sample_rate?: number; bit_depth?: 16|24|32; seed?: number; }
export interface MixParams { carriers: Record<string, unknown>[]; master_amplitude?: number; ramp_seconds?: number; duration_s: number; sample_rate?: number; bit_depth?: 16|24|32; }
export interface SCPNInitParams { dt?: number; field_pressure?: number; noise_amplitude?: number; }
export interface KnowledgeResult { query: string; result: string | null; }
export interface KnowledgeSyncResponse { status: string; parameters_loaded: number; }
export interface XRNode { id: string; azimuth: number; elevation: number; distance: number; frequency_hz: number; }
export interface XRMappingResponse { pattern: string; nodes: XRNode[]; }
export interface SomaticNode { id: string; index: number; label: string; intensity: number; }
export interface HapticPatternResponse { pattern: string; signal_length: number; sample_rate: number; }
export interface NodeMappingResponse { nodes: SomaticNode[]; }
export interface LocalUpdate { protocol_id: string; parameters: Record<string, number>; evs_score: number; }
export interface FederatedResponse { protocol_id: string; parameters: Record<string, number>; avg_evs: number; }

export type SampleRate = 44100 | 48000 | 88200 | 96000 | 176400 | 192000;
export type BitDepth = 16 | 24 | 32;

export interface AudioParams {
	carrier_hz: number;
	beat_hz: number;
	duration_s: number;
	amplitude?: number;
	phase_offset?: number;
	sample_rate?: SampleRate;
	bit_depth?: BitDepth;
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

export interface RecordingSample {
	t_s: number;
	evs_score: number | null;
	evs_verified: boolean;
	phase_name: string | null;
	target_hz: number | null;
	carrier_hz: number | null;
	intensity: number | null;
	hrv_rmssd: number | null;
	hrv_coherence: number | null;
	heart_rate: number | null;
	eeg_delta: number | null;
	eeg_theta: number | null;
	eeg_alpha: number | null;
	eeg_beta: number | null;
	eeg_gamma: number | null;
	extra: Record<string, unknown>;
}

export interface SessionRecording {
	session_id: string;
	sample_count: number;
	duration_s: number;
	samples: RecordingSample[];
}

export interface RecordingSummary {
	session_id: string;
	sample_count: number;
	duration_s: number;
	has_recording: boolean;
}

export type PlaybackState = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped';

export interface WsMessage<T = unknown> {
	type: string;
	data: T;
	[key: string]: unknown;
}
