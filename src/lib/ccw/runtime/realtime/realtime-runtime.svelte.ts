// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Collaboration Runtime (facade)
//
// Multi-user session state machine + presence + chat fan-out. Mirrors the
// legacy CCW `CollaborationManager` surface so existing UI bindings map
// one-to-one. All heavy lifting lives in the submodules:
//   ./types           wire contract + default settings
//   ./id              participant / session / join-code helpers
//   ./profile         local-participant profile persistence
//   ./shared-field    group-coherence math (pure)
//   ./session-state   lifecycle transitions (pure)
//   ./transport       BroadcastChannel + WebSocket + no-op
//   ./message-handlers inbound dispatcher (pure-ish)

import { generateId, generateJoinCode, generateShareUrl } from './id';
import {
	cullStaleParticipants,
	dispatchMessage,
	type HandlerContext
} from './message-handlers';
import { createDefaultProfile, loadProfile, saveProfile } from './profile';
import { createSessionState, verifySessionPassword } from './session-state';
import { emptySharedField } from './shared-field';
import { openTransport, type TransportHandle } from './transport';
import {
	DEFAULT_HEARTBEAT_INTERVAL_MS,
	DEFAULT_SYNC_INTERVAL_MS,
	STALE_THRESHOLD_MULTIPLIER,
	type BiometricFrame,
	type ChatMessage,
	type CoherenceFrame,
	type CreateSessionOptions,
	type CreateSessionResult,
	type EventName,
	type JoinSessionResult,
	type Participant,
	type Session,
	type SessionControlAction,
	type SessionControlPayload,
	type SessionSettings,
	type SharedField,
	type WireMessage,
	type WireMessageType
} from './types';

let localParticipant = $state<Participant>(loadProfile());
let session = $state<Session | null>(null);
let isHost = $state(false);
let connected = $state(false);
let sharedField = $state<SharedField>(emptySharedField());

const participants = new Map<string, Participant>();
const biometricFrames = new Map<string, BiometricFrame & { timestamp: number }>();
const coherenceFrames = new Map<string, CoherenceFrame & { timestamp: number }>();
const audioFrames = new Map<string, unknown>();
const chatLog: ChatMessage[] = [];
const callbacks: Record<EventName, Array<(payload: unknown) => void>> = {
	onParticipantJoin: [],
	onParticipantLeave: [],
	onStateSync: [],
	onChatMessage: [],
	onCoherenceUpdate: [],
	onSessionStart: [],
	onSessionEnd: []
};

let transport: TransportHandle | null = null;
let heartbeatHandle: ReturnType<typeof setInterval> | null = null;
let syncHandle: ReturnType<typeof setInterval> | null = null;

// Pluggable sample source so tests + app code can hand over biometrics
// without reaching for `window.ccwBiometrics`.
let biometricSampler: () => BiometricFrame = () => ({});
let coherenceSampler: () => CoherenceFrame = () => ({ coherence: 0, layer: 7, frequency: 0 });

function emit(event: EventName, payload: unknown): void {
	for (const cb of callbacks[event]) cb(payload);
}

function broadcast<T>(type: WireMessageType, data: T): void {
	if (!transport || !transport.isConnected) return;
	transport.send({ type, senderId: localParticipant.id, data, timestamp: Date.now() });
}

function buildContext(): HandlerContext {
	return {
		localParticipant,
		isHost,
		participants,
		biometricFrames,
		coherenceFrames,
		audioFrames,
		chatLog,
		sharedField,
		session,
		setSession: (next) => (session = next),
		setSharedField: (next) => (sharedField = next),
		emit,
		broadcastStateTo: (requesterId) => {
			void requesterId;
			broadcast('state_response', {
				session,
				participants: Array.from(participants.values())
			});
		}
	};
}

function startHeartbeat(intervalMs: number): void {
	if (heartbeatHandle !== null) return;
	heartbeatHandle = setInterval(() => {
		broadcast('heartbeat', { status: 'active', timestamp: Date.now() });
		cullStaleParticipants(buildContext(), intervalMs, STALE_THRESHOLD_MULTIPLIER);
	}, intervalMs);
}

function startSyncLoop(intervalMs: number): void {
	if (syncHandle !== null) return;
	syncHandle = setInterval(() => {
		if (session?.status !== 'active') return;
		const bio = biometricSampler();
		if (Object.keys(bio).length > 0) broadcast('biometric_sync', bio);
		const coh = coherenceSampler();
		broadcast('coherence_sync', coh);
	}, intervalMs);
}

function stopTimers(): void {
	if (heartbeatHandle !== null) {
		clearInterval(heartbeatHandle);
		heartbeatHandle = null;
	}
	if (syncHandle !== null) {
		clearInterval(syncHandle);
		syncHandle = null;
	}
}

function wireSession(sessionId: string, serverUrl: string | null): void {
	transport = openTransport({
		sessionId,
		serverUrl,
		onMessage: (msg) => dispatchMessage(buildContext(), msg),
		onOpen: () => (connected = true),
		onClose: () => (connected = false)
	});
	startHeartbeat(DEFAULT_HEARTBEAT_INTERVAL_MS);
	startSyncLoop(DEFAULT_SYNC_INTERVAL_MS);
}

export const realtime = {
	get localParticipant(): Participant { return localParticipant; },
	get session(): Session | null { return session; },
	get isHost(): boolean { return isHost; },
	get connected(): boolean { return connected; },
	get sharedField(): SharedField { return sharedField; },
	get participants(): Participant[] { return Array.from(participants.values()); },
	get chatMessages(): ReadonlyArray<ChatMessage> { return chatLog; },

	updateProfile(updates: Partial<Participant>): Participant {
		localParticipant = { ...localParticipant, ...updates };
		saveProfile(localParticipant);
		if (connected) broadcast('profile_update', localParticipant);
		return localParticipant;
	},

	resetProfile(): Participant {
		localParticipant = createDefaultProfile();
		saveProfile(localParticipant);
		return localParticipant;
	},

	async createSession(
		options: CreateSessionOptions & { serverUrl?: string | null } = {}
	): Promise<CreateSessionResult> {
		const next = createSessionState(localParticipant.id, options);
		session = next;
		isHost = true;
		localParticipant = { ...localParticipant, isHost: true, joinedAt: Date.now() };
		participants.set(localParticipant.id, localParticipant);
		wireSession(next.id, options.serverUrl ?? null);
		emit('onSessionStart', next);
		return {
			session: next,
			joinCode: generateJoinCode(next.id),
			shareUrl: generateShareUrl(next.id)
		};
	},

	async joinSession(
		remoteSession: Session,
		password: string | null = null,
		serverUrl: string | null = null
	): Promise<JoinSessionResult> {
		if (!verifySessionPassword(remoteSession, password)) {
			throw new Error('Incorrect password');
		}
		if (participants.size >= remoteSession.maxParticipants) {
			throw new Error('Session is full');
		}
		session = remoteSession;
		isHost = false;
		localParticipant = { ...localParticipant, isHost: false, joinedAt: Date.now() };
		participants.set(localParticipant.id, localParticipant);
		wireSession(remoteSession.id, serverUrl);
		broadcast('participant_join', localParticipant);
		return { session: remoteSession, participants: Array.from(participants.values()) };
	},

	leaveSession(): void {
		if (!session) return;
		broadcast('participant_leave', localParticipant);
		stopTimers();
		transport?.close();
		transport = null;
		session = null;
		isHost = false;
		connected = false;
		participants.clear();
		biometricFrames.clear();
		coherenceFrames.clear();
		audioFrames.clear();
		chatLog.length = 0;
		sharedField = emptySharedField();
	},

	sendChatMessage(content: string, type: ChatMessage['type'] = 'text'): ChatMessage | null {
		if (!session?.settings.allowChat) return null;
		broadcast('chat_message', { content, type });
		const message: ChatMessage = {
			id: generateId(),
			senderId: localParticipant.id,
			senderName: localParticipant.name,
			content,
			timestamp: Date.now(),
			type,
			isLocal: true
		};
		chatLog.push(message);
		emit('onChatMessage', message);
		return message;
	},

	sessionControl(action: SessionControlAction, params: Partial<SessionSettings> = {}): void {
		if (!isHost || !session) return;
		const payload: SessionControlPayload = { action, params };
		broadcast('session_control', payload);
		dispatchMessage(buildContext(), {
			type: 'session_control',
			senderId: '__host_local__',
			data: payload,
			timestamp: Date.now()
		} as WireMessage);
	},

	getSessionStats() {
		if (!session) return null;
		const bios = Array.from(biometricFrames.values());
		return {
			sessionId: session.id,
			duration: session.startedAt ? Date.now() - session.startedAt : 0,
			participantCount: participants.size,
			sharedField,
			averageHRV:
				bios.length > 0
					? bios.reduce((sum, b) => sum + (b.hrv ?? 0), 0) / bios.length
					: null,
			chatMessageCount: chatLog.length
		};
	},

	setSamplers(samplers: {
		biometric?: () => BiometricFrame;
		coherence?: () => CoherenceFrame;
	}): void {
		if (samplers.biometric) biometricSampler = samplers.biometric;
		if (samplers.coherence) coherenceSampler = samplers.coherence;
	},

	on(event: EventName, callback: (payload: unknown) => void): () => void {
		callbacks[event].push(callback);
		return () => {
			const idx = callbacks[event].indexOf(callback);
			if (idx !== -1) callbacks[event].splice(idx, 1);
		};
	}
};
