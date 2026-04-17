// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pre-baked Session Plans
//
// Mirrors the legacy CCW template library. Each plan is a closed-form
// arrangement of scenes: warmup (higher carrier, slower beat) → peak
// (target band) → taper (return to baseline). Carrier frequencies
// follow the Monroe Institute convention; beat frequencies match the
// target brainwave band.

import { scene } from './scene';
import { DEFAULT_MASTER_VOLUME, type SessionPlan } from './types';

function minutes(n: number): number {
	return n * 60_000;
}

/** 20-minute alpha focus session (8–12 Hz). */
export function alphaFocusPlan(): SessionPlan {
	return {
		id: 'alpha-focus-20',
		name: 'Alpha Focus (20 min)',
		description: 'Warmup → 10 Hz alpha peak → taper',
		targetLayer: 7,
		scenes: [
			scene('warmup', 'Warmup', {
				type: 'binaural',
				carrierHz: 200,
				beatHz: 12,
				amplitude: 0.6
			}, { durationMs: minutes(3) }),
			scene('peak', 'Alpha peak', {
				type: 'binaural',
				carrierHz: 200,
				beatHz: 10,
				amplitude: 0.7
			}, { durationMs: minutes(14) }),
			scene('taper', 'Taper', {
				type: 'binaural',
				carrierHz: 200,
				beatHz: 13,
				amplitude: 0.5
			}, { durationMs: minutes(3) })
		],
		loop: false,
		masterVolume: DEFAULT_MASTER_VOLUME
	};
}

/** 40-minute theta meditation session (4–7 Hz). */
export function thetaMeditationPlan(): SessionPlan {
	return {
		id: 'theta-meditation-40',
		name: 'Theta Meditation (40 min)',
		description: 'Deep 6 Hz theta with solfeggio sub-layer',
		targetLayer: 9,
		scenes: [
			scene('warmup', 'Warmup', {
				type: 'binaural',
				carrierHz: 180,
				beatHz: 10,
				amplitude: 0.55
			}, { durationMs: minutes(5) }),
			scene('descent', 'Descent', {
				type: 'binaural',
				carrierHz: 180,
				beatHz: 8,
				amplitude: 0.65
			}, { durationMs: minutes(5) }),
			scene('theta', 'Theta', {
				type: 'binaural',
				carrierHz: 180,
				beatHz: 6,
				amplitude: 0.75
			}, { durationMs: minutes(20) }),
			scene('solfeggio', '528 Hz layer', {
				type: 'solfeggio',
				frequencyHz: 528,
				amplitude: 0.4
			}, { durationMs: minutes(5) }),
			scene('return', 'Return', {
				type: 'binaural',
				carrierHz: 180,
				beatHz: 12,
				amplitude: 0.5
			}, { durationMs: minutes(5) })
		],
		loop: false,
		masterVolume: DEFAULT_MASTER_VOLUME
	};
}

/** 5-minute 4-7-8 breathing pacer (isochronic pulse at 0.167 Hz). */
export function breathPacerPlan(): SessionPlan {
	return {
		id: 'breath-pacer-5',
		name: 'Breath Pacer (5 min)',
		description: 'Box-breathing isochronic pulse — 10 s cycle',
		targetLayer: 4,
		scenes: [
			scene('pacer', 'Pacer', {
				type: 'isochronic',
				carrierHz: 300,
				pulseHz: 0.1,
				amplitude: 0.5,
				dutyCycle: 0.5
			}, { durationMs: minutes(5) })
		],
		loop: false,
		masterVolume: DEFAULT_MASTER_VOLUME
	};
}

/** 30-minute gamma focus session (40 Hz) with pink-noise masker. */
export function gammaFocusPlan(): SessionPlan {
	return {
		id: 'gamma-focus-30',
		name: 'Gamma Focus (30 min)',
		description: '40 Hz binaural layered with pink noise',
		targetLayer: 11,
		scenes: [
			scene('warmup', 'Warmup', {
				type: 'binaural',
				carrierHz: 220,
				beatHz: 20,
				amplitude: 0.5
			}, { durationMs: minutes(5) }),
			scene('gamma', 'Gamma', {
				type: 'binaural',
				carrierHz: 220,
				beatHz: 40,
				amplitude: 0.7
			}, { durationMs: minutes(20) }),
			scene('taper', 'Taper', {
				type: 'noise',
				color: 'pink',
				amplitude: 0.4
			}, { durationMs: minutes(5) })
		],
		loop: false,
		masterVolume: DEFAULT_MASTER_VOLUME
	};
}

export const BUILT_IN_PLANS: Record<string, () => SessionPlan> = {
	'alpha-focus-20': alphaFocusPlan,
	'theta-meditation-40': thetaMeditationPlan,
	'breath-pacer-5': breathPacerPlan,
	'gamma-focus-30': gammaFocusPlan
};

export function getBuiltInPlan(id: string): SessionPlan | null {
	const factory = BUILT_IN_PLANS[id];
	return factory ? factory() : null;
}
