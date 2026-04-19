// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-Loop ↔ Audio Action Bridge (pure)
//
// Reads the `resolvedActions` map from
// `runtime/closed-loop/controller::simulateRules` and turns each
// closed-loop action into a concrete audio side-effect on the
// supplied `AudioActionAdapter`. The default rulebook:
//
//   deepen            → volume += deepenStep + (hint scene "deepen")
//   reduce_intensity  → volume -= reduceStep
//   pause             → audio.pause()
//   increase_frequency, decrease_frequency, maintain → no-op
//
// Pure by design — no direct import of `audioController`. The page
// layer passes an adapter that wraps the real controller. Tests use
// a plain-object adapter.

import type { RuleAction, RuleMetric } from '../closed-loop/types';
import type {
	AudioActionAdapter,
	AudioActionRecord,
	AudioBridgeOptions,
	AudioBridgeResult,
	AudioSideEffect
} from './types';
import {
	DEFAULT_DEEPEN_STEP,
	DEFAULT_MAX_VOLUME,
	DEFAULT_MIN_VOLUME,
	DEFAULT_REDUCE_STEP
} from './types';

function clamp(x: number, lo: number, hi: number): number {
	if (!Number.isFinite(x)) return lo;
	if (x < lo) return lo;
	if (x > hi) return hi;
	return x;
}

interface ResolvedOptions {
	deepenStep: number;
	reduceStep: number;
	minVolume: number;
	maxVolume: number;
	hintSceneOnDeepen: boolean;
	autoResume: boolean;
}

function resolveOptions(options: AudioBridgeOptions): ResolvedOptions {
	const minVolume = clamp(
		options.minVolume ?? DEFAULT_MIN_VOLUME,
		0,
		1
	);
	const maxVolume = clamp(
		options.maxVolume ?? DEFAULT_MAX_VOLUME,
		minVolume,
		1
	);
	return {
		deepenStep: Math.max(0, options.deepenStep ?? DEFAULT_DEEPEN_STEP),
		reduceStep: Math.max(0, options.reduceStep ?? DEFAULT_REDUCE_STEP),
		minVolume,
		maxVolume,
		hintSceneOnDeepen: options.hintSceneOnDeepen ?? true,
		autoResume: options.autoResume ?? false
	};
}

function record(
	action: RuleAction,
	metric: RuleMetric,
	sideEffect: AudioSideEffect,
	volumeBefore: number,
	volumeAfter: number,
	reason: string
): AudioActionRecord {
	return { action, metric, sideEffect, volumeBefore, volumeAfter, reason };
}

/**
 * Apply the closed-loop resolved actions to the audio adapter once.
 * Call this every time `simulateRules` returns a fresh outcome.
 * Returns a structured list of applied + skipped side-effects so the
 * UI layer can render a log and tests can assert exactly what
 * happened without inspecting the adapter.
 */
export function applyClosedLoopActions(
	resolvedActions: Record<RuleMetric, RuleAction>,
	audio: AudioActionAdapter,
	options: AudioBridgeOptions = {}
): AudioBridgeResult {
	const opts = resolveOptions(options);
	const applied: AudioActionRecord[] = [];
	const skipped: AudioActionRecord[] = [];

	let pauseTriggered = false;

	for (const [metric, action] of Object.entries(resolvedActions)) {
		const before = clamp(audio.getVolume(), 0, 1);

		if (action === 'pause') {
			audio.pause();
			pauseTriggered = true;
			applied.push(
				record(action, metric, 'pause', before, before, `${metric} → pause`)
			);
			continue;
		}

		if (action === 'deepen') {
			const target = clamp(before + opts.deepenStep, opts.minVolume, opts.maxVolume);
			if (target !== before) {
				audio.setVolume(target);
			}
			if (opts.hintSceneOnDeepen && audio.requestScene) {
				audio.requestScene('deepen');
			}
			applied.push(
				record(
					action,
					metric,
					target !== before ? 'volume_up' : 'noop',
					before,
					target,
					`${metric} → deepen (+${opts.deepenStep.toFixed(2)})`
				)
			);
			continue;
		}

		if (action === 'reduce_intensity') {
			const target = clamp(before - opts.reduceStep, opts.minVolume, opts.maxVolume);
			if (target !== before) {
				audio.setVolume(target);
			}
			applied.push(
				record(
					action,
					metric,
					target !== before ? 'volume_down' : 'noop',
					before,
					target,
					`${metric} → reduce_intensity (-${opts.reduceStep.toFixed(2)})`
				)
			);
			continue;
		}

		// Hold-class actions and unknown strings: skipped but logged.
		skipped.push(
			record(action, metric, 'noop', before, before, `${metric} → ${action} (no audio side-effect)`)
		);
	}

	if (opts.autoResume && !pauseTriggered && audio.resume) {
		const before = clamp(audio.getVolume(), 0, 1);
		audio.resume();
		applied.push(
			record('maintain', 'internal', 'resume', before, before, 'auto-resume (no pause action this tick)')
		);
	}

	return { applied, skipped };
}

/**
 * Build an `AudioActionAdapter` wrapping a volume+pause backed object.
 * The production surface (`src/lib/audio/controller`) passes its own
 * concrete adapter so this module stays framework-free; the helper is
 * useful in tests and in the closed-loop dashboard page.
 */
export function adapterFromParts(parts: AudioActionAdapter): AudioActionAdapter {
	return parts;
}
