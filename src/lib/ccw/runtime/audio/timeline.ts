// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Plan Timeline (pure)
//
// Given a `SessionPlan` and the number of milliseconds elapsed since
// `startPlan()`, return a `PlanPosition` describing which scene is
// active, how deep into the scene we are, and (if we are inside the
// scene's transition-in window) how far the crossfade has progressed.

import type { PlanPosition, Scene, SessionPlan } from './types';

export function totalPlanDurationMs(plan: SessionPlan): number {
	return plan.scenes.reduce((sum, s) => sum + s.durationMs, 0);
}

/**
 * Scene offsets in milliseconds from plan start. Index `i` holds the
 * cumulative start time of scene `i`. The last element holds the total
 * plan duration (= when the loop wraps or the plan ends).
 */
export function sceneOffsets(plan: SessionPlan): number[] {
	const offsets: number[] = new Array(plan.scenes.length + 1);
	offsets[0] = 0;
	for (let i = 0; i < plan.scenes.length; i++) {
		offsets[i + 1] = offsets[i] + plan.scenes[i].durationMs;
	}
	return offsets;
}

function currentSceneIndex(offsets: number[], elapsedMs: number): number {
	for (let i = offsets.length - 2; i >= 0; i--) {
		if (elapsedMs >= offsets[i]) return i;
	}
	return 0;
}

/**
 * Compute the live playback position within a plan. When the plan
 * loops, elapsed time wraps modulo total duration. When the plan does
 * not loop and elapsedMs exceeds the plan, the last scene is reported
 * with `sceneElapsedMs` clamped to its `durationMs`.
 */
export function positionAt(plan: SessionPlan, elapsedMs: number): PlanPosition | null {
	if (plan.scenes.length === 0) return null;
	const total = totalPlanDurationMs(plan);
	let effective = elapsedMs;
	if (plan.loop && total > 0) {
		effective = ((elapsedMs % total) + total) % total;
	}
	const offsets = sceneOffsets(plan);
	let sceneIndex: number;
	if (!plan.loop && effective >= total) {
		sceneIndex = plan.scenes.length - 1;
		effective = total; // clamp
	} else {
		sceneIndex = currentSceneIndex(offsets, effective);
	}
	const scene = plan.scenes[sceneIndex];
	const sceneStart = offsets[sceneIndex];
	const rawElapsed = effective - sceneStart;
	const sceneElapsedMs = Math.min(rawElapsed, scene.durationMs);
	const isInTransition = sceneElapsedMs < scene.transitionInMs;
	const transitionProgress = isInTransition
		? clampRatio(sceneElapsedMs / scene.transitionInMs)
		: 1;
	return {
		planId: plan.id,
		sceneIndex,
		sceneStartMs: sceneStart,
		sceneElapsedMs,
		totalElapsedMs: effective,
		isInTransition,
		transitionProgress
	};
}

function clampRatio(r: number): number {
	if (!Number.isFinite(r)) return 1;
	if (r < 0) return 0;
	if (r > 1) return 1;
	return r;
}

export function sceneAt(plan: SessionPlan, position: PlanPosition): Scene {
	return plan.scenes[position.sceneIndex];
}

export function nextScene(plan: SessionPlan, position: PlanPosition): Scene | null {
	const next = position.sceneIndex + 1;
	if (next < plan.scenes.length) return plan.scenes[next];
	return plan.loop ? plan.scenes[0] : null;
}

export function msUntilNextScene(plan: SessionPlan, position: PlanPosition): number {
	const scene = plan.scenes[position.sceneIndex];
	return Math.max(0, scene.durationMs - position.sceneElapsedMs);
}
