// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Runtime Facade
import { audioApi, evsApi } from '$lib/api/endpoints';
import { playSharedAudioBlob } from '$lib/ccw/runtime/audio-feed/audio-playback.svelte';
import { pauseSession, resumeSession, startSession, stopSession } from '$lib/player/session-controller.svelte';
import { session } from '$lib/stores/session.svelte';
import type { Protocol, RecordingSample } from '$lib/types/api';

const GENERATIVE_AUDIO_DURATION_S = 10;

function formatElapsed(seconds: number): string {
	const total = Math.max(0, Math.round(seconds));
	const mins = Math.floor(total / 60);
	const secs = total % 60;
	return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatDuration(seconds: number): string {
	const totalMinutes = Math.max(0, Math.floor(seconds / 60));
	if (totalMinutes >= 60) {
		return `${Math.floor(totalMinutes / 60)}h ${totalMinutes % 60}m`;
	}
	return `${totalMinutes} min`;
}

function beatHzFor(protocol: Protocol): number {
	if (protocol.category === 'delta') return 2;
	if (protocol.category === 'theta') return 6;
	if (protocol.category === 'alpha') return 10;
	if (protocol.category === 'focus') return 14;
	return 10;
}

export const sessionRuntime = {
	get playbackState() {
		return session.playbackState;
	},

	get isIdle() {
		return session.playbackState === 'idle';
	},

	get isLoading() {
		return session.playbackState === 'loading';
	},

	get isActive() {
		return session.playbackState === 'playing' || session.playbackState === 'paused';
	},

	get statusLabel() {
		return session.playbackState === 'idle' ? 'standby' : session.playbackState;
	},

	get protocol() {
		return session.protocol;
	},

	get protocolLabel() {
		return session.protocol?.name ?? session.protocol?.id ?? 'No protocol loaded';
	},

	get protocolCategoryLabel() {
		return session.protocol?.category ?? 'No category';
	},

	get protocolDurationSeconds() {
		return session.protocol?.duration_s ?? 0;
	},

	get protocolDurationLabel() {
		return formatDuration(session.protocol?.duration_s ?? 0);
	},

	get phaseLabel() {
		return session.phase?.phase_name ?? 'Awaiting phase sync';
	},

	get phase() {
		return session.phase;
	},

	get phaseProgress() {
		return session.phase?.progress ?? 0;
	},

	get phaseProgressPercent() {
		return Math.min(100, Math.max(0, (session.phase?.progress ?? 0) * 100));
	},

	get phaseTargetLabel() {
		return session.phase?.target_hz ? `${session.phase.target_hz.toFixed(1)} Hz` : 'Awaiting target';
	},

	get phaseCarrierLabel() {
		return session.phase?.carrier_hz ? `${session.phase.carrier_hz.toFixed(0)} Hz` : 'Carrier pending';
	},

	get phaseRemainingSeconds() {
		return session.phase?.phase_remaining_s ?? 0;
	},

	get phaseRemainingLabel() {
		return session.phase?.phase_remaining_s ? `${formatElapsed(session.phase.phase_remaining_s)} remaining` : '...';
	},

	get intensityPercent() {
		return Math.round((session.phase?.intensity ?? 0) * 100);
	},

	get elapsedSeconds() {
		return session.elapsed;
	},

	get elapsedLabel() {
		return formatElapsed(session.elapsed);
	},

	get evsScore() {
		return session.evsScore;
	},

	get evsVerified() {
		return session.evsVerified;
	},

	get evsLabel() {
		return session.evsScore > 0 ? `${session.evsScore.toFixed(1)} EVS` : 'Awaiting EVS';
	},

	get verificationLabel() {
		return session.evsVerified ? 'Verified' : 'Unverified';
	},

	get progressPercent() {
		if (!session.protocol?.duration_s) return 0;
		return Math.min(100, (session.elapsed / session.protocol.duration_s) * 100);
	},

	get recordingTimeline() {
		return session.recordingTimeline;
	},

	get recordingCount() {
		return session.recordingTimeline.length;
	},

	get latestTelemetry() {
		return session.recordingTimeline.at(-1) ?? null;
	},

	get lastSummary() {
		return session.lastSummary;
	},

	get hasProof() {
		return Boolean(session.lastSummary) || session.playbackState === 'playing' || session.playbackState === 'paused';
	},

	get proofHref() {
		return session.lastSummary ? '/app/sessions' : '/app/player';
	},

	get proofTitle() {
		if (session.lastSummary) return 'Last entrainment proof';
		if (session.playbackState === 'playing' || session.playbackState === 'paused') return 'Live entrainment proof';
		return 'Entrainment proof standby';
	},

	get proofScore() {
		return session.lastSummary?.evs_avg ?? session.evsScore;
	},

	get proofScoreLabel() {
		if (session.lastSummary) return session.lastSummary.evs_avg.toFixed(0);
		return session.evsScore > 0 ? session.evsScore.toFixed(0) : '—';
	},

	get proofGradeLabel() {
		if (session.lastSummary) return session.lastSummary.evs_grade;
		if (session.playbackState === 'playing' || session.playbackState === 'paused') {
			return session.evsVerified ? 'Verified' : 'Live';
		}
		return 'Standby';
	},

	get proofVerifiedPercent() {
		if (session.lastSummary) return session.lastSummary.time_verified_pct;
		return session.evsVerified ? 100 : 0;
	},

	get proofVerifiedLabel() {
		if (session.lastSummary) return `${session.lastSummary.time_verified_pct.toFixed(0)}% verified`;
		if (session.playbackState === 'playing' || session.playbackState === 'paused') {
			return session.evsVerified ? 'Verified live' : 'Measuring now';
		}
		return 'Awaiting session';
	},

	get proofPeakLabel() {
		if (session.lastSummary) return `${session.lastSummary.evs_peak.toFixed(0)} peak`;
		return session.evsScore > 0 ? `${session.evsScore.toFixed(0)} live` : 'Peak pending';
	},

	get proofSnapshotCount() {
		return session.lastSummary?.snapshot_count ?? session.recordingTimeline.length;
	},

	get proofSamplesLabel() {
		return `${session.lastSummary?.snapshot_count ?? session.recordingTimeline.length} samples`;
	},

	get proofDurationLabel() {
		return formatElapsed(session.lastSummary?.duration_s ?? session.elapsed);
	},

	get proofTone() {
		if (session.lastSummary?.evs_grade === 'A' || session.lastSummary?.evs_grade === 'B') return 'verified';
		if (session.playbackState === 'playing' || session.playbackState === 'paused') return 'live';
		return 'standby';
	},

	get hrvRmssd() {
		return session.hrvRmssd;
	},

	get hrvCoherence() {
		return session.hrvCoherence;
	},

	get heartRate() {
		return session.heartRate;
	},

	get latestEvs() {
		return session.latestEvs;
	},

	get eegBands() {
		return session.eegBands;
	},

	prime(protocol: Protocol, playbackState: 'loading' | 'playing' | 'paused' = 'loading') {
		session.reset();
		session.protocol = protocol;
		session.playbackState = playbackState;
	},

	start(protocol: Protocol) {
		return startSession(protocol);
	},

	async startGenerative(protocol: Protocol) {
		sessionRuntime.prime(protocol);
		const beatHz = beatHzFor(protocol);
		await evsApi.sessionStart(beatHz).catch(() => undefined);
		try {
			const blob = await audioApi.generative({
				carrier_hz: 400,
				beat_hz: beatHz,
				duration_s: GENERATIVE_AUDIO_DURATION_S
			});
			await playSharedAudioBlob(blob, `session plan: ${protocol.id}`);
			session.playbackState = 'playing';
		} catch (error) {
			void evsApi.sessionStop().catch(() => undefined);
			session.reset();
			throw error;
		}
	},

	pause() {
		return pauseSession();
	},

	resume() {
		return resumeSession();
	},

	stop() {
		return stopSession();
	},

	captureSnapshot(): RecordingSample {
		return session.captureSnapshot();
	},

	reset() {
		session.reset();
	}
};
