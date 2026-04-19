// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath Pacer Types
//
// Client-side breath-pacing state machine. A `BreathPattern` is a
// four-phase loop: inhale → hold_in → exhale → hold_out. Each phase
// has a duration in seconds; hold_in / hold_out can be zero when the
// pattern is a simple in-out cycle (e.g. coherent breathing). The
// timeline walks the phases cyclically within a session's total
// duration.

export type BreathPhaseId = 'inhale' | 'hold_in' | 'exhale' | 'hold_out';

export interface BreathPhaseSpec {
	id: BreathPhaseId;
	durationSec: number;
}

export interface BreathPattern {
	id: string;
	name: string;
	description: string;
	inhale: number;
	holdIn: number;
	exhale: number;
	holdOut: number;
	benefits: string[];
	targetUse: string[];
}

export interface BreathPosition {
	phase: BreathPhaseId;
	phaseIndex: number;
	phaseElapsedSec: number;
	phaseDurationSec: number;
	phaseProgress: number;
	cycleIndex: number;
	cycleElapsedSec: number;
	cycleDurationSec: number;
	totalElapsedSec: number;
	remainingSec: number;
}

export interface SessionConfig {
	pattern: BreathPattern;
	durationSec: number;
	audioCuesEnabled: boolean;
	hapticCuesEnabled: boolean;
}

export const DEFAULT_SESSION_DURATION_SEC = 360; // 6 minutes
export const BREATH_TICK_MS = 50; // 20 Hz update rate
