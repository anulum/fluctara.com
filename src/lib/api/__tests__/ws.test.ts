// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebSocket Channel Tests
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('$lib/stores/settings.svelte', () => ({
	settings: { apiUrl: 'http://localhost:8000' }
}));

import { WsChannel } from '../ws';

describe('WsChannel', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});

	it('swaps http to ws in URL', () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();

		// Access the internal ws to check URL
		const ws = (ch as any).ws;
		expect(ws.url).toBe('ws://localhost:8000/ws/test');
		ch.close();
	});

	it('broadcasts messages to handlers', async () => {
		const ch = new WsChannel('/ws/test');
		const handler = vi.fn();
		ch.onmessage(handler);
		ch.connect();

		// Simulate WebSocket open + message
		await vi.advanceTimersByTimeAsync(1);
		const ws = (ch as any).ws;
		const msg = { type: 'test', data: { val: 1 } };
		ws.onmessage?.(new MessageEvent('message', { data: JSON.stringify(msg) }));

		expect(handler).toHaveBeenCalledWith(msg);
		ch.close();
	});

	it('unsubscribe removes handler', async () => {
		const ch = new WsChannel('/ws/test');
		const handler = vi.fn();
		const unsub = ch.onmessage(handler);
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		unsub();

		const ws = (ch as any).ws;
		ws.onmessage?.(new MessageEvent('message', { data: JSON.stringify({ type: 'x', data: {} }) }));
		expect(handler).not.toHaveBeenCalled();
		ch.close();
	});

	it('schedules reconnect on unexpected close', async () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		const ws = (ch as any).ws;
		// Simulate unexpected close
		ws.onclose?.(new CloseEvent('close'));

		// Reconnect timer should be set
		expect((ch as any).reconnectTimer).not.toBeNull();
		ch.close();
	});

	it('does not reconnect after intentional close', async () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		ch.close();

		expect((ch as any).reconnectTimer).toBeNull();
		expect((ch as any).ws).toBeNull();
	});
});
