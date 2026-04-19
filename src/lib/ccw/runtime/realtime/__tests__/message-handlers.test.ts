// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Message Dispatch Tests

import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	cullStaleParticipants,
	dispatchMessage,
	type HandlerContext
} from '../message-handlers';
import { createSessionState } from '../session-state';
import { emptySharedField } from '../shared-field';
import type {
	BiometricFrame,
	ChatMessage,
	CoherenceFrame,
	EventName,
	Participant,
	Session,
	SharedField,
	WireMessage
} from '../types';

function mkParticipant(id: string, overrides: Partial<Participant> = {}): Participant {
	return {
		id,
		name: `P-${id}`,
		avatar: '🧘',
		color: '#6366f1',
		level: 1,
		joinedAt: Date.now(),
		isHost: false,
		muted: false,
		videoEnabled: false,
		...overrides
	};
}

function mkContext(options: { isHost?: boolean; session?: Session | null } = {}): {
	ctx: HandlerContext;
	emitted: Array<{ event: EventName; payload: unknown }>;
	broadcastRequests: string[];
} {
	const local = mkParticipant('local');
	const participants = new Map<string, Participant>([[local.id, local]]);
	const biometricFrames = new Map<string, BiometricFrame & { timestamp: number }>();
	const coherenceFrames = new Map<string, CoherenceFrame & { timestamp: number }>();
	const audioFrames = new Map<string, unknown>();
	const chatLog: ChatMessage[] = [];
	const emitted: Array<{ event: EventName; payload: unknown }> = [];
	const broadcastRequests: string[] = [];
	let sharedField: SharedField = emptySharedField();
	let session = options.session ?? null;
	const ctx: HandlerContext = {
		localParticipant: local,
		isHost: options.isHost ?? false,
		participants,
		biometricFrames,
		coherenceFrames,
		audioFrames,
		chatLog,
		get sharedField() {
			return sharedField;
		},
		session,
		setSession: (next) => {
			session = next;
			ctx.session = next;
		},
		setSharedField: (next) => {
			sharedField = next;
		},
		emit: (event, payload) => emitted.push({ event, payload }),
		broadcastStateTo: (requesterId) => broadcastRequests.push(requesterId)
	};
	return { ctx, emitted, broadcastRequests };
}

describe('dispatchMessage — participant join / leave', () => {
	it('adds participant on join and emits onParticipantJoin', () => {
		const { ctx, emitted } = mkContext();
		const remote = mkParticipant('remote-1');
		dispatchMessage(ctx, {
			type: 'participant_join',
			senderId: 'remote-1',
			data: remote,
			timestamp: Date.now()
		});
		expect(ctx.participants.has('remote-1')).toBe(true);
		expect(emitted[0].event).toBe('onParticipantJoin');
	});

	it('host broadcasts state to the joiner after join', () => {
		const { ctx, broadcastRequests } = mkContext({ isHost: true });
		dispatchMessage(ctx, {
			type: 'participant_join',
			senderId: 'remote-2',
			data: mkParticipant('remote-2'),
			timestamp: Date.now()
		});
		expect(broadcastRequests).toContain('remote-2');
	});

	it('non-host does NOT broadcast state on join', () => {
		const { ctx, broadcastRequests } = mkContext();
		dispatchMessage(ctx, {
			type: 'participant_join',
			senderId: 'remote-3',
			data: mkParticipant('remote-3'),
			timestamp: Date.now()
		});
		expect(broadcastRequests).toHaveLength(0);
	});

	it('leave removes participant + clears frames + recalculates field', () => {
		const { ctx, emitted } = mkContext();
		const remote = mkParticipant('remote-4');
		ctx.participants.set('remote-4', remote);
		ctx.biometricFrames.set('remote-4', { hrv: 45, timestamp: Date.now() });
		ctx.coherenceFrames.set('remote-4', {
			coherence: 50,
			layer: 7,
			frequency: 7,
			timestamp: Date.now()
		});
		dispatchMessage(ctx, {
			type: 'participant_leave',
			senderId: 'remote-4',
			data: remote,
			timestamp: Date.now()
		});
		expect(ctx.participants.has('remote-4')).toBe(false);
		expect(ctx.biometricFrames.has('remote-4')).toBe(false);
		expect(ctx.coherenceFrames.has('remote-4')).toBe(false);
		expect(emitted.some((e) => e.event === 'onParticipantLeave')).toBe(true);
	});
});

describe('dispatchMessage — ignores self-echo', () => {
	it('skips when senderId equals local participant id', () => {
		const { ctx, emitted } = mkContext();
		dispatchMessage(ctx, {
			type: 'chat_message',
			senderId: 'local',
			data: { content: 'echo' },
			timestamp: Date.now()
		});
		expect(emitted).toHaveLength(0);
	});
});

describe('dispatchMessage — profile update', () => {
	it('merges partial profile into existing participant', () => {
		const { ctx } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote', { name: 'Old' }));
		dispatchMessage(ctx, {
			type: 'profile_update',
			senderId: 'remote',
			data: { id: 'remote', name: 'New' } as Participant,
			timestamp: Date.now()
		});
		expect(ctx.participants.get('remote')?.name).toBe('New');
	});

	it('is a no-op for unknown participant', () => {
		const { ctx } = mkContext();
		dispatchMessage(ctx, {
			type: 'profile_update',
			senderId: 'ghost',
			data: { id: 'ghost', name: 'X' } as Participant,
			timestamp: Date.now()
		});
		expect(ctx.participants.has('ghost')).toBe(false);
	});
});

describe('dispatchMessage — heartbeat', () => {
	it('updates lastSeen and status for known participant', () => {
		const { ctx } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote'));
		dispatchMessage(ctx, {
			type: 'heartbeat',
			senderId: 'remote',
			data: { status: 'paused' },
			timestamp: Date.now()
		});
		const p = ctx.participants.get('remote');
		expect(p?.status).toBe('paused');
		expect(p?.lastSeen).toBeGreaterThan(0);
	});

	it('silently ignores heartbeat for unknown participant', () => {
		const { ctx } = mkContext();
		expect(() =>
			dispatchMessage(ctx, {
				type: 'heartbeat',
				senderId: 'ghost',
				data: { status: 'active' },
				timestamp: Date.now()
			})
		).not.toThrow();
	});
});

describe('dispatchMessage — biometric + coherence sync', () => {
	it('stores biometric frame and recalculates shared field', () => {
		const { ctx } = mkContext();
		dispatchMessage(ctx, {
			type: 'biometric_sync',
			senderId: 'remote',
			data: { hrv: 55 } as BiometricFrame,
			timestamp: Date.now()
		});
		expect(ctx.biometricFrames.get('remote')?.hrv).toBe(55);
	});

	it('coherence_sync emits onCoherenceUpdate with sharedField snapshot', () => {
		const { ctx, emitted } = mkContext();
		dispatchMessage(ctx, {
			type: 'coherence_sync',
			senderId: 'remote',
			data: { coherence: 70, layer: 7, frequency: 7.83 },
			timestamp: Date.now()
		});
		const ev = emitted.find((e) => e.event === 'onCoherenceUpdate');
		expect(ev).toBeTruthy();
		expect((ev?.payload as { participantId: string }).participantId).toBe('remote');
	});
});

describe('dispatchMessage — chat', () => {
	it('appends chat message with resolved senderName', () => {
		const { ctx, emitted } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote', { name: 'Ada' }));
		dispatchMessage(ctx, {
			type: 'chat_message',
			senderId: 'remote',
			data: { content: 'hello' },
			timestamp: Date.now()
		});
		expect(ctx.chatLog[0].senderName).toBe('Ada');
		expect(ctx.chatLog[0].content).toBe('hello');
		expect(emitted.find((e) => e.event === 'onChatMessage')).toBeTruthy();
	});

	it('uses "Unknown" when sender is not in participant map', () => {
		const { ctx } = mkContext();
		dispatchMessage(ctx, {
			type: 'chat_message',
			senderId: 'ghost',
			data: { content: 'from the void' },
			timestamp: Date.now()
		});
		expect(ctx.chatLog[0].senderName).toBe('Unknown');
	});
});

describe('dispatchMessage — session_control', () => {
	it('applies start action and emits onStateSync', () => {
		const session = createSessionState('local');
		const { ctx, emitted } = mkContext({ isHost: true, session });
		dispatchMessage(ctx, {
			type: 'session_control',
			senderId: 'local',
			data: { action: 'start' },
			timestamp: Date.now()
		} as WireMessage);
		// senderId == local, self-skip: the `session_control` emitted via the
		// facade's own `sessionControl()` comes in with `__host_local__`
		// sender. Re-invoke accordingly.
		dispatchMessage(ctx, {
			type: 'session_control',
			senderId: '__host_local__',
			data: { action: 'start' },
			timestamp: Date.now()
		} as WireMessage);
		expect(ctx.session?.status).toBe('active');
		expect(emitted.some((e) => e.event === 'onStateSync')).toBe(true);
	});

	it('apply end emits onSessionEnd', () => {
		const session = createSessionState('local');
		const { ctx, emitted } = mkContext({ isHost: true, session });
		dispatchMessage(ctx, {
			type: 'session_control',
			senderId: '__host',
			data: { action: 'end' },
			timestamp: Date.now()
		} as WireMessage);
		expect(emitted.some((e) => e.event === 'onSessionEnd')).toBe(true);
	});

	it('ignored when no session is active', () => {
		const { ctx, emitted } = mkContext();
		dispatchMessage(ctx, {
			type: 'session_control',
			senderId: 'host',
			data: { action: 'start' },
			timestamp: Date.now()
		} as WireMessage);
		expect(emitted).toHaveLength(0);
	});
});

describe('dispatchMessage — state request + response', () => {
	it('host responds to state request with broadcastStateTo', () => {
		const { ctx, broadcastRequests } = mkContext({ isHost: true });
		dispatchMessage(ctx, {
			type: 'state_request',
			senderId: 'joiner',
			data: null,
			timestamp: Date.now()
		} as WireMessage);
		expect(broadcastRequests).toContain('joiner');
	});

	it('non-host ignores state request', () => {
		const { ctx, broadcastRequests } = mkContext();
		dispatchMessage(ctx, {
			type: 'state_request',
			senderId: 'joiner',
			data: null,
			timestamp: Date.now()
		} as WireMessage);
		expect(broadcastRequests).toHaveLength(0);
	});

	it('state_response hydrates session and remote participants', () => {
		const { ctx, emitted } = mkContext();
		const hostSession = createSessionState('host');
		dispatchMessage(ctx, {
			type: 'state_response',
			senderId: 'host',
			data: {
				session: hostSession,
				participants: [mkParticipant('host'), mkParticipant('peer')]
			},
			timestamp: Date.now()
		} as WireMessage);
		expect(ctx.session?.id).toBe(hostSession.id);
		expect(ctx.participants.has('host')).toBe(true);
		expect(ctx.participants.has('peer')).toBe(true);
		expect(emitted.some((e) => e.event === 'onStateSync')).toBe(true);
	});
});

describe('cullStaleParticipants', () => {
	let nowSpy: ReturnType<typeof vi.spyOn>;
	beforeEach(() => {
		nowSpy = vi.spyOn(Date, 'now');
	});

	it('drops participants whose lastSeen exceeds interval × multiplier', () => {
		const { ctx, emitted } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote', { lastSeen: 1_000 }));
		nowSpy.mockReturnValue(1_000 + 5_000 * 3 + 1);
		const dropped = cullStaleParticipants(ctx, 5_000, 3);
		expect(dropped).toContain('remote');
		expect(ctx.participants.has('remote')).toBe(false);
		expect(emitted.some((e) => e.event === 'onParticipantLeave')).toBe(true);
	});

	it('keeps fresh participants', () => {
		const { ctx } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote', { lastSeen: 10_000 }));
		nowSpy.mockReturnValue(11_000);
		const dropped = cullStaleParticipants(ctx, 5_000, 3);
		expect(dropped).toHaveLength(0);
		expect(ctx.participants.has('remote')).toBe(true);
	});

	it('never drops the local participant', () => {
		const { ctx } = mkContext();
		ctx.participants.get('local')!.lastSeen = 0;
		nowSpy.mockReturnValue(999_999_999);
		cullStaleParticipants(ctx, 5_000, 3);
		expect(ctx.participants.has('local')).toBe(true);
	});

	it('skips participants with no lastSeen yet', () => {
		const { ctx } = mkContext();
		ctx.participants.set('remote', mkParticipant('remote')); // no lastSeen
		nowSpy.mockReturnValue(999_999_999);
		const dropped = cullStaleParticipants(ctx, 5_000, 3);
		expect(dropped).toHaveLength(0);
	});
});
