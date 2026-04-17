// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Runtime Facade Tests
//
// jsdom ships no BroadcastChannel; install a minimal in-memory shim so
// the facade's local-signalling path is exercisable. Two facade instances
// cannot share a module without `vi.resetModules` between them — the
// reactive state is module-scoped.

import { beforeEach, describe, expect, it } from 'vitest';

class InMemoryBC {
	static channels = new Map<string, Set<InMemoryBC>>();
	onmessage: ((event: MessageEvent) => void) | null = null;
	constructor(public name: string) {
		let set = InMemoryBC.channels.get(name);
		if (!set) {
			set = new Set();
			InMemoryBC.channels.set(name, set);
		}
		set.add(this);
	}
	postMessage(data: unknown): void {
		for (const peer of InMemoryBC.channels.get(this.name) ?? []) {
			if (peer === this) continue;
			queueMicrotask(() => peer.onmessage?.({ data } as MessageEvent));
		}
	}
	close(): void {
		InMemoryBC.channels.get(this.name)?.delete(this);
	}
}

function installBroadcastChannel(): void {
	(globalThis as unknown as { BroadcastChannel: typeof InMemoryBC }).BroadcastChannel =
		InMemoryBC;
}

async function loadFacade() {
	const mod = await import('../realtime-runtime.svelte');
	return mod.realtime;
}

describe('realtime facade — profile lifecycle', () => {
	beforeEach(async () => {
		localStorage.clear();
		InMemoryBC.channels.clear();
		installBroadcastChannel();
		(await import('vitest')).vi.resetModules();
	});

	it(
		'exposes a default profile on first access',
		async () => {
			const realtime = await loadFacade();
			expect(realtime.localParticipant.id).toMatch(/^\d+-/);
			expect(realtime.localParticipant.level).toBe(1);
		},
		20_000
	);

	it('updateProfile persists and round-trips through localStorage', async () => {
		const realtime = await loadFacade();
		realtime.updateProfile({ name: 'Persistent' });
		expect(realtime.localParticipant.name).toBe('Persistent');
		const raw = localStorage.getItem('fluctara_realtime_profile');
		expect(raw).toContain('Persistent');
	});

	it('resetProfile replaces the profile with a fresh default', async () => {
		const realtime = await loadFacade();
		const original = realtime.localParticipant.id;
		realtime.resetProfile();
		expect(realtime.localParticipant.id).not.toBe(original);
	});
});

describe('realtime facade — session create + chat + control', () => {
	beforeEach(async () => {
		localStorage.clear();
		InMemoryBC.channels.clear();
		installBroadcastChannel();
		(await import('vitest')).vi.resetModules();
	});

	it('createSession returns session + joinCode + shareUrl', async () => {
		const realtime = await loadFacade();
		const result = await realtime.createSession({ name: 'Test Group' });
		expect(result.session.status).toBe('waiting');
		expect(result.session.hostId).toBe(realtime.localParticipant.id);
		expect(result.joinCode).toMatch(/^FL-/);
		expect(result.shareUrl).toContain('join=FL-');
		expect(realtime.isHost).toBe(true);
		realtime.leaveSession();
	});

	it('sendChatMessage appends locally and emits onChatMessage', async () => {
		const realtime = await loadFacade();
		await realtime.createSession();
		const onChat = (await import('vitest')).vi.fn();
		const off = realtime.on('onChatMessage', onChat);
		const msg = realtime.sendChatMessage('hello world');
		expect(msg?.content).toBe('hello world');
		expect(msg?.isLocal).toBe(true);
		expect(onChat).toHaveBeenCalled();
		expect(realtime.chatMessages).toHaveLength(1);
		off();
		realtime.leaveSession();
	});

	it('sendChatMessage returns null when chat is disabled in settings', async () => {
		const realtime = await loadFacade();
		await realtime.createSession({ settings: { allowChat: false } });
		const msg = realtime.sendChatMessage('nope');
		expect(msg).toBeNull();
		expect(realtime.chatMessages).toHaveLength(0);
		realtime.leaveSession();
	});

	it('sessionControl start/pause/end walks the session through states', async () => {
		const realtime = await loadFacade();
		await realtime.createSession();
		realtime.sessionControl('start');
		expect(realtime.session?.status).toBe('active');
		realtime.sessionControl('pause');
		expect(realtime.session?.status).toBe('paused');
		realtime.sessionControl('resume');
		expect(realtime.session?.status).toBe('active');
		realtime.sessionControl('end');
		expect(realtime.session?.status).toBe('ended');
		realtime.leaveSession();
	});

	it('sessionControl is a no-op when the caller is not host', async () => {
		const realtime = await loadFacade();
		await realtime.createSession();
		// Simulate the "joined as guest" state by calling leaveSession then
		// joinSession on a remote session, keeping isHost=false.
		realtime.leaveSession();
		const hostSession = {
			id: 'session_abc',
			name: 'Remote',
			description: '',
			maxParticipants: 10,
			isPrivate: false,
			hasPassword: false,
			password: null,
			hostId: 'someone-else',
			createdAt: Date.now(),
			startedAt: null,
			status: 'waiting' as const,
			settings: {
				syncAudio: true,
				syncBiometrics: true,
				allowChat: true,
				allowVoice: true,
				sharedCoherence: true,
				preset: null,
				duration: 30,
				scpnLayer: 7
			}
		};
		await realtime.joinSession(hostSession);
		realtime.sessionControl('start');
		expect(realtime.session?.status).toBe('waiting');
		realtime.leaveSession();
	});

	it('leaveSession clears session, participants, chat, and shared field', async () => {
		const realtime = await loadFacade();
		await realtime.createSession();
		realtime.sendChatMessage('a');
		realtime.leaveSession();
		expect(realtime.session).toBeNull();
		expect(realtime.participants).toEqual([]);
		expect(realtime.chatMessages).toEqual([]);
		expect(realtime.sharedField.participantCount).toBe(0);
		expect(realtime.connected).toBe(false);
	});
});

describe('realtime facade — getSessionStats', () => {
	beforeEach(async () => {
		localStorage.clear();
		InMemoryBC.channels.clear();
		installBroadcastChannel();
		(await import('vitest')).vi.resetModules();
	});

	it('returns null when no session is active', async () => {
		const realtime = await loadFacade();
		expect(realtime.getSessionStats()).toBeNull();
	});

	it('reports participantCount and chatMessageCount', async () => {
		const realtime = await loadFacade();
		await realtime.createSession();
		realtime.sendChatMessage('x');
		realtime.sendChatMessage('y');
		const stats = realtime.getSessionStats();
		expect(stats?.participantCount).toBe(1);
		expect(stats?.chatMessageCount).toBe(2);
		realtime.leaveSession();
	});
});

describe('realtime facade — join password guard', () => {
	beforeEach(async () => {
		localStorage.clear();
		InMemoryBC.channels.clear();
		installBroadcastChannel();
		(await import('vitest')).vi.resetModules();
	});

	it('rejects a join with the wrong password', async () => {
		const realtime = await loadFacade();
		const host = await realtime.createSession({ password: 'secret' });
		realtime.leaveSession();
		await expect(realtime.joinSession(host.session, 'wrong')).rejects.toThrow(
			/Incorrect password/
		);
	});

	it('accepts a join with the correct password', async () => {
		const realtime = await loadFacade();
		const host = await realtime.createSession({ password: 'secret' });
		realtime.leaveSession();
		const joined = await realtime.joinSession(host.session, 'secret');
		expect(joined.session.id).toBe(host.session.id);
		realtime.leaveSession();
	});
});
