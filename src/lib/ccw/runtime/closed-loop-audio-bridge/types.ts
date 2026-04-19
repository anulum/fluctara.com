// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop ↔ Audio Action Bridge Types

import type { RuleAction, RuleMetric } from '../closed-loop/types';

/**
 * Minimal audio adapter surface the bridge needs. Implemented over
 * the production `audioController`, but testable with a plain object
 * so the bridge module stays pure.
 */
export interface AudioActionAdapter {
	/** Read the current master volume in `[0, 1]`. */
	getVolume: () => number;
	/** Write the master volume. Implementations should clamp as usual. */
	setVolume: (v: number) => void;
	/** Halt active audio. */
	pause: () => void;
	/** Optional resume — if omitted, the bridge never resumes. */
	resume?: () => void;
	/** Optional: scene switch hint, called with an opaque label. */
	requestScene?: (label: string) => void;
}

export type AudioSideEffect =
	| 'volume_up'
	| 'volume_down'
	| 'pause'
	| 'resume'
	| 'scene_hint'
	| 'noop';

export interface AudioActionRecord {
	/** The closed-loop action that fired. */
	action: RuleAction;
	/** The metric the action was resolved against. */
	metric: RuleMetric;
	/** What the bridge actually did. */
	sideEffect: AudioSideEffect;
	/** Master volume before the side-effect. */
	volumeBefore: number;
	/** Master volume after the side-effect. */
	volumeAfter: number;
	/** Human-readable reason, useful for UI logs. */
	reason: string;
}

export interface AudioBridgeOptions {
	/** Volume delta applied on `deepen`. Default 0.05. */
	deepenStep?: number;
	/** Volume delta applied on `reduce_intensity`. Default 0.08. */
	reduceStep?: number;
	/** Lower bound on master volume. Default 0. */
	minVolume?: number;
	/** Upper bound on master volume. Default 1. */
	maxVolume?: number;
	/** Emit a scene hint on `deepen`. Default true. */
	hintSceneOnDeepen?: boolean;
	/** Automatic resume on a subsequent non-pause action. Default false. */
	autoResume?: boolean;
}

export interface AudioBridgeResult {
	/** Side-effects the bridge actually applied, in order. */
	applied: AudioActionRecord[];
	/** Actions seen but skipped (unknown / no-op). */
	skipped: AudioActionRecord[];
}

export const DEFAULT_DEEPEN_STEP = 0.05;
export const DEFAULT_REDUCE_STEP = 0.08;
export const DEFAULT_MIN_VOLUME = 0;
export const DEFAULT_MAX_VOLUME = 1;
