// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Controller Biometric Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const audioState = vi.hoisted(() => ({ playing: false }));
const audioControllerMock = vi.hoisted(() => ({
	playWav: vi.fn().mockImplementation(async () => {
		audioState.playing = true;
	}),
	crossfadeTo: vi.fn().mockResolvedValue(undefined),
	pause: vi.fn().mockImplementation(() => {
		audioState.playing = false;
	}),
	resume: vi.fn().mockImplementation(() => {
		audioState.playing = true;
	}),
	stop: vi.fn().mockImplementation(() => {
		audioState.playing = false;
	}),
	setVolume: vi.fn(),
	get isPlaying() {
		return audioState.playing;
	}
}));
const endpointMocks = vi.hoisted(() => ({
	audioApi: {
		binaural: vi.fn()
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
	sessionsApi: {
		create: vi.fn().mockResolvedValue({ id: 'session-1' }),
		update: vi.fn().mockResolvedValue({}),
		addRecording: vi.fn().mockResolvedValue({})
	}
}));
const devicesRuntimeMock = vi.hoisted(() => ({
	hrvCoherence: null as number | null,
	hrvRmssd: null as number | null
}));
const wsInstances = vi.hoisted(
	() => [] as Array<{ path: string; send: ReturnType<typeof vi.fn>; handler: (msg: any) => void }>
);

vi.mock('$lib/audio/controller', () => ({
	audioController: audioControllerMock
}));

vi.mock('$lib/api/endpoints', () => endpointMocks);

vi.mock('$lib/stores/settings.svelte', () => ({
	settings: { audioSampleRate: 44_100, audioBitDepth: 16 }
}));

vi.mock('$lib/stores/toast.svelte', () => ({
	addToast: vi.fn()
}));

vi.mock('$lib/ccw/runtime/devices/devices-runtime.svelte', () => ({
	devicesRuntime: devicesRuntimeMock
}));

const sessionState = vi.hoisted(() => ({
	playbackState: 'idle' as string,
	elapsed: 0,
	evsScore: 0,
	evsVerified: false,
	protocol: null as any,
	phase: null as any,
	latestEvs: null as any,
	lastSummary: null as any,
	recordingTimeline: [] as any[]
}));

vi.mock('$lib/stores/session.svelte', () => ({
	session: {
		get playbackState() { return sessionState.playbackState; },
		set playbackState(value: string) { sessionState.playbackState = value; },
		get elapsed() { return sessionState.elapsed; },
		set elapsed(value: number) { sessionState.elapsed = value; },
		get evsScore() { return sessionState.evsScore; },
		set evsScore(value: number) { sessionState.evsScore = value; },
		get evsVerified() { return sessionState.evsVerified; },
		set evsVerified(value: boolean) { sessionState.evsVerified = value; },
		get protocol() { return sessionState.protocol; },
		set protocol(value: any) { sessionState.protocol = value; },
		get phase() { return sessionState.phase; },
		set phase(value: any) { sessionState.phase = value; },
		get latestEvs() { return sessionState.latestEvs; },
		set latestEvs(value: any) { sessionState.latestEvs = value; },
		get lastSummary() { return sessionState.lastSummary; },
		set lastSummary(value: any) { sessionState.lastSummary = value; },
		get recordingTimeline() { return sessionState.recordingTimeline; },
		set recordingTimeline(value: any[]) { sessionState.recordingTimeline = value; },
		captureSnapshot: vi.fn().mockImplementation(() => {
			const snapshot = { t_s: sessionState.elapsed, evs_score: sessionState.evsScore };
			sessionState.recordingTimeline.push(snapshot);
			return snapshot;
		}),
		reset() {
			sessionState.playbackState = 'idle';
			sessionState.elapsed = 0;
			sessionState.evsScore = 0;
			sessionState.evsVerified = false;
			sessionState.protocol = null;
			sessionState.phase = null;
			sessionState.latestEvs = null;
			sessionState.lastSummary = null;
			sessionState.recordingTimeline = [];
		}
	}
}));

vi.mock('$lib/api/ws', () => {
	class MockWsChannel {
		connected = true;
		send = vi.fn();
		close = vi.fn();
		handler: (msg: any) => void = () => {};

		constructor(public path: string) {
			wsInstances.push(this);
		}

		connect = vi.fn();

		onmessage = vi.fn().mockImplementation((handler: (msg: any) => void) => {
			this.handler = handler;
			return () => {};
		});
	}

	return { WsChannel: MockWsChannel };
});

import { session } from '$lib/stores/session.svelte';
import { startSession, stopSession } from '../session-controller.svelte';

const protocol = {
	id: 'p1',
	name: 'Focus',
	category: 'focus',
	duration_s: 1_800,
	phase_count: 3
};

describe('session-controller biometric feed', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		session.reset();
		audioState.playing = false;
		wsInstances.length = 0;
		devicesRuntimeMock.hrvCoherence = 0.44;
		devicesRuntimeMock.hrvRmssd = 47;

		audioControllerMock.playWav.mockClear();
		audioControllerMock.crossfadeTo.mockClear();
		audioControllerMock.stop.mockClear();
		audioControllerMock.setVolume.mockClear();
		endpointMocks.audioApi.binaural.mockReset();
		endpointMocks.audioApi.binaural
			.mockResolvedValueOnce(new Blob(['chunk-1']))
			.mockResolvedValueOnce(new Blob(['chunk-2']));
		endpointMocks.evsApi.sessionStart.mockClear();
		endpointMocks.evsApi.sessionStop.mockClear();
		endpointMocks.sessionsApi.create.mockClear();
		endpointMocks.sessionsApi.update.mockClear();
		endpointMocks.sessionsApi.addRecording.mockClear();
	});

	afterEach(async () => {
		await stopSession();
		vi.useRealTimers();
	});

	it('sends biometric ingest updates and crossfades when a frequency_update arrives', async () => {
		await startSession(protocol as any);

		const closedLoop = wsInstances.find((ws) => ws.path === '/ws/closedloop');
		expect(closedLoop).toBeDefined();
		expect(closedLoop?.send).toHaveBeenCalledWith({ action: 'start' });

		await vi.advanceTimersByTimeAsync(500);

		expect(closedLoop?.send.mock.calls).toContainEqual([
			{ action: 'ingest', data: { hrv_coherence: 0.44, hr_rr_ms: 47 } }
		]);

		await vi.advanceTimersByTimeAsync(4_500);
		closedLoop?.handler({ type: 'frequency_update', target_hz: 13 });
		await Promise.resolve();
		await Promise.resolve();

		expect(session.phase?.target_hz).toBe(13);
		expect(endpointMocks.audioApi.binaural).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				beat_hz: 13,
				sample_rate: 44_100,
				bit_depth: 16
			})
		);

		await vi.advanceTimersByTimeAsync(500);
		await Promise.resolve();
		await Promise.resolve();

		expect(audioControllerMock.crossfadeTo).toHaveBeenCalledWith(expect.any(Blob), 0.6);
	});
});
