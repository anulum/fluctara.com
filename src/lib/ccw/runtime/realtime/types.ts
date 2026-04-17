// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Collaboration Types
//
// Wire-level contract for the multi-user session layer. The legacy CCW
// `realtime-collaboration.js` state is the parity baseline; all field names
// kept 1:1 so the existing server contract (and any already-deployed
// BroadcastChannel consumers) continues to work.

export interface Participant {
	id: string;
	name: string;
	avatar: string;
	color: string;
	level: number;
	joinedAt: number | null;
	isHost: boolean;
	muted: boolean;
	videoEnabled: boolean;
	lastSeen?: number;
	status?: 'active' | 'paused' | 'idle';
}

export type SessionStatus = 'waiting' | 'active' | 'paused' | 'ended';

export interface SessionSettings {
	syncAudio: boolean;
	syncBiometrics: boolean;
	allowChat: boolean;
	allowVoice: boolean;
	sharedCoherence: boolean;
	preset: string | null;
	duration: number;
	scpnLayer: number;
}

export interface Session {
	id: string;
	name: string;
	description: string;
	maxParticipants: number;
	isPrivate: boolean;
	hasPassword: boolean;
	password: string | null;
	hostId: string;
	createdAt: number;
	startedAt: number | null;
	status: SessionStatus;
	settings: SessionSettings;
}

export interface CreateSessionOptions {
	name?: string;
	description?: string;
	maxParticipants?: number;
	isPrivate?: boolean;
	password?: string | null;
	settings?: Partial<SessionSettings>;
}

export interface CreateSessionResult {
	session: Session;
	joinCode: string;
	shareUrl: string;
}

export interface JoinSessionResult {
	session: Session;
	participants: Participant[];
}

export interface CoherenceFrame {
	coherence: number;
	layer: number;
	frequency: number;
	timestamp?: number;
}

export interface BiometricFrame {
	hrv?: number;
	heartRate?: number;
	breathRate?: number;
	[key: string]: unknown;
}

export interface SharedField {
	coherence: number;
	dominantFrequency: number;
	layerDistribution: number[];
	groupResonance: number;
	participantCount: number;
}

export interface ChatMessage {
	id: string;
	senderId: string;
	senderName: string;
	content: string;
	timestamp: number;
	type: 'text' | 'system' | 'emoji';
	isLocal?: boolean;
}

export type SessionControlAction = 'start' | 'pause' | 'resume' | 'end' | 'update_settings';

export interface SessionControlPayload {
	action: SessionControlAction;
	params?: Partial<SessionSettings>;
}

export type WireMessageType =
	| 'participant_join'
	| 'participant_leave'
	| 'profile_update'
	| 'heartbeat'
	| 'biometric_sync'
	| 'coherence_sync'
	| 'audio_sync'
	| 'chat_message'
	| 'session_control'
	| 'state_request'
	| 'state_response';

export interface WireMessage<T = unknown> {
	type: WireMessageType;
	senderId: string;
	data: T;
	timestamp: number;
}

export type EventName =
	| 'onParticipantJoin'
	| 'onParticipantLeave'
	| 'onStateSync'
	| 'onChatMessage'
	| 'onCoherenceUpdate'
	| 'onSessionStart'
	| 'onSessionEnd';

export const DEFAULT_MAX_PARTICIPANTS = 50;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 5_000;
export const DEFAULT_SYNC_INTERVAL_MS = 100;
export const STALE_THRESHOLD_MULTIPLIER = 3;
export const PROFILE_STORAGE_KEY = 'fluctara_realtime_profile';

export const DEFAULT_SESSION_SETTINGS: SessionSettings = {
	syncAudio: true,
	syncBiometrics: true,
	allowChat: true,
	allowVoice: true,
	sharedCoherence: true,
	preset: null,
	duration: 30,
	scpnLayer: 7
};
