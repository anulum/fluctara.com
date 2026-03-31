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

const AUDIO_CHUNK_S = 10;

export async function startSession(protocol: Protocol) {
	session.reset();
	session.protocol = protocol;
	session.playbackState = 'loading';

	try {
		// 1. Create DB session + open WS in parallel with short audio chunk
		const beatHz = protocol.category === 'delta' ? 2
			: protocol.category === 'theta' ? 6
			: protocol.category === 'alpha' ? 10
			: protocol.category === 'focus' ? 14
			: 10;

		const [created, blob] = await Promise.all([
			sessionsApi.create(protocol.id),
			audioApi.binaural({
				carrier_hz: 400,
				beat_hz: beatHz,
				duration_s: AUDIO_CHUNK_S,
				amplitude: 0.8
			})
		]);

		sessionId = created.id;
		audioBlob = blob;

		// 2. Connect WS channels
		wsEntrainment = new WsChannel('/ws/entrainment');
		wsEntrainment.onmessage(onEntrainmentMsg);
		wsEntrainment.connect();

		wsEvs = new WsChannel('/ws/evs');
		wsEvs.onmessage(onEvsMsg);
		wsEvs.connect();

		// 3. Wait for WS, then start entrainment engine
		await waitForConnection(wsEntrainment, 10000);
		wsEntrainment.send({ action: 'start', protocol_id: protocol.id });

		// 4. Play audio (loops the short chunk)
		await audioController.playWav(audioBlob);
		session.playbackState = 'playing';

		// 5. Tick every 500ms — capture telemetry every 2s
		let tickCount = 0;
		tickInterval = setInterval(() => {
			session.elapsed += 0.5;
			wsEntrainment?.send({ action: 'tick', dt_s: 0.5 });
			tickCount++;

			// Capture telemetry snapshot every 2s (4 ticks)
			if (tickCount % 4 === 0) {
				session.captureSnapshot();
			}

			// Re-loop audio when chunk ends
			if (audioBlob && !audioController.isPlaying && session.playbackState === 'playing') {
				audioController.playWav(audioBlob);
			}
		}, 500);
	} catch (err) {
		const msg = err instanceof Error ? err.message : 'Unknown error';
		cleanup();
		session.playbackState = 'idle';
		addToast(`Failed to start session: ${msg}`, 'error');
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
		// Capture final snapshot
		session.captureSnapshot();

		try {
			await sessionsApi.update(sessionId, {
				duration_s: session.elapsed,
				evs_avg: session.evsScore,
				state: { completed: true, sample_count: session.recordingTimeline.length }
			});

			// Persist recording timeline
			if (session.recordingTimeline.length > 0) {
				await sessionsApi.addRecording(sessionId, session.recordingTimeline);
			}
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
}

function onEntrainmentMsg(msg: WsMessage) {
	const m = msg as Record<string, unknown>;
	if (msg.type === 'started' || msg.type === 'phase_update' || msg.type === 'snapshot') {
		const snapshot = (m.snapshot ?? {}) as Record<string, unknown>;
		session.phase = {
			phase_name: (m.phase_name ?? snapshot.phase_name ?? '') as string,
			target_hz: (snapshot.beat_hz ?? m.target_hz ?? 0) as number,
			intensity: (snapshot.volume ?? m.intensity ?? 0) as number,
			progress: (m.progress ?? 0) as number,
			state: (m.state ?? 'running') as string,
			protocol_id: (m.protocol_id ?? '') as string,
			elapsed_s: (snapshot.session_elapsed_s ?? 0) as number
		};
	} else if (msg.type === 'stopped') {
		// Engine confirmed stop
	} else if (msg.type === 'error') {
		addToast(`Entrainment: ${m.msg || 'unknown error'}`, 'error');
	}
}

function onEvsMsg(msg: WsMessage) {
	if (msg.type === 'evs_snapshot' || msg.type === 'evs_update') {
		const snap = msg.data ?? msg;
		if (snap && typeof snap === 'object' && 'evs_score' in snap) {
			const s = snap as Record<string, unknown>;
			session.latestEvs = s as unknown as import('$lib/types/api').EVSSnapshot;
			session.evsScore = Number(s.evs_score) || 0;
			session.evsVerified = Boolean(s.is_verified);
		}
	} else if (msg.type === 'session_summary') {
		const summary = msg.data ?? msg;
		if (summary && typeof summary === 'object' && 'evs_avg' in summary) {
			session.evsScore = Number((summary as Record<string, unknown>).evs_avg) || 0;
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
				setTimeout(check, 100);
			}
		};
		check();
	});
}
