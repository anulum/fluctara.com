// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Transport Tests

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTransport } from '../transport';
import type { WireMessage } from '../types';

// ----------------------- BroadcastChannel shim -----------------------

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

function installBroadcast() {
	(globalThis as unknown as { BroadcastChannel: typeof InMemoryBC }).BroadcastChannel =
		InMemoryBC;
}

function uninstallBroadcast() {
	delete (globalThis as unknown as { BroadcastChannel?: unknown }).BroadcastChannel;
}

// ----------------------- WebSocket mock ------------------------------

interface FakeWSEventMap {
	open: Event;
	message: MessageEvent;
	close: CloseEvent;
	error: Event;
}
class FakeWebSocket {
	static lastInstance: FakeWebSocket | null = null;
	public url: string;
	private listeners: {
		[K in keyof FakeWSEventMap]?: Array<(ev: FakeWSEventMap[K]) => void>;
	} = {};
	public sent: string[] = [];
	public closed = false;
	public shouldThrowOnSend = false;
	constructor(url: string) {
		this.url = url;
		FakeWebSocket.lastInstance = this;
	}
	addEventListener<K extends keyof FakeWSEventMap>(
		type: K,
		cb: (ev: FakeWSEventMap[K]) => void
	): void {
		(this.listeners[type] ??= [] as Array<(ev: FakeWSEventMap[K]) => void>).push(cb);
	}
	send(data: string): void {
		if (this.shouldThrowOnSend) throw new Error('send failure');
		this.sent.push(data);
	}
	close(): void {
		this.closed = true;
		this.fire('close', new Event('close') as CloseEvent);
	}
	fire<K extends keyof FakeWSEventMap>(type: K, ev: FakeWSEventMap[K]): void {
		for (const cb of this.listeners[type] ?? []) {
			(cb as (ev: FakeWSEventMap[K]) => void)(ev);
		}
	}
}

function installWebSocket(): void {
	(globalThis as unknown as { WebSocket: typeof FakeWebSocket }).WebSocket = FakeWebSocket;
}

function uninstallWebSocket(): void {
	delete (globalThis as unknown as { WebSocket?: unknown }).WebSocket;
}

// ----------------------- Tests ---------------------------------------

describe('openTransport — BroadcastChannel branch', () => {
	beforeEach(() => {
		InMemoryBC.channels.clear();
		installBroadcast();
	});

	it('returns a broadcast handle and fans messages across instances', async () => {
		const aOnMessage = vi.fn();
		const bOnMessage = vi.fn();
		const a = openTransport({ sessionId: 's1', serverUrl: null, onMessage: aOnMessage });
		const b = openTransport({ sessionId: 's1', serverUrl: null, onMessage: bOnMessage });
		expect(a.kind).toBe('broadcast');
		const msg: WireMessage = {
			type: 'heartbeat',
			senderId: 'a',
			data: null,
			timestamp: 1
		};
		a.send(msg);
		await new Promise((r) => queueMicrotask(() => r(null)));
		expect(bOnMessage).toHaveBeenCalledWith(msg);
		expect(aOnMessage).not.toHaveBeenCalled();
		a.close();
		b.close();
	});

	it('onOpen is invoked asynchronously after construction', async () => {
		const onOpen = vi.fn();
		const h = openTransport({
			sessionId: 's2',
			serverUrl: null,
			onMessage: () => {},
			onOpen
		});
		await new Promise((r) => queueMicrotask(() => r(null)));
		expect(onOpen).toHaveBeenCalled();
		h.close();
	});

	it('send after close is a silent no-op', async () => {
		const onMessage = vi.fn();
		const a = openTransport({ sessionId: 's3', serverUrl: null, onMessage });
		const b = openTransport({ sessionId: 's3', serverUrl: null, onMessage });
		a.close();
		a.send({ type: 'heartbeat', senderId: 'a', data: null, timestamp: 1 });
		await new Promise((r) => queueMicrotask(() => r(null)));
		expect(onMessage).not.toHaveBeenCalled();
		b.close();
	});
});

describe('openTransport — WebSocket branch', () => {
	beforeEach(() => installWebSocket());
	afterEach(() => uninstallWebSocket());

	it('opens against the supplied server URL with session query', () => {
		openTransport({
			sessionId: 'sid-42',
			serverUrl: 'wss://example.com/ws',
			onMessage: () => {}
		});
		expect(FakeWebSocket.lastInstance?.url).toBe('wss://example.com/ws?session=sid-42');
	});

	it('onOpen fires when the socket opens', () => {
		const onOpen = vi.fn();
		openTransport({
			sessionId: 'sid',
			serverUrl: 'wss://x',
			onMessage: () => {},
			onOpen
		});
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		expect(onOpen).toHaveBeenCalled();
	});

	it('onMessage is invoked with parsed envelope', () => {
		const onMessage = vi.fn();
		openTransport({
			sessionId: 'sid',
			serverUrl: 'wss://x',
			onMessage
		});
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		FakeWebSocket.lastInstance?.fire('message', {
			data: JSON.stringify({
				type: 'heartbeat',
				senderId: 'p',
				data: null,
				timestamp: 1
			})
		} as MessageEvent);
		expect(onMessage).toHaveBeenCalledTimes(1);
		expect(onMessage.mock.calls[0][0].type).toBe('heartbeat');
	});

	it('onError fires on malformed JSON messages', () => {
		const onError = vi.fn();
		openTransport({
			sessionId: 'sid',
			serverUrl: 'wss://x',
			onMessage: () => {},
			onError
		});
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		FakeWebSocket.lastInstance?.fire('message', { data: 'not json' } as MessageEvent);
		expect(onError).toHaveBeenCalled();
	});

	it('send serialises the envelope to JSON', () => {
		const h = openTransport({ sessionId: 'sid', serverUrl: 'wss://x', onMessage: () => {} });
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		h.send({ type: 'heartbeat', senderId: 'p', data: { hello: 'world' }, timestamp: 1 });
		expect(FakeWebSocket.lastInstance?.sent[0]).toContain('"hello":"world"');
	});

	it('send before open is dropped (not queued)', () => {
		const h = openTransport({ sessionId: 'sid', serverUrl: 'wss://x', onMessage: () => {} });
		h.send({ type: 'heartbeat', senderId: 'p', data: null, timestamp: 1 });
		expect(FakeWebSocket.lastInstance?.sent).toHaveLength(0);
	});

	it('send failure routes through onError without crashing', () => {
		const onError = vi.fn();
		const h = openTransport({
			sessionId: 'sid',
			serverUrl: 'wss://x',
			onMessage: () => {},
			onError
		});
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		FakeWebSocket.lastInstance!.shouldThrowOnSend = true;
		h.send({ type: 'heartbeat', senderId: 'p', data: null, timestamp: 1 });
		expect(onError).toHaveBeenCalled();
	});

	it('close fires onClose and prevents further sends', () => {
		const onClose = vi.fn();
		const h = openTransport({
			sessionId: 'sid',
			serverUrl: 'wss://x',
			onMessage: () => {},
			onClose
		});
		FakeWebSocket.lastInstance?.fire('open', new Event('open'));
		h.close();
		expect(onClose).toHaveBeenCalled();
		expect(h.isConnected).toBe(false);
		h.send({ type: 'heartbeat', senderId: 'p', data: null, timestamp: 1 });
		// After close, isConnected=false → send is a no-op; sent list unchanged
		// (one earlier fake-open entry may exist from other tests, so verify by
		// checking no new JSON envelope was appended)
		expect(FakeWebSocket.lastInstance?.sent.every((s) => !s.includes('timestamp')) || FakeWebSocket.lastInstance?.sent.length === 0).toBeTruthy();
	});
});

describe('openTransport — no-op branch', () => {
	beforeEach(() => {
		uninstallBroadcast();
		uninstallWebSocket();
	});

	it('returns a noop transport when neither WebSocket nor BroadcastChannel is available', async () => {
		const onError = vi.fn();
		const h = openTransport({
			sessionId: 'sid',
			serverUrl: null,
			onMessage: () => {},
			onError
		});
		expect(h.kind).toBe('noop');
		expect(h.isConnected).toBe(false);
		await new Promise((r) => queueMicrotask(() => r(null)));
		expect(onError).toHaveBeenCalled();
		// send + close must be non-throwing no-ops
		expect(() => h.send({ type: 'heartbeat', senderId: 'p', data: null, timestamp: 1 })).not.toThrow();
		expect(() => h.close()).not.toThrow();
	});
});
