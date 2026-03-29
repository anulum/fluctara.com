// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — WebSocket Channel
import { auth } from '$lib/stores/auth.svelte';
import { settings } from '$lib/stores/settings.svelte';
import type { WsMessage } from '$lib/types/api';

type MessageHandler = (msg: WsMessage) => void;

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 16000;

export class WsChannel {
	private ws: WebSocket | null = null;
	private handlers = new Set<MessageHandler>();
	private reconnectMs = RECONNECT_BASE_MS;
	private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
	private intentionallyClosed = false;

	constructor(private path: string) {}

	connect() {
		this.intentionallyClosed = false;
		const base = settings.apiUrl.replace(/^http/, 'ws');
		const token = auth.token ? `?token=${encodeURIComponent(auth.token)}` : '';
		this.ws = new WebSocket(`${base}${this.path}${token}`);

		this.ws.onopen = () => {
			this.reconnectMs = RECONNECT_BASE_MS;
		};

		this.ws.onmessage = (ev) => {
			try {
				const msg: WsMessage = JSON.parse(ev.data);
				for (const h of this.handlers) h(msg);
			} catch { /* malformed message */ }
		};

		this.ws.onclose = () => {
			if (!this.intentionallyClosed) this.scheduleReconnect();
		};

		this.ws.onerror = () => {
			this.ws?.close();
		};
	}

	send(data: unknown) {
		if (this.ws?.readyState === WebSocket.OPEN) {
			this.ws.send(JSON.stringify(data));
		}
	}

	onmessage(handler: MessageHandler) {
		this.handlers.add(handler);
		return () => { this.handlers.delete(handler); };
	}

	close() {
		this.intentionallyClosed = true;
		if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
		this.ws?.close();
		this.ws = null;
	}

	get connected() {
		return this.ws?.readyState === WebSocket.OPEN;
	}

	private scheduleReconnect() {
		this.reconnectTimer = setTimeout(() => {
			this.reconnectMs = Math.min(this.reconnectMs * 2, RECONNECT_MAX_MS);
			this.connect();
		}, this.reconnectMs);
	}
}
