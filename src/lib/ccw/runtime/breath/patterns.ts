// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Built-in Breath Patterns
//
// Matches the protocol library that the legacy server exposed via
// /api/v2/breath-pacer/patterns. Client-side copies so the pacer
// still works if the service is offline; the server remains
// authoritative for recommendations + HRV analytics.

import type { BreathPattern } from './types';

export const coherenceBreathing: BreathPattern = {
	id: 'coherence',
	name: 'Coherent breathing',
	description: '5.5 breaths/min — 5 s inhale, 5.5 s exhale. Targets the 0.10 Hz resonance window.',
	inhale: 5.0,
	holdIn: 0,
	exhale: 5.5,
	holdOut: 0,
	benefits: ['HRV coherence', 'baroreflex tuning', 'parasympathetic balance'],
	targetUse: ['stress relief', 'focus', 'daily reset']
};

export const box478Breathing: BreathPattern = {
	id: '4-7-8',
	name: '4-7-8 calming',
	description: 'Weil protocol — 4 s inhale, 7 s hold, 8 s exhale. Downshifts sympathetic tone.',
	inhale: 4,
	holdIn: 7,
	exhale: 8,
	holdOut: 0,
	benefits: ['sleep onset', 'acute anxiety relief'],
	targetUse: ['sleep', 'panic', 'pre-sleep wind-down']
};

export const boxBreathing: BreathPattern = {
	id: 'box',
	name: 'Box breathing',
	description: 'Square pattern — 4 s each phase. Used by Navy SEALs for focus under stress.',
	inhale: 4,
	holdIn: 4,
	exhale: 4,
	holdOut: 4,
	benefits: ['focus', 'sympathetic reset', 'performance'],
	targetUse: ['pre-task focus', 'stress regulation']
};

export const resonantBreathing: BreathPattern = {
	id: 'resonant',
	name: 'Resonant 6 bpm',
	description: 'Slow-paced 6 breaths/min — 5 s inhale, 5 s exhale. HRV amplification target.',
	inhale: 5,
	holdIn: 0,
	exhale: 5,
	holdOut: 0,
	benefits: ['HRV amplification', 'vagal tone', 'emotional regulation'],
	targetUse: ['HRV training', 'meditation']
};

export const physiologicalSigh: BreathPattern = {
	id: 'physiological-sigh',
	name: 'Physiological sigh',
	description: 'Double inhale + long exhale. Fastest known down-regulator of arousal.',
	inhale: 2.5,
	holdIn: 0.5,
	exhale: 6,
	holdOut: 0,
	benefits: ['rapid de-escalation', 'acute stress'],
	targetUse: ['in-moment calm', 'panic break']
};

export const deepTriangleBreathing: BreathPattern = {
	id: 'triangle',
	name: 'Triangle',
	description: '3-phase pattern — 4 s inhale, 4 s hold, 4 s exhale. Beginner-friendly.',
	inhale: 4,
	holdIn: 4,
	exhale: 4,
	holdOut: 0,
	benefits: ['introductory practice', 'focus building'],
	targetUse: ['beginner', 'daily practice']
};

export const BUILT_IN_BREATH_PATTERNS: Record<string, BreathPattern> = {
	coherence: coherenceBreathing,
	'4-7-8': box478Breathing,
	box: boxBreathing,
	resonant: resonantBreathing,
	'physiological-sigh': physiologicalSigh,
	triangle: deepTriangleBreathing
};

export function getBuiltInPattern(id: string): BreathPattern | null {
	return BUILT_IN_BREATH_PATTERNS[id] ?? null;
}

export function breathsPerMinute(pattern: BreathPattern): number {
	const cycleSec = pattern.inhale + pattern.holdIn + pattern.exhale + pattern.holdOut;
	return cycleSec > 0 ? 60 / cycleSec : 0;
}

export function resonanceFrequencyHz(pattern: BreathPattern): number {
	const cycleSec = pattern.inhale + pattern.holdIn + pattern.exhale + pattern.holdOut;
	return cycleSec > 0 ? 1 / cycleSec : 0;
}
