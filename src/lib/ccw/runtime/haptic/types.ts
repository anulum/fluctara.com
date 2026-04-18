// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Haptic Pattern Types

export type HapticPatternKind = 'sine' | 'pulse' | 'wave' | 'impulse';

export interface HapticPattern {
	kind: HapticPatternKind;
	frequencyHz: number;
	intensity: number;
	durationSec: number;
}

export const HAPTIC_MIN_PULSE_MS = 8;
export const HAPTIC_MAX_SEQUENCE_MS = 30_000;
