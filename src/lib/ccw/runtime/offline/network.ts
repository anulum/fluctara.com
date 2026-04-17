// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Network Listeners
//
// Deduplicated `online` / `offline` listener wiring. Markers on `window`
// allow hot reload (vi.resetModules) to replace stale closures without
// accumulating duplicate handlers across module reloads.

type Listener = () => void;

const ONLINE_MARKER = '__fluctara_offline_online';
const OFFLINE_MARKER = '__fluctara_offline_offline';

export interface NetworkListeners {
	online: Listener;
	offline: Listener;
}

export function wireNetworkListeners(handlers: {
	onOnline: () => void;
	onOffline: () => void;
}): NetworkListeners | null {
	if (typeof window === 'undefined') return null;
	const G = window as unknown as Record<string, EventListener | undefined>;
	if (G[ONLINE_MARKER]) {
		window.removeEventListener('online', G[ONLINE_MARKER] as EventListener);
	}
	if (G[OFFLINE_MARKER]) {
		window.removeEventListener('offline', G[OFFLINE_MARKER] as EventListener);
	}
	const online: Listener = () => handlers.onOnline();
	const offline: Listener = () => handlers.onOffline();
	window.addEventListener('online', online);
	window.addEventListener('offline', offline);
	G[ONLINE_MARKER] = online as EventListener;
	G[OFFLINE_MARKER] = offline as EventListener;
	return { online, offline };
}

export function removeNetworkListeners(listeners: NetworkListeners | null): void {
	if (typeof window === 'undefined' || !listeners) return;
	window.removeEventListener('online', listeners.online);
	window.removeEventListener('offline', listeners.offline);
}
