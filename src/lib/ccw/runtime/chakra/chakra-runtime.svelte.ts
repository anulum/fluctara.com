// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chakra Meditation Runtime
//
// Reactive facade that runs a fixed-duration meditation on a single
// chakra, playing a pure solfeggio tone at the chakra's frequency via
// the audio session-graph runtime. The runtime keeps an elapsed-time
// getter so the UI can render a countdown without managing its own
// setInterval.

import { startSessionAudioPlan, stopSessionAudioPlan } from '../audio-session/audio-session.svelte';
import type { SessionPlan } from '../audio/types';
import { CHAKRAS, getChakra, type ChakraEntry } from './catalogue';

const TICK_MS = 250;
const DEFAULT_DURATION_SEC = 180;

let active = $state<ChakraEntry | null>(null);
let durationSec = $state(DEFAULT_DURATION_SEC);
let elapsedSec = $state(0);
let playing = $state(false);

let startedAt = 0;
let tickHandle: ReturnType<typeof setInterval> | null = null;

function now(): number {
	return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function stopTimer(): void {
	if (tickHandle !== null) {
		clearInterval(tickHandle);
		tickHandle = null;
	}
}

function planForChakra(chakra: ChakraEntry, duration: number): SessionPlan {
	return {
		id: `chakra-${chakra.id}`,
		name: `${chakra.english} meditation`,
		description: `Solfeggio ${chakra.frequencyHz} Hz at ${chakra.sanskrit}`,
		targetLayer: chakra.scpnLayers[0] ?? 7,
		scenes: [
			{
				id: 'chakra-tone',
				label: chakra.english,
				durationMs: Math.max(30, duration) * 1000,
				transitionInMs: 2_000,
				transitionCurve: 'raised-cosine',
				body: {
					type: 'solfeggio',
					frequencyHz: chakra.frequencyHz,
					amplitude: 0.6
				}
			}
		],
		loop: false,
		masterVolume: 0.75
	};
}

function tick(): void {
	if (!playing || !active) return;
	elapsedSec = Math.min(durationSec, (now() - startedAt) / 1000);
	if (elapsedSec >= durationSec) {
		stopInternal();
	}
}

function stopInternal(): void {
	stopTimer();
	playing = false;
	try {
		stopSessionAudioPlan();
	} catch {
		/* audio runtime unavailable */
	}
}

export const chakra = {
	get chakras(): ReadonlyArray<ChakraEntry> { return CHAKRAS; },
	get active(): ChakraEntry | null { return active; },
	get playing(): boolean { return playing; },
	get elapsedSec(): number { return elapsedSec; },
	get durationSec(): number { return durationSec; },
	get remainingSec(): number { return Math.max(0, durationSec - elapsedSec); },
	get progress(): number {
		return durationSec > 0 ? Math.min(1, elapsedSec / durationSec) : 0;
	},

	start(chakraId: string, durationSecOverride: number = DEFAULT_DURATION_SEC): ChakraEntry {
		const entry = getChakra(chakraId);
		if (!entry) throw new Error(`unknown chakra: ${chakraId}`);
		stopInternal();
		active = entry;
		durationSec = Math.max(30, durationSecOverride);
		elapsedSec = 0;
		startedAt = now();
		playing = true;
		try {
			void startSessionAudioPlan(planForChakra(entry, durationSec));
		} catch {
			/* audio runtime unavailable — timer still runs */
		}
		tickHandle = setInterval(tick, TICK_MS);
		return entry;
	},

	stop(): void {
		stopInternal();
		active = null;
		elapsedSec = 0;
	}
};
