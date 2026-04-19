// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Session Graph Types
//
// High-level orchestration above the low-level audio controller. A
// `SessionPlan` is an ordered list of `Scene`s; each scene renders as a
// binaural / isochronic / noise tone for a fixed duration. Transitions
// between scenes use a `CrossfadeCurve` so the listener does not hear
// abrupt frequency jumps. `PhaseFrame`s carry remote participants'
// phase-clock state so a collaborative session can stay aligned.

export type AudioToneType = 'binaural' | 'isochronic' | 'solfeggio' | 'noise' | 'silence';

export type CrossfadeCurve = 'linear' | 'logarithmic' | 'raised-cosine' | 'hold';

export interface BinauralScene {
	type: 'binaural';
	carrierHz: number;
	beatHz: number;
	amplitude: number;
}

export interface IsochronicScene {
	type: 'isochronic';
	carrierHz: number;
	pulseHz: number;
	amplitude: number;
	dutyCycle: number;
}

export interface SolfeggioScene {
	type: 'solfeggio';
	frequencyHz: number;
	amplitude: number;
}

export interface NoiseScene {
	type: 'noise';
	color: 'white' | 'pink' | 'brown';
	amplitude: number;
}

export interface SilenceScene {
	type: 'silence';
}

export type SceneBody =
	| BinauralScene
	| IsochronicScene
	| SolfeggioScene
	| NoiseScene
	| SilenceScene;

export interface Scene {
	id: string;
	label: string;
	durationMs: number;
	transitionInMs: number;
	transitionCurve: CrossfadeCurve;
	body: SceneBody;
}

export interface SessionPlan {
	id: string;
	name: string;
	description: string;
	targetLayer: number;
	scenes: Scene[];
	loop: boolean;
	masterVolume: number;
}

export interface PlanPosition {
	planId: string;
	sceneIndex: number;
	sceneStartMs: number;
	sceneElapsedMs: number;
	totalElapsedMs: number;
	isInTransition: boolean;
	transitionProgress: number;
}

export interface PhaseFrame {
	participantId: string;
	planId: string;
	sceneIndex: number;
	elapsedMs: number;
	reportedAt: number;
}

export const DEFAULT_MASTER_VOLUME = 0.8;
export const DEFAULT_CROSSFADE_MS = 2_000;
export const PHASE_DRIFT_TOLERANCE_MS = 250;
export const MAX_PHASE_CORRECTION_MS = 5_000;
