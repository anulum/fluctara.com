// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Inbound Message Dispatcher
//
// Handlers receive a `HandlerContext` rather than module-level state so
// the facade can own reactive state while the dispatch logic stays pure
// enough to unit-test with synthetic contexts.

import { generateId } from './id';
import { applySessionControl } from './session-state';
import { calculateSharedField } from './shared-field';
import type {
	BiometricFrame,
	ChatMessage,
	CoherenceFrame,
	EventName,
	Participant,
	Session,
	SessionControlPayload,
	SharedField,
	WireMessage
} from './types';

export interface HandlerContext {
	localParticipant: Participant;
	isHost: boolean;
	participants: Map<string, Participant>;
	biometricFrames: Map<string, BiometricFrame & { timestamp: number }>;
	coherenceFrames: Map<string, CoherenceFrame & { timestamp: number }>;
	audioFrames: Map<string, unknown>;
	chatLog: ChatMessage[];
	sharedField: SharedField;
	session: Session | null;

	// Mutators kept narrow so tests can verify call-order and payload.
	setSession(next: Session | null): void;
	setSharedField(next: SharedField): void;
	emit(event: EventName, payload: unknown): void;
	broadcastStateTo(requesterId: string): void;
}

function recalcField(ctx: HandlerContext): void {
	const frames = Array.from(ctx.coherenceFrames.values());
	ctx.setSharedField(calculateSharedField(frames));
}

function handleParticipantJoin(ctx: HandlerContext, data: Participant): void {
	ctx.participants.set(data.id, data);
	ctx.emit('onParticipantJoin', data);
	if (ctx.isHost) ctx.broadcastStateTo(data.id);
}

function handleParticipantLeave(ctx: HandlerContext, data: Participant): void {
	ctx.participants.delete(data.id);
	ctx.biometricFrames.delete(data.id);
	ctx.coherenceFrames.delete(data.id);
	ctx.emit('onParticipantLeave', data);
	recalcField(ctx);
}

function handleProfileUpdate(ctx: HandlerContext, data: Participant): void {
	const existing = ctx.participants.get(data.id);
	if (!existing) return;
	ctx.participants.set(data.id, { ...existing, ...data });
}

function handleHeartbeat(
	ctx: HandlerContext,
	senderId: string,
	data: { status?: Participant['status'] }
): void {
	const participant = ctx.participants.get(senderId);
	if (!participant) return;
	participant.lastSeen = Date.now();
	if (data.status) participant.status = data.status;
}

function handleBiometricSync(
	ctx: HandlerContext,
	senderId: string,
	data: BiometricFrame
): void {
	ctx.biometricFrames.set(senderId, { ...data, timestamp: Date.now() });
	recalcField(ctx);
}

function handleCoherenceSync(
	ctx: HandlerContext,
	senderId: string,
	data: CoherenceFrame
): void {
	ctx.coherenceFrames.set(senderId, { ...data, timestamp: Date.now() });
	recalcField(ctx);
	ctx.emit('onCoherenceUpdate', {
		participantId: senderId,
		coherence: data.coherence,
		sharedField: ctx.sharedField
	});
}

function handleAudioSync(ctx: HandlerContext, senderId: string, data: unknown): void {
	ctx.audioFrames.set(senderId, data);
}

function handleChatMessage(
	ctx: HandlerContext,
	senderId: string,
	data: { content: string; type?: ChatMessage['type'] }
): void {
	const message: ChatMessage = {
		id: generateId(),
		senderId,
		senderName: ctx.participants.get(senderId)?.name ?? 'Unknown',
		content: data.content,
		timestamp: Date.now(),
		type: data.type ?? 'text'
	};
	ctx.chatLog.push(message);
	ctx.emit('onChatMessage', message);
}

function handleSessionControl(ctx: HandlerContext, payload: SessionControlPayload): void {
	if (!ctx.session) return;
	const updated = applySessionControl(ctx.session, payload.action, payload.params);
	ctx.setSession(updated);
	if (payload.action === 'start') ctx.emit('onStateSync', updated);
	if (payload.action === 'end') ctx.emit('onSessionEnd', updated);
	else ctx.emit('onStateSync', updated);
}

function handleStateRequest(ctx: HandlerContext, senderId: string): void {
	if (!ctx.isHost) return;
	ctx.broadcastStateTo(senderId);
}

function handleStateResponse(
	ctx: HandlerContext,
	data: { session: Session; participants: Participant[] }
): void {
	ctx.setSession(data.session);
	for (const p of data.participants) {
		if (p.id !== ctx.localParticipant.id) ctx.participants.set(p.id, p);
	}
	ctx.emit('onStateSync', data.session);
}

/**
 * Central dispatch. Self-messages (own `senderId`) are ignored so the
 * local echo from the BroadcastChannel transport does not double-count.
 */
export function dispatchMessage(ctx: HandlerContext, message: WireMessage): void {
	if (message.senderId === ctx.localParticipant.id) return;
	switch (message.type) {
		case 'participant_join':
			return handleParticipantJoin(ctx, message.data as Participant);
		case 'participant_leave':
			return handleParticipantLeave(ctx, message.data as Participant);
		case 'profile_update':
			return handleProfileUpdate(ctx, message.data as Participant);
		case 'heartbeat':
			return handleHeartbeat(
				ctx,
				message.senderId,
				message.data as { status?: Participant['status'] }
			);
		case 'biometric_sync':
			return handleBiometricSync(ctx, message.senderId, message.data as BiometricFrame);
		case 'coherence_sync':
			return handleCoherenceSync(ctx, message.senderId, message.data as CoherenceFrame);
		case 'audio_sync':
			return handleAudioSync(ctx, message.senderId, message.data);
		case 'chat_message':
			return handleChatMessage(
				ctx,
				message.senderId,
				message.data as { content: string; type?: ChatMessage['type'] }
			);
		case 'session_control':
			return handleSessionControl(ctx, message.data as SessionControlPayload);
		case 'state_request':
			return handleStateRequest(ctx, message.senderId);
		case 'state_response':
			return handleStateResponse(
				ctx,
				message.data as { session: Session; participants: Participant[] }
			);
	}
}

export function stalenessCutoff(heartbeatIntervalMs: number, multiplier: number): number {
	return heartbeatIntervalMs * multiplier;
}

/**
 * Drop participants that have not sent a heartbeat within the stale
 * window. The local participant is never culled. Returns the IDs of the
 * culled participants so the facade can emit leave events.
 */
export function cullStaleParticipants(
	ctx: HandlerContext,
	heartbeatIntervalMs: number,
	multiplier: number,
	now: number = Date.now()
): string[] {
	const cutoff = stalenessCutoff(heartbeatIntervalMs, multiplier);
	const removed: string[] = [];
	for (const [id, p] of ctx.participants) {
		if (id === ctx.localParticipant.id) continue;
		if (p.lastSeen !== undefined && now - p.lastSeen > cutoff) {
			handleParticipantLeave(ctx, p);
			removed.push(id);
		}
	}
	return removed;
}
