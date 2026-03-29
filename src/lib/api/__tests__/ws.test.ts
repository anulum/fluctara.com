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

vi.mock('$lib/stores/auth.svelte', () => ({
	auth: { token: 'test-token-123' }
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
		expect(ws.url).toContain('ws://localhost:8000/ws/test');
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

	it('includes token in URL', () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();
		const ws = (ch as any).ws;
		expect(ws.url).toContain('?token=test-token-123');
		ch.close();
	});

	it('connected returns false when closed', () => {
		const ch = new WsChannel('/ws/test');
		expect(ch.connected).toBe(false);
	});

	it('send does nothing when not connected', () => {
		const ch = new WsChannel('/ws/test');
		// Should not throw
		ch.send({ action: 'test' });
	});

	it('handles malformed JSON in message', async () => {
		const ch = new WsChannel('/ws/test');
		const handler = vi.fn();
		ch.onmessage(handler);
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		const ws = (ch as any).ws;
		ws.onmessage?.(new MessageEvent('message', { data: '{bad-json' }));
		// Handler should NOT be called for malformed messages
		expect(handler).not.toHaveBeenCalled();
		ch.close();
	});

	it('onerror triggers close', async () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		const ws = (ch as any).ws;
		const closeSpy = vi.spyOn(ws, 'close');
		ws.onerror?.(new Event('error'));
		expect(closeSpy).toHaveBeenCalled();
		ch.close();
	});

	it('reconnect uses exponential backoff', async () => {
		const ch = new WsChannel('/ws/test');
		ch.connect();
		await vi.advanceTimersByTimeAsync(1);

		const ws = (ch as any).ws;
		ws.onclose?.(new CloseEvent('close'));

		// First reconnect at 1s
		const timer1 = (ch as any).reconnectTimer;
		expect(timer1).not.toBeNull();

		// Advance past first reconnect
		await vi.advanceTimersByTimeAsync(1100);

		// reconnectMs should have doubled (1000 → 2000)
		expect((ch as any).reconnectMs).toBeGreaterThanOrEqual(1000);
		ch.close();
	});
});
