// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Wire Transport (BroadcastChannel + WebSocket)
//
// Two transports live behind a single interface so the facade does not
// care which is active. `BroadcastChannelTransport` is the local / demo
// path used when no server URL is configured — it fans messages across
// browser tabs in the same origin. `WebSocketTransport` is the server
// path. `openTransport` picks one based on the session options.

import type { WireMessage } from './types';

export interface TransportHandle {
	kind: 'broadcast' | 'websocket' | 'noop';
	isConnected: boolean;
	send(message: WireMessage): void;
	close(): void;
}

export interface TransportOptions {
	sessionId: string;
	serverUrl?: string | null;
	onMessage: (message: WireMessage) => void;
	onOpen?: () => void;
	onClose?: () => void;
	onError?: (error: unknown) => void;
}

function openBroadcast(opts: TransportOptions): TransportHandle | null {
	if (typeof BroadcastChannel === 'undefined') return null;
	const channel = new BroadcastChannel(`fluctara_session_${opts.sessionId}`);
	let connected = true;
	channel.onmessage = (event: MessageEvent) => {
		opts.onMessage(event.data as WireMessage);
	};
	queueMicrotask(() => opts.onOpen?.());
	return {
		kind: 'broadcast',
		get isConnected() {
			return connected;
		},
		send(message: WireMessage) {
			if (!connected) return;
			channel.postMessage(message);
		},
		close() {
			connected = false;
			channel.close();
			opts.onClose?.();
		}
	};
}

function openWebSocket(opts: TransportOptions): TransportHandle {
	let connected = false;
	const url = `${opts.serverUrl}?session=${encodeURIComponent(opts.sessionId)}`;
	const ws = new WebSocket(url);
	ws.addEventListener('open', () => {
		connected = true;
		opts.onOpen?.();
	});
	ws.addEventListener('message', (event) => {
		try {
			const parsed = JSON.parse(event.data as string) as WireMessage;
			opts.onMessage(parsed);
		} catch (error) {
			opts.onError?.(error);
		}
	});
	ws.addEventListener('close', () => {
		connected = false;
		opts.onClose?.();
	});
	ws.addEventListener('error', (event) => {
		opts.onError?.(event);
	});
	return {
		kind: 'websocket',
		get isConnected() {
			return connected;
		},
		send(message: WireMessage) {
			if (!connected) return;
			try {
				ws.send(JSON.stringify(message));
			} catch (error) {
				opts.onError?.(error);
			}
		},
		close() {
			connected = false;
			try {
				ws.close();
			} catch {
				/* already closed */
			}
		}
	};
}

function noopTransport(opts: TransportOptions): TransportHandle {
	queueMicrotask(() => opts.onError?.(new Error('no transport available')));
	return {
		kind: 'noop',
		isConnected: false,
		send() {},
		close() {}
	};
}

/**
 * Pick the right transport for the runtime environment. When `serverUrl`
 * is set and non-empty, the WebSocket transport is used. Otherwise the
 * BroadcastChannel demo path is used. On environments that support
 * neither (SSR, old WebKit) a no-op transport is returned so calling
 * code does not have to branch.
 */
export function openTransport(opts: TransportOptions): TransportHandle {
	if (opts.serverUrl) return openWebSocket(opts);
	const bc = openBroadcast(opts);
	if (bc) return bc;
	return noopTransport(opts);
}
