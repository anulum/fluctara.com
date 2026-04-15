// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Store
import type { PlaybackState, EVSSnapshot, EVSSessionSummary, EntrainmentSnapshot, Protocol, RecordingSample } from '$lib/types/api';

let playbackState = $state<PlaybackState>('idle');
let elapsed = $state(0);
let evsScore = $state(0);
let evsVerified = $state(false);
let protocol = $state<Protocol | null>(null);
let phase = $state<EntrainmentSnapshot | null>(null);
let latestEvs = $state<EVSSnapshot | null>(null);
let lastSummary = $state<EVSSessionSummary | null>(null);
let recordingTimeline = $state<RecordingSample[]>([]);
let hrvRmssd = $state<number | null>(null);
let hrvCoherence = $state<number | null>(null);
let heartRate = $state<number | null>(null);
let eegBands = $state<{ delta: number; theta: number; alpha: number; beta: number; gamma: number } | null>(null);

export const session = {
	get playbackState() { return playbackState; },
	set playbackState(v: PlaybackState) { playbackState = v; },

	get elapsed() { return elapsed; },
	set elapsed(v: number) { elapsed = v; },

	get evsScore() { return evsScore; },
	set evsScore(v: number) { evsScore = v; },

	get evsVerified() { return evsVerified; },
	set evsVerified(v: boolean) { evsVerified = v; },

	get protocol() { return protocol; },
	set protocol(v: Protocol | null) { protocol = v; },

	get phase() { return phase; },
	set phase(v: EntrainmentSnapshot | null) { phase = v; },

	get latestEvs() { return latestEvs; },
	set latestEvs(v: EVSSnapshot | null) { latestEvs = v; },

	get lastSummary() { return lastSummary; },
	set lastSummary(v: EVSSessionSummary | null) { lastSummary = v; },

	get recordingTimeline() { return recordingTimeline; },
	set recordingTimeline(v: RecordingSample[]) { recordingTimeline = v; },

	get hrvRmssd() { return hrvRmssd; },
	set hrvRmssd(v: number | null) { hrvRmssd = v; },

	get hrvCoherence() { return hrvCoherence; },
	set hrvCoherence(v: number | null) { hrvCoherence = v; },

	get heartRate() { return heartRate; },
	set heartRate(v: number | null) { heartRate = v; },

	get eegBands() { return eegBands; },
	set eegBands(v: { delta: number; theta: number; alpha: number; beta: number; gamma: number } | null) { eegBands = v; },

	/** Capture a telemetry sample at the current elapsed time. */
	captureSnapshot(): RecordingSample {
		const p = phase as unknown as Record<string, unknown> | null;
		const sample: RecordingSample = {
			t_s: elapsed,
			evs_score: evsScore > 0 ? evsScore : null,
			evs_verified: evsVerified,
			phase_name: p ? (p.phase_name as string) ?? null : null,
			target_hz: p ? (p.target_hz as number) ?? null : null,
			carrier_hz: p ? (p.carrier_hz as number) ?? null : null,
			intensity: p ? (p.intensity as number) ?? null : null,
			hrv_rmssd: hrvRmssd,
			hrv_coherence: hrvCoherence,
			heart_rate: heartRate,
			eeg_delta: eegBands?.delta ?? null,
			eeg_theta: eegBands?.theta ?? null,
			eeg_alpha: eegBands?.alpha ?? null,
			eeg_beta: eegBands?.beta ?? null,
			eeg_gamma: eegBands?.gamma ?? null,
			extra: {},
		};
		recordingTimeline = [...recordingTimeline, sample];
		return sample;
	},

	reset() {
		playbackState = 'idle';
		elapsed = 0;
		evsScore = 0;
		evsVerified = false;
		protocol = null;
		phase = null;
		latestEvs = null;
		lastSummary = null;
		recordingTimeline = [];
		hrvRmssd = null;
		hrvCoherence = null;
		heartRate = null;
		eegBands = null;
	}
};
