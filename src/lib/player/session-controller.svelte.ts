// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Controller
import { audioController } from '$lib/audio/controller';
import { WsChannel } from '$lib/api/ws';
import { audioApi, sessionsApi } from '$lib/api/endpoints';
import { session } from '$lib/stores/session.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import type { Protocol, WsMessage } from '$lib/types/api';

let wsEntrainment: WsChannel | null = null;
let wsEvs: WsChannel | null = null;
let tickInterval: ReturnType<typeof setInterval> | null = null;
let audioBlob: Blob | null = null;
let sessionId: string | null = null;
let pendingProtocol: Protocol | null = null;

export async function startSession(protocol: Protocol) {
	session.reset();
	session.protocol = protocol;
	session.playbackState = 'loading';
	pendingProtocol = protocol;

	try {
		// Generate audio
		audioBlob = await audioApi.binaural({
			carrier_hz: 400,
			beat_hz: protocol.category === 'delta' ? 2 : protocol.category === 'theta' ? 6 : 10,
			duration_s: protocol.duration_s,
			amplitude: 0.8
		});

		// Persist session to DB
		const created = await sessionsApi.create(protocol.id);
		sessionId = created.id;

		// Open WS channels — entrainment engine starts via WS action
		wsEntrainment = new WsChannel('/ws/entrainment');
		wsEntrainment.onmessage(onEntrainmentMsg);
		wsEntrainment.connect();

		wsEvs = new WsChannel('/ws/evs');
		wsEvs.onmessage(onEvsMsg);
		wsEvs.connect();

		// Wait for WS to connect, then send start action
		await waitForConnection(wsEntrainment, 3000);
		wsEntrainment.send({ action: 'start', protocol_id: protocol.id });

		// Play audio
		await audioController.playWav(audioBlob);
		session.playbackState = 'playing';

		// Tick every 500ms — sends tick to WS engine and increments elapsed
		tickInterval = setInterval(() => {
			session.elapsed += 0.5;
			wsEntrainment?.send({ action: 'tick', dt_s: 0.5 });
		}, 500);
	} catch (err) {
		cleanup();
		session.playbackState = 'idle';
		addToast('Failed to start session', 'error');
	}
}

export function pauseSession() {
	audioController.pause();
	wsEntrainment?.send({ action: 'pause' });
	session.playbackState = 'paused';
	if (tickInterval) {
		clearInterval(tickInterval);
		tickInterval = null;
	}
}

export function resumeSession() {
	if (audioBlob) audioController.resume(audioBlob);
	wsEntrainment?.send({ action: 'resume' });
	session.playbackState = 'playing';
	tickInterval = setInterval(() => {
		session.elapsed += 0.5;
		wsEntrainment?.send({ action: 'tick', dt_s: 0.5 });
	}, 500);
}

export async function stopSession() {
	audioController.stop();
	wsEntrainment?.send({ action: 'stop' });

	if (sessionId) {
		try {
			await sessionsApi.update(sessionId, {
				duration_s: session.elapsed,
				evs_avg: session.evsScore,
				state: { completed: true }
			});
		} catch {
			/* best-effort persist */
		}
	}

	cleanup();
	session.playbackState = 'stopped';
}

function cleanup() {
	if (tickInterval) {
		clearInterval(tickInterval);
		tickInterval = null;
	}
	wsEntrainment?.close();
	wsEvs?.close();
	wsEntrainment = null;
	wsEvs = null;
	audioBlob = null;
	sessionId = null;
	pendingProtocol = null;
}

function onEntrainmentMsg(msg: WsMessage) {
	if (msg.type === 'started') {
		// Engine confirmed start
	} else if (msg.type === 'phase_update' || msg.type === 'snapshot') {
		if (msg.data) {
			session.phase = msg.data;
		} else if (msg.snapshot) {
			session.phase = msg.snapshot;
		}
	} else if (msg.type === 'stopped') {
		// Engine confirmed stop
	} else if (msg.type === 'error') {
		addToast(`Entrainment: ${msg.msg || 'unknown error'}`, 'error');
	}
}

function onEvsMsg(msg: WsMessage) {
	if (msg.type === 'evs_snapshot' || msg.type === 'evs_update') {
		const snap = msg.data ?? msg;
		if (snap.evs_score !== undefined) {
			session.latestEvs = snap;
			session.evsScore = snap.evs_score;
			session.evsVerified = snap.is_verified ?? false;
		}
	} else if (msg.type === 'session_summary') {
		const summary = msg.data ?? msg;
		if (summary.evs_avg !== undefined) {
			session.evsScore = summary.evs_avg;
		}
	}
}

function waitForConnection(channel: WsChannel, timeoutMs: number): Promise<void> {
	return new Promise((resolve, reject) => {
		const start = Date.now();
		const check = () => {
			if (channel.connected) {
				resolve();
			} else if (Date.now() - start > timeoutMs) {
				reject(new Error('WebSocket connection timeout'));
			} else {
				setTimeout(check, 50);
			}
		};
		check();
	});
}
