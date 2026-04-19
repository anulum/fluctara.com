// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cross-Modal Sync Types
//
// A `CrossModalRuntime` maintains a master phase clock and a registry
// of modalities (audio, visual, haptic, arbitrary). Each modality
// reports its own frequency and the runtime computes phase-delta
// against the master every tick. A `Pulse` event fires when a
// modality's phase crosses zero — callers can bind this to an audio
// tone, a vibrate pulse, or a DOM pulse.

export type ModalityKind = 'audio' | 'visual' | 'haptic' | 'custom';

export type SyncQuality = 'idle' | 'searching' | 'locked' | 'drift';

export interface Modality {
	id: string;
	kind: ModalityKind;
	frequencyHz: number;
	phaseOffsetRad: number;
	registeredAt: number;
	lastPulseAt: number | null;
	pulseCount: number;
}

export interface PhaseReport {
	modalityId: string;
	modalityPhaseRad: number;
	masterPhaseRad: number;
	phaseDeltaRad: number;
	observedAt: number;
}

export interface MasterState {
	frequencyHz: number;
	phaseRad: number;
	startedAt: number;
	updatedAt: number;
}

export interface PulseEvent {
	modalityId: string;
	kind: ModalityKind;
	cycleIndex: number;
	atMs: number;
}

export const DEFAULT_MASTER_FREQ_HZ = 10;
export const CROSSMODAL_TICK_MS = 50;
export const PHASE_LOCK_TOLERANCE_RAD = 0.15; // ~ 8.6 degrees
export const TWO_PI = 2 * Math.PI;
