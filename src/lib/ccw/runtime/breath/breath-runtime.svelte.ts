// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Pacer Runtime (facade)
//
// Client-side breath-pacing state machine. A setInterval tick drives
// the `position` reactive state; the audio runtime is invoked on
// phase transitions for cue tones; haptics fire via navigator.vibrate
// when enabled.

import { startSessionAudioPlan, stopSessionAudioPlan } from '../audio-session/audio-session.svelte';
import {
	breathAmplitude,
	breathPositionAt,
	cycleDurationSec
} from './breath-timeline';
import { getBuiltInPattern } from './patterns';
import {
	BREATH_TICK_MS,
	DEFAULT_SESSION_DURATION_SEC,
	type BreathPattern,
	type BreathPhaseId,
	type BreathPosition,
	type SessionConfig
} from './types';

let pattern = $state<BreathPattern | null>(null);
let position = $state<BreathPosition | null>(null);
let playing = $state(false);
let paused = $state(false);
let sessionDurationSec = $state(DEFAULT_SESSION_DURATION_SEC);
let audioCuesEnabled = $state(true);
let hapticCuesEnabled = $state(false);
let cycleCount = $state(0);
let amplitude = $state(0);

let tickHandle: ReturnType<typeof setInterval> | null = null;
let sessionStartedAt = 0;
let pauseOffsetMs = 0;
let lastPauseAt = 0;
let lastPhase: BreathPhaseId | null = null;

function now(): number {
	return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function stopTimer(): void {
	if (tickHandle !== null) {
		clearInterval(tickHandle);
		tickHandle = null;
	}
}

function sessionElapsedMs(): number {
	if (!playing || paused || !pattern) return pauseOffsetMs;
	return now() - sessionStartedAt + pauseOffsetMs;
}

function fireHaptic(phase: BreathPhaseId): void {
	if (!hapticCuesEnabled || typeof navigator === 'undefined') return;
	const vibrator = (navigator as Navigator & {
		vibrate?: (pattern: number | readonly number[]) => boolean;
	}).vibrate;
	if (typeof vibrator !== 'function') return;
	const pattern: number | readonly number[] =
		phase === 'inhale' ? [50, 30, 50] : phase === 'exhale' ? 80 : 20;
	// Cast through unknown because the built-in Navigator.vibrate parameter
	// type (Iterable<number>) is stricter than the MDN signature.
	(vibrator as unknown as (p: number | readonly number[]) => boolean).call(navigator, pattern);
}

function fireAudioCue(phase: BreathPhaseId): void {
	if (!audioCuesEnabled) return;
	// Use the a11y-style feedback channel on phase transitions. The
	// main audio session plan can still be running in parallel; these
	// are short cue tones, not a layered track.
	try {
		if (phase === 'inhale') {
			void startSessionAudioPlan('breath-pacer-5');
		}
	} catch {
		/* audio runtime unavailable — silent */
	}
	void phase;
}

function tick(): void {
	if (!playing || paused || !pattern) return;
	const pos = breathPositionAt(pattern, sessionElapsedMs(), sessionDurationSec);
	if (!pos) return;
	position = pos;
	amplitude = breathAmplitude(pos);
	if (lastPhase !== pos.phase) {
		lastPhase = pos.phase;
		fireHaptic(pos.phase);
		if (pos.phase === 'inhale' && pos.cycleIndex > 0) {
			cycleCount = pos.cycleIndex;
		}
	}
	if (pos.remainingSec <= 0) {
		stopInternal();
	}
}

function stopInternal(): void {
	stopTimer();
	playing = false;
	paused = false;
}

export const breath = {
	get pattern(): BreathPattern | null { return pattern; },
	get position(): BreathPosition | null { return position; },
	get playing(): boolean { return playing; },
	get paused(): boolean { return paused; },
	get amplitude(): number { return amplitude; },
	get cycleCount(): number { return cycleCount; },
	get sessionDurationSec(): number { return sessionDurationSec; },
	get audioCuesEnabled(): boolean { return audioCuesEnabled; },
	get hapticCuesEnabled(): boolean { return hapticCuesEnabled; },
	get cycleDurationSec(): number {
		return pattern ? cycleDurationSec(pattern) : 0;
	},

	start(config: SessionConfig): void {
		pattern = config.pattern;
		sessionDurationSec = Math.max(1, config.durationSec);
		audioCuesEnabled = config.audioCuesEnabled;
		hapticCuesEnabled = config.hapticCuesEnabled;
		pauseOffsetMs = 0;
		sessionStartedAt = now();
		cycleCount = 0;
		lastPhase = null;
		playing = true;
		paused = false;
		fireAudioCue('inhale');
		if (tickHandle === null) tickHandle = setInterval(tick, BREATH_TICK_MS);
		tick();
	},

	startByPatternId(id: string, options: Partial<SessionConfig> = {}): BreathPattern {
		const p = getBuiltInPattern(id);
		if (!p) throw new Error(`unknown breath pattern: ${id}`);
		this.start({
			pattern: p,
			durationSec: options.durationSec ?? DEFAULT_SESSION_DURATION_SEC,
			audioCuesEnabled: options.audioCuesEnabled ?? true,
			hapticCuesEnabled: options.hapticCuesEnabled ?? false
		});
		return p;
	},

	pause(): void {
		if (!playing || paused) return;
		paused = true;
		lastPauseAt = now();
	},

	resume(): void {
		if (!playing || !paused) return;
		pauseOffsetMs += now() - lastPauseAt - (now() - sessionStartedAt);
		sessionStartedAt = now();
		paused = false;
	},

	stop(): void {
		stopInternal();
		pattern = null;
		position = null;
		amplitude = 0;
		cycleCount = 0;
		pauseOffsetMs = 0;
		lastPhase = null;
		try {
			stopSessionAudioPlan();
		} catch {
			/* audio runtime unavailable — silent */
		}
	},

	setAudioCuesEnabled(enabled: boolean): void {
		audioCuesEnabled = enabled;
		if (!enabled) {
			try {
				stopSessionAudioPlan();
			} catch {
				/* silent */
			}
		}
	},

	setHapticCuesEnabled(enabled: boolean): void {
		hapticCuesEnabled = enabled;
	}
};
