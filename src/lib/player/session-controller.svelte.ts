// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Controller
import { WsChannel } from '$lib/api/ws';
import { audioApi, evsApi, sessionsApi } from '$lib/api/endpoints';
import { audioFeed } from '$lib/ccw/runtime/audio-feed/audio-feed.svelte';
import {
	crossfadeSharedAudioBlob,
	pauseSharedAudioPlayback,
	playSharedAudioBlob,
	resumeSharedAudioPlayback,
	stopSharedAudioPlayback
} from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
import { session } from '$lib/stores/session.svelte';
import { settings } from '$lib/stores/settings.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import { devicesRuntime } from '$lib/ccw/runtime/devices/devices-runtime.svelte';
import type { AudioParams, EVSSessionSummary, Protocol, WsMessage } from '$lib/types/api';

let wsEntrainment: WsChannel | null = null;
let wsEvs: WsChannel | null = null;
let wsClosedLoop: WsChannel | null = null;
let tickInterval: ReturnType<typeof setInterval> | null = null;
let biometricFeedInterval: ReturnType<typeof setInterval> | null = null;
let lastSentCoherence: number | null = null;
let audioBlob: Blob | null = null;
let sessionId: string | null = null;
let currentAudioParams: AudioParams | null = null;
let queuedAudioChunk: { blob: Blob; params: AudioParams } | null = null;
let audioChunkStartedAt = 0;
let nextSnapshotAt = 2;
let audioRefreshPromise: Promise<void> | null = null;
let audioRetryAfterElapsed = 0;

const AUDIO_CHUNK_S = 30;
const AUDIO_PREFETCH_LEAD_S = 4;
const AUDIO_SWAP_LEAD_S = 0.8;
const AUDIO_CROSSFADE_S = 0.6;
const AUDIO_MIN_STABLE_S = 5;
const AUDIO_REFRESH_RETRY_S = 2;
const DEFAULT_CARRIER_HZ = 400;
const DEFAULT_AMPLITUDE = 0.8;
const AUDIO_PARAM_TOLERANCE = 0.05;

function deriveEvsGrade(score: number, verifiedPct: number): string {
	if (score >= 80 && verifiedPct >= 70) return 'A';
	if (score >= 60 && verifiedPct >= 50) return 'B';
	if (score >= 40 && verifiedPct >= 30) return 'C';
	if (score >= 20) return 'D';
	return 'F';
}

function buildFallbackSummary(): EVSSessionSummary {
	const scoredSamples = session.recordingTimeline
		.map((sample) => sample.evs_score)
		.filter((score): score is number => typeof score === 'number');
	const evsAvg = scoredSamples.length > 0
		? scoredSamples.reduce((total, score) => total + score, 0) / scoredSamples.length
		: session.evsScore;
	const evsPeak = scoredSamples.length > 0 ? Math.max(...scoredSamples) : session.evsScore;
	const verifiedSamples = session.recordingTimeline.filter((sample) => sample.evs_verified).length;
	const snapshotCount = session.recordingTimeline.length;
	const timeVerifiedPct = snapshotCount > 0
		? (verifiedSamples / snapshotCount) * 100
		: (session.evsVerified ? 100 : 0);

	return {
		evs_avg: evsAvg,
		evs_peak: evsPeak,
		evs_grade: deriveEvsGrade(evsAvg, timeVerifiedPct),
		time_verified_pct: timeVerifiedPct,
		snapshot_count: snapshotCount,
		duration_s: session.elapsed
	};
}

function beatHzFor(protocol: Protocol): number {
	return protocol.category === 'delta' ? 2
		: protocol.category === 'theta' ? 6
		: protocol.category === 'alpha' ? 10
		: protocol.category === 'focus' ? 14
		: 10;
}

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function desiredAudioParams(protocol: Protocol): AudioParams {
	return {
		carrier_hz: session.phase?.carrier_hz && session.phase.carrier_hz > 0
			? session.phase.carrier_hz
			: DEFAULT_CARRIER_HZ,
		beat_hz: session.phase?.target_hz && session.phase.target_hz > 0
			? session.phase.target_hz
			: beatHzFor(protocol),
		duration_s: AUDIO_CHUNK_S,
		amplitude: clamp(session.phase?.intensity ?? DEFAULT_AMPLITUDE, 0.05, 1),
		sample_rate: settings.audioSampleRate,
		bit_depth: settings.audioBitDepth
	};
}

function approxEqual(a: number | undefined, b: number | undefined): boolean {
	return Math.abs((a ?? 0) - (b ?? 0)) < AUDIO_PARAM_TOLERANCE;
}

function sameAudioParams(a: AudioParams | null, b: AudioParams | null): boolean {
	if (!a || !b) return false;
	return approxEqual(a.carrier_hz, b.carrier_hz)
		&& approxEqual(a.beat_hz, b.beat_hz)
		&& approxEqual(a.duration_s, b.duration_s)
		&& approxEqual(a.amplitude, b.amplitude);
}

async function fetchAudioChunk(params: AudioParams): Promise<{ blob: Blob; params: AudioParams }> {
	const blob = await audioApi.binaural(params);
	return { blob, params };
}

async function playAudioChunk(chunk: { blob: Blob; params: AudioParams }) {
	audioBlob = chunk.blob;
	currentAudioParams = chunk.params;
	audioChunkStartedAt = session.elapsed;
	queuedAudioChunk = null;
	if (audioFeed.playing) {
		await crossfadeSharedAudioBlob(chunk.blob, AUDIO_CROSSFADE_S, `session chunk: ${session.protocol?.id ?? 'unknown'}`);
	} else {
		await playSharedAudioBlob(chunk.blob, `session chunk: ${session.protocol?.id ?? 'unknown'}`);
	}
}

async function maintainAudioStream(forceImmediate = false) {
	if (!session.protocol || session.playbackState !== 'playing') return;

	const desiredParams = desiredAudioParams(session.protocol);
	const chunkAge = Math.max(0, session.elapsed - audioChunkStartedAt);
	const paramsChanged = !sameAudioParams(currentAudioParams, desiredParams);
	const nearBoundary = chunkAge >= AUDIO_CHUNK_S - AUDIO_PREFETCH_LEAD_S;

	if (
		(forceImmediate || paramsChanged || nearBoundary)
		&& (!queuedAudioChunk || !sameAudioParams(queuedAudioChunk.params, desiredParams))
	) {
		if (session.elapsed < audioRetryAfterElapsed) return;
		try {
			queuedAudioChunk = await fetchAudioChunk(desiredParams);
			audioRetryAfterElapsed = 0;
		} catch {
			audioRetryAfterElapsed = session.elapsed + AUDIO_REFRESH_RETRY_S;
			return;
		}
	}

	const shouldSwapForPhase = paramsChanged && chunkAge >= AUDIO_MIN_STABLE_S;
	const shouldSwapForBoundary = chunkAge >= AUDIO_CHUNK_S - AUDIO_SWAP_LEAD_S;
	if (queuedAudioChunk && (forceImmediate || shouldSwapForPhase || shouldSwapForBoundary)) {
		await playAudioChunk(queuedAudioChunk);
	}
}

function scheduleAudioMaintenance(forceImmediate = false) {
	if (audioRefreshPromise) return;
	audioRefreshPromise = maintainAudioStream(forceImmediate).finally(() => {
		audioRefreshPromise = null;
	});
}

function stopTicking() {
	if (tickInterval) {
		clearInterval(tickInterval);
		tickInterval = null;
	}
}

function startTicking() {
	stopTicking();
	tickInterval = setInterval(() => {
		session.elapsed = Math.round((session.elapsed + 0.5) * 10) / 10;
		wsEntrainment?.send({ action: 'tick', dt_s: 0.5 });

		if (session.elapsed + 1e-6 >= nextSnapshotAt) {
			session.captureSnapshot();
			nextSnapshotAt += 2;
		}

		if (session.protocol?.duration_s && session.elapsed + 1e-6 >= session.protocol.duration_s) {
			void stopSession();
			return;
		}

		scheduleAudioMaintenance();
	}, 500);
}

export async function startSession(protocol: Protocol) {
	session.reset();
	session.protocol = protocol;
	session.playbackState = 'loading';
	nextSnapshotAt = 2;
	audioRetryAfterElapsed = 0;
	currentAudioParams = null;
	queuedAudioChunk = null;
	audioChunkStartedAt = 0;

	try {
		// 1. Create DB session + open WS in parallel with the first audio chunk
		const initialAudioParams = desiredAudioParams(protocol);

		const [created, initialChunk] = await Promise.all([
			sessionsApi.create(protocol.id),
			fetchAudioChunk(initialAudioParams),
			evsApi.sessionStart(initialAudioParams.beat_hz).catch(() => undefined)
		]);

		sessionId = created.id;

		// 2. Connect WS channels
		wsEntrainment = new WsChannel('/ws/entrainment');
		wsEntrainment.onmessage(onEntrainmentMsg);
		wsEntrainment.connect();

		wsEvs = new WsChannel('/ws/evs');
		wsEvs.onmessage(onEvsMsg);
		wsEvs.connect();

		wsClosedLoop = new WsChannel('/ws/closedloop');
		wsClosedLoop.onmessage(onClosedLoopMsg);
		wsClosedLoop.connect();

		// 3. Wait for WS, then start entrainment engine
		await waitForConnection(wsEntrainment, 10000);
		wsEntrainment.send({ action: 'start', protocol_id: protocol.id });

		// Closed-loop arms biometric-driven frequency adaptation
		waitForConnection(wsClosedLoop, 5000)
			.then(() => wsClosedLoop?.send({ action: 'start' }))
			.catch(() => undefined);

		// 4. Play the first chunk and let the runtime keep rolling fresh chunks.
		await playAudioChunk(initialChunk);
		session.playbackState = 'playing';

		// 5. Tick the transport and keep the audio stream aligned with live phase updates.
		startTicking();
		startBiometricFeed();
	} catch (err) {
		const msg = err instanceof Error ? err.message : 'Unknown error';
		cleanup();
		void evsApi.sessionStop().catch(() => undefined);
		session.playbackState = 'idle';
		addToast(`Failed to start session: ${msg}`, 'error');
	}
}

export function pauseSession() {
	pauseSharedAudioPlayback();
	wsEntrainment?.send({ action: 'pause' });
	session.playbackState = 'paused';
	stopTicking();
}

export function resumeSession() {
	if (audioBlob) resumeSharedAudioPlayback(audioBlob);
	wsEntrainment?.send({ action: 'resume' });
	session.playbackState = 'playing';
	startTicking();
	scheduleAudioMaintenance();
}

export async function stopSession() {
	stopTicking();
	stopSharedAudioPlayback();
	wsEntrainment?.send({ action: 'stop' });

	if (session.protocol) {
		session.captureSnapshot();
	}

	let evsSummary: EVSSessionSummary | null = null;
	if (session.protocol) {
		try {
			evsSummary = await evsApi.sessionStop();
		} catch {
			evsSummary = buildFallbackSummary();
		}
		session.lastSummary = evsSummary;
	}

	if (sessionId) {
		const persistedSummary = evsSummary ?? buildFallbackSummary();

		try {
			await sessionsApi.update(sessionId, {
				duration_s: session.elapsed,
				evs_avg: persistedSummary.evs_avg,
				state: {
					completed: true,
					sample_count: persistedSummary.snapshot_count,
					time_verified_pct: persistedSummary.time_verified_pct,
					evs_grade: persistedSummary.evs_grade,
					evs_peak: persistedSummary.evs_peak
				}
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
	stopTicking();
	stopBiometricFeed();
	wsEntrainment?.close();
	wsEvs?.close();
	wsClosedLoop?.close();
	wsEntrainment = null;
	wsEvs = null;
	wsClosedLoop = null;
	audioBlob = null;
	sessionId = null;
	currentAudioParams = null;
	queuedAudioChunk = null;
	audioChunkStartedAt = 0;
	nextSnapshotAt = 2;
	audioRetryAfterElapsed = 0;
	audioRefreshPromise = null;
	lastSentCoherence = null;
}

function startBiometricFeed() {
	stopBiometricFeed();
	biometricFeedInterval = setInterval(() => {
		if (!wsClosedLoop?.connected || session.playbackState !== 'playing') return;
		const sample: Record<string, number> = {};
		const coh = devicesRuntime.hrvCoherence;
		if (coh != null) {
			// Only resend when coherence changes materially — avoids hammering
			// the coordinator with duplicate samples 2× / s.
			if (lastSentCoherence === null || Math.abs(coh - lastSentCoherence) > 0.02) {
				sample.hrv_coherence = coh;
				lastSentCoherence = coh;
			}
		}
		const rmssd = devicesRuntime.hrvRmssd;
		if (rmssd != null) sample.hr_rr_ms = rmssd;
		if (Object.keys(sample).length === 0) return;
		wsClosedLoop.send({ action: 'ingest', data: sample });
	}, 500);
}

function stopBiometricFeed() {
	if (biometricFeedInterval) {
		clearInterval(biometricFeedInterval);
		biometricFeedInterval = null;
	}
}

function onClosedLoopMsg(msg: WsMessage) {
	const m = msg as Record<string, unknown>;
	if (msg.type === 'frequency_update') {
		const newHz = Number(m.target_hz);
		if (!Number.isFinite(newHz) || newHz <= 0) return;
		session.phase = {
			...(session.phase ?? {
				phase_name: 'biometric',
				carrier_hz: DEFAULT_CARRIER_HZ,
				intensity: DEFAULT_AMPLITUDE,
				progress: 0,
				state: 'running',
				protocol_id: session.protocol?.id ?? '',
				elapsed_s: session.elapsed,
				phase_remaining_s: 0
			}),
			target_hz: newHz
		};
		if (session.playbackState === 'playing') {
			scheduleAudioMaintenance();
		}
	}
}

function onEntrainmentMsg(msg: WsMessage) {
	const m = msg as Record<string, unknown>;
	if (msg.type === 'started' || msg.type === 'phase_update' || msg.type === 'snapshot') {
		const snapshot = (m.snapshot ?? {}) as Record<string, unknown>;
		session.phase = {
			phase_name: (m.phase_name ?? snapshot.phase_name ?? '') as string,
			target_hz: (snapshot.beat_hz ?? m.target_hz ?? 0) as number,
			carrier_hz: (snapshot.carrier_hz ?? m.carrier_hz ?? 0) as number,
			intensity: (snapshot.volume ?? m.intensity ?? 0) as number,
			progress: (m.progress ?? 0) as number,
			state: (m.state ?? 'running') as string,
			protocol_id: (m.protocol_id ?? '') as string,
			elapsed_s: (snapshot.session_elapsed_s ?? 0) as number,
			phase_remaining_s: (snapshot.phase_remaining_s ?? m.phase_remaining_s ?? 0) as number
		};
		if (session.playbackState === 'playing') {
			scheduleAudioMaintenance();
		}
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
