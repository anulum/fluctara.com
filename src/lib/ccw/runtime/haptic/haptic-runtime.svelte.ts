// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Runtime Facade
//
// Drives `navigator.vibrate` from a declarative `HapticPattern`.
// Keeps the last pattern for UI display; cancelling the current
// vibration on stop(); no-op on devices without vibration support.

import { buildVibratePattern, sequenceDurationMs } from './pattern-builder';
import type { HapticPattern } from './types';

let active = $state<HapticPattern | null>(null);
let lastSequence = $state<number[]>([]);
let supported = $state(false);
let playing = $state(false);

let stopTimeout: ReturnType<typeof setTimeout> | null = null;
let initialised = false;

function detectSupport(): boolean {
	if (typeof navigator === 'undefined') return false;
	const vibrator = (
		navigator as Navigator & { vibrate?: (p: number | readonly number[]) => boolean }
	).vibrate;
	return typeof vibrator === 'function';
}

function ensureInit(): void {
	if (initialised) return;
	supported = detectSupport();
	initialised = true;
}

function invokeVibrate(pattern: number | number[]): boolean {
	if (typeof navigator === 'undefined') return false;
	const vibrator = (
		navigator as Navigator & {
			vibrate?: (p: number | readonly number[]) => boolean;
		}
	).vibrate;
	if (typeof vibrator !== 'function') return false;
	try {
		return (vibrator as unknown as (p: number | readonly number[]) => boolean).call(
			navigator,
			pattern
		);
	} catch {
		return false;
	}
}

export const haptic = {
	get active(): HapticPattern | null {
		ensureInit();
		return active;
	},
	get lastSequence(): ReadonlyArray<number> {
		ensureInit();
		return lastSequence;
	},
	get supported(): boolean {
		ensureInit();
		return supported;
	},
	get playing(): boolean {
		ensureInit();
		return playing;
	},
	get totalSequenceMs(): number {
		ensureInit();
		return sequenceDurationMs(lastSequence);
	},

	start(pattern: HapticPattern): boolean {
		ensureInit();
		const sequence = buildVibratePattern(pattern);
		active = pattern;
		lastSequence = sequence;
		if (!supported) {
			playing = false;
			return false;
		}
		const ok = invokeVibrate(sequence);
		playing = ok;
		if (stopTimeout !== null) {
			clearTimeout(stopTimeout);
			stopTimeout = null;
		}
		if (ok) {
			stopTimeout = setTimeout(() => {
				playing = false;
				stopTimeout = null;
			}, sequenceDurationMs(sequence));
		}
		return ok;
	},

	stop(): void {
		ensureInit();
		if (stopTimeout !== null) {
			clearTimeout(stopTimeout);
			stopTimeout = null;
		}
		if (supported) invokeVibrate(0);
		playing = false;
		active = null;
	}
};
