// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Controller Tests
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('$lib/ccw/runtime/audio-feed/audio-feed.svelte', () => ({
	audioFeed: {
		get volume() { return 0.8; },
		get playing() { return false; },
		setVolume: vi.fn(),
		setOutputDevice: vi.fn()
	}
}));

vi.mock('$lib/ccw/runtime/audio-feed/audio-playback.svelte', () => ({
	playSharedAudioBlob: vi.fn().mockResolvedValue(undefined),
	crossfadeSharedAudioBlob: vi.fn().mockResolvedValue(undefined),
	pauseSharedAudioPlayback: vi.fn(),
	resumeSharedAudioPlayback: vi.fn(),
	stopSharedAudioPlayback: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	entrainmentApi: {
		start: vi.fn().mockResolvedValue({}),
	},
	evsApi: {
		sessionStart: vi.fn().mockResolvedValue(undefined),
		sessionStop: vi.fn().mockResolvedValue({
			evs_avg: 68,
			evs_peak: 82,
			evs_grade: 'B',
			time_verified_pct: 64,
			snapshot_count: 12,
			duration_s: 120
		})
	},
	audioApi: {
		binaural: vi.fn().mockResolvedValue(new Blob(['audio']))
	},
	sessionsApi: {
		create: vi.fn().mockResolvedValue({ id: 'session-1' }),
		update: vi.fn().mockResolvedValue({}),
		addRecording: vi.fn().mockResolvedValue({})
	}
}));

const wsHandlers: Array<(msg: any) => void> = [];
vi.mock('$lib/api/ws', () => {
	class MockWsChannel {
		connect = vi.fn();
		close = vi.fn();
		send = vi.fn();
		get connected() { return true; }
		onmessage = vi.fn().mockImplementation((handler: (msg: any) => void) => {
			wsHandlers.push(handler);
			return () => {};
		});
		constructor(public path: string) {}
	}
	return { WsChannel: MockWsChannel };
});

vi.mock('$lib/stores/toast.svelte', () => ({
	addToast: vi.fn()
}));

vi.mock('$lib/stores/session.svelte', () => {
	let state = {
		playbackState: 'idle' as string,
		elapsed: 0,
		evsScore: 0,
		evsVerified: false,
		protocol: null as any,
		phase: null as any,
		latestEvs: null as any,
		lastSummary: null as any,
		recordingTimeline: [] as any[]
	};
	return {
		session: {
			get playbackState() { return state.playbackState; },
			set playbackState(v: string) { state.playbackState = v; },
			get elapsed() { return state.elapsed; },
			set elapsed(v: number) { state.elapsed = v; },
			get evsScore() { return state.evsScore; },
			set evsScore(v: number) { state.evsScore = v; },
			get evsVerified() { return state.evsVerified; },
			set evsVerified(v: boolean) { state.evsVerified = v; },
			get protocol() { return state.protocol; },
			set protocol(v: any) { state.protocol = v; },
			get phase() { return state.phase; },
			set phase(v: any) { state.phase = v; },
			get latestEvs() { return state.latestEvs; },
			set latestEvs(v: any) { state.latestEvs = v; },
			get lastSummary() { return state.lastSummary; },
			set lastSummary(v: any) { state.lastSummary = v; },
			get recordingTimeline() { return state.recordingTimeline; },
			set recordingTimeline(v: any[]) { state.recordingTimeline = v; },
			captureSnapshot: vi.fn().mockImplementation(() => {
				const snap = { t_s: state.elapsed, evs_score: state.evsScore };
				state.recordingTimeline.push(snap);
				return snap;
			}),
			reset() {
				state.playbackState = 'idle';
				state.elapsed = 0;
				state.evsScore = 0;
				state.evsVerified = false;
				state.protocol = null;
				state.phase = null;
				state.latestEvs = null;
				state.lastSummary = null;
				state.recordingTimeline = [];
			}
		}
	};
});

import { startSession, pauseSession, resumeSession, stopSession } from '../session-controller.svelte';
import { session } from '$lib/stores/session.svelte';
import {
	pauseSharedAudioPlayback,
	playSharedAudioBlob,
	resumeSharedAudioPlayback,
	stopSharedAudioPlayback
} from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
import { addToast } from '$lib/stores/toast.svelte';
import { audioApi, evsApi, sessionsApi } from '$lib/api/endpoints';

const mockProtocol = {
	id: 'p1',
	name: 'Focus',
	category: 'focus',
	duration_s: 1800,
	phase_count: 3
};

describe('session-controller', () => {
	beforeEach(() => {
		session.reset();
		wsHandlers.length = 0;
		vi.mocked(playSharedAudioBlob).mockClear();
		vi.mocked(stopSharedAudioPlayback).mockClear();
		vi.mocked(pauseSharedAudioPlayback).mockClear();
		vi.mocked(resumeSharedAudioPlayback).mockClear();
		vi.mocked(audioApi.binaural).mockClear();
		vi.mocked(audioApi.binaural).mockResolvedValue(new Blob(['audio']));
		vi.mocked(evsApi.sessionStart).mockClear();
		vi.mocked(evsApi.sessionStop).mockClear();
		vi.mocked(sessionsApi.update).mockClear();
		vi.mocked(sessionsApi.addRecording).mockClear();
	});

	afterEach(async () => {
		await stopSession();
		vi.useRealTimers();
	});

	it('startSession transitions to playing on success', async () => {
		await startSession(mockProtocol);
		expect(session.playbackState).toBe('playing');
	});

	it('startSession calls audioApi.binaural and shared audio feed playback', async () => {
		await startSession(mockProtocol);
		expect(audioApi.binaural).toHaveBeenCalled();
		expect(playSharedAudioBlob).toHaveBeenCalled();
	});

	it('startSession opens EVS tracking without blocking playback', async () => {
		await startSession(mockProtocol);
		expect(evsApi.sessionStart).toHaveBeenCalled();
		expect(session.playbackState).toBe('playing');
	});

	it('pauseSession stops audio + timer', async () => {
		await startSession(mockProtocol);
		pauseSession();
		expect(pauseSharedAudioPlayback).toHaveBeenCalled();
		expect(session.playbackState).toBe('paused');
	});

	it('stopSession cleans up', async () => {
		await startSession(mockProtocol);
		await stopSession();
		expect(stopSharedAudioPlayback).toHaveBeenCalled();
		expect(session.playbackState).toBe('stopped');
	});

	it('error on start falls back to idle', async () => {
		vi.mocked(audioApi.binaural).mockRejectedValueOnce(new Error('fail'));
		await startSession(mockProtocol);
		expect(session.playbackState).toBe('idle');
		expect(addToast).toHaveBeenCalledWith(
			expect.stringContaining('Failed to start session'), 'error'
		);
	});

	it('resumeSession resumes audio and resets state to playing', async () => {
		await startSession(mockProtocol);
		pauseSession();
		resumeSession();
		expect(resumeSharedAudioPlayback).toHaveBeenCalled();
		expect(session.playbackState).toBe('playing');
	});

	it('prefetches the next audio chunk before the first chunk reaches its swap boundary', async () => {
		vi.useFakeTimers();
		await startSession(mockProtocol);
		vi.mocked(playSharedAudioBlob).mockClear();

		await vi.advanceTimersByTimeAsync(26_000);

		expect(audioApi.binaural).toHaveBeenCalledTimes(2);
		expect(playSharedAudioBlob).toHaveBeenCalledTimes(0);
	});

	it('refreshes chunk generation from live phase parameters', async () => {
		vi.useFakeTimers();
		await startSession(mockProtocol);
		vi.mocked(playSharedAudioBlob).mockClear();

		const entrainmentHandler = wsHandlers[0];
		entrainmentHandler({
			type: 'phase_update',
			state: 'running',
			progress: 0.25,
			phase_name: 'deep-focus',
			snapshot: {
				beat_hz: 7.5,
				carrier_hz: 432,
				volume: 0.65,
				session_elapsed_s: 0,
				phase_remaining_s: 90
			}
		});

		await vi.advanceTimersByTimeAsync(3000);

		expect(audioApi.binaural).toHaveBeenLastCalledWith(
			expect.objectContaining({
				beat_hz: 7.5,
				carrier_hz: 432,
				amplitude: 0.65,
				duration_s: 30,
				sample_rate: 44_100,
				bit_depth: 16
			})
		);
		expect(playSharedAudioBlob).toHaveBeenCalledTimes(0);
	});

	it('resumeSession keeps telemetry snapshots flowing', async () => {
		vi.useFakeTimers();
		await startSession(mockProtocol);
		pauseSession();
		resumeSession();

		await vi.advanceTimersByTimeAsync(2000);

		expect(session.recordingTimeline).toHaveLength(1);
	});

	it('stopSession persists duration via sessionsApi.update', async () => {
		await startSession(mockProtocol);
		session.elapsed = 120;
		await stopSession();
		expect(sessionsApi.update).toHaveBeenCalledWith(
			'session-1',
			expect.objectContaining({ duration_s: 120 })
		);
	});

	it('stopSession stores the EVS proof summary', async () => {
		await startSession(mockProtocol);
		session.elapsed = 120;
		await stopSession();
		expect(evsApi.sessionStop).toHaveBeenCalled();
		expect(session.lastSummary).toEqual(expect.objectContaining({
			evs_avg: 68,
			evs_peak: 82,
			evs_grade: 'B',
			time_verified_pct: 64
		}));
	});

	it('stopSession handles update failure gracefully', async () => {
		vi.mocked(sessionsApi.update).mockRejectedValueOnce(new Error('fail'));
		await startSession(mockProtocol);
		await stopSession();
		expect(session.playbackState).toBe('stopped');
	});

	it('stopSession falls back to a derived EVS summary when EVS stop fails', async () => {
		vi.mocked(evsApi.sessionStop).mockRejectedValueOnce(new Error('fail'));
		await startSession(mockProtocol);
		session.elapsed = 90;
		session.evsScore = 55;
		session.evsVerified = true;
		session.recordingTimeline = [
			{ t_s: 10, evs_score: 40, evs_verified: true },
			{ t_s: 20, evs_score: 70, evs_verified: true }
		] as any[];
		await stopSession();
		expect(session.lastSummary).toEqual(expect.objectContaining({
			evs_avg: 55,
			evs_peak: 70,
			duration_s: 90
		}));
	});

	it('stopSession when no session started', async () => {
		await stopSession();
		expect(session.playbackState).toBe('stopped');
	});

	it('WS entrainment message updates session phase', async () => {
		await startSession(mockProtocol);
		const entrainmentHandler = wsHandlers[0];
		expect(entrainmentHandler).toBeDefined();
		entrainmentHandler({
			type: 'phase_update',
			state: 'running',
			progress: 0.5,
			phase_name: 'main',
			snapshot: { beat_hz: 10, carrier_hz: 174, volume: 0.7, phase_elapsed_s: 60, phase_remaining_s: 60, session_elapsed_s: 60 }
		});
		expect(session.phase).toBeDefined();
		expect(session.phase!.progress).toBe(0.5);
		expect(session.phase!.target_hz).toBe(10);
	});

	it('WS entrainment snapshot also updates phase', async () => {
		await startSession(mockProtocol);
		const handler = wsHandlers[0];
		handler({
			type: 'started',
			protocol_id: 'p1',
			snapshot: { beat_hz: 8, carrier_hz: 174, volume: 0.6, phase_elapsed_s: 0, phase_remaining_s: 120, session_elapsed_s: 0 }
		});
		expect(session.phase).toBeDefined();
		expect(session.phase!.target_hz).toBe(8);
	});

	it('WS EVS message updates EVS score and verified', async () => {
		await startSession(mockProtocol);
		const evsHandler = wsHandlers[1];
		expect(evsHandler).toBeDefined();
		evsHandler({
			type: 'evs_snapshot',
			data: { evs_score: 72.5, is_verified: true, confidence: 0.85, relative_increase: 0.3, peak_alignment: 0.8, band_dominance: 0.6, temporal_consistency: 0.7, target_hz: 10, peak_hz: 10.2, timestamp: 123 }
		});
		expect(session.evsScore).toBe(72.5);
		expect(session.evsVerified).toBe(true);
		expect(session.latestEvs).toBeDefined();
	});

	it('unrecognised WS message does not crash', async () => {
		await startSession(mockProtocol);
		const handler = wsHandlers[0];
		handler({ type: 'unknown_type', data: {} });
		expect(session.phase).toBeNull();
	});
});
