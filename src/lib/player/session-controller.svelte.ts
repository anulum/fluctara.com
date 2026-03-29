// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Controller
import { audioController } from '$lib/audio/controller';
import { WsChannel } from '$lib/api/ws';
import { entrainmentApi, audioApi, sessionsApi } from '$lib/api/endpoints';
import { session } from '$lib/stores/session.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import type { EntrainmentSnapshot, EVSSnapshot, Protocol, WsMessage } from '$lib/types/api';

let wsEntrainment: WsChannel | null = null;
let wsEvs: WsChannel | null = null;
let tickInterval: ReturnType<typeof setInterval> | null = null;
let audioBlob: Blob | null = null;
let sessionId: string | null = null;

export async function startSession(protocol: Protocol) {
	session.reset();
	session.protocol = protocol;
	session.playbackState = 'loading';

	try {
		await entrainmentApi.start(protocol.id);

		audioBlob = await audioApi.binaural({
			carrier_hz: 400,
			beat_hz: 10,
			duration_s: protocol.duration_s,
			amplitude: 0.8
		});

		const created = await sessionsApi.create(protocol.id);
		sessionId = created.id;

		await audioController.playWav(audioBlob);
		session.playbackState = 'playing';

		wsEntrainment = new WsChannel('/ws/entrainment');
		wsEntrainment.onmessage(onEntrainmentMsg);
		wsEntrainment.connect();

		wsEvs = new WsChannel('/ws/evs');
		wsEvs.onmessage(onEvsMsg);
		wsEvs.connect();

		tickInterval = setInterval(() => {
			session.elapsed += 0.5;
		}, 500);
	} catch (err) {
		session.playbackState = 'idle';
		addToast('Failed to start session', 'error');
	}
}

export function pauseSession() {
	audioController.pause();
	wsEntrainment?.send({ action: 'pause' });
	session.playbackState = 'paused';
	if (tickInterval) { clearInterval(tickInterval); tickInterval = null; }
}

export function resumeSession() {
	if (audioBlob) audioController.resume(audioBlob);
	wsEntrainment?.send({ action: 'resume' });
	session.playbackState = 'playing';
	tickInterval = setInterval(() => { session.elapsed += 0.5; }, 500);
}

export async function stopSession() {
	audioController.stop();
	wsEntrainment?.send({ action: 'stop' });
	wsEntrainment?.close();
	wsEvs?.close();
	wsEntrainment = null;
	wsEvs = null;

	if (tickInterval) { clearInterval(tickInterval); tickInterval = null; }

	if (sessionId) {
		try {
			await sessionsApi.update(sessionId, { duration_s: session.elapsed });
		} catch { /* best-effort persist */ }
	}

	session.playbackState = 'stopped';
	audioBlob = null;
	sessionId = null;
}

function onEntrainmentMsg(msg: WsMessage) {
	if (msg.type === 'entrainment_update' || msg.type === 'snapshot') {
		session.phase = msg.data as EntrainmentSnapshot;
	}
}

function onEvsMsg(msg: WsMessage) {
	if (msg.type === 'evs_update') {
		const snap = msg.data as EVSSnapshot;
		session.latestEvs = snap;
		session.evsScore = snap.evs_score;
		session.evsVerified = snap.is_verified;
	}
}
