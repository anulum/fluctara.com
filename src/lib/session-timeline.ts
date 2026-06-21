// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session plan timeline (pure).
//
// Given a SessionPlan and the milliseconds elapsed since playback started,
// report which scene is active, how deep into it we are, and — when inside the
// scene's transition-in window — how far the boundary crossfade has progressed.
// Pure and deterministic so the player and the screen read the same position.

import type { Scene, SessionPlan } from "./session-plans";

export interface PlanPosition {
  planId: string;
  sceneIndex: number;
  sceneStartMs: number;
  sceneElapsedMs: number;
  totalElapsedMs: number;
  isInTransition: boolean;
  transitionProgress: number;
}

/** Sum of every scene's duration in milliseconds. */
export function totalPlanDurationMs(plan: SessionPlan): number {
  return plan.scenes.reduce((sum, s) => sum + s.durationMs, 0);
}

/**
 * Cumulative scene start offsets from plan start. Index `i` is scene `i`'s start
 * time; the final element is the total plan duration (loop-wrap / end point).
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

function clampRatio(r: number): number {
  if (!Number.isFinite(r)) return 1;
  if (r < 0) return 0;
  if (r > 1) return 1;
  return r;
}

/**
 * Live playback position within a plan. A looping plan wraps elapsed time modulo
 * total duration; a non-looping plan that has run past its end reports the last
 * scene with `sceneElapsedMs` clamped to its duration.
 */
export function positionAt(
  plan: SessionPlan,
  elapsedMs: number,
): PlanPosition | null {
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
    sceneIndex = currentSceneIndex(offsets, Math.max(0, effective));
  }
  const current = plan.scenes[sceneIndex];
  const sceneStart = offsets[sceneIndex];
  const rawElapsed = effective - sceneStart;
  const sceneElapsedMs = Math.min(Math.max(0, rawElapsed), current.durationMs);
  const isInTransition = sceneElapsedMs < current.transitionInMs;
  const transitionProgress = isInTransition
    ? clampRatio(sceneElapsedMs / current.transitionInMs)
    : 1;
  return {
    planId: plan.id,
    sceneIndex,
    sceneStartMs: sceneStart,
    sceneElapsedMs,
    totalElapsedMs: effective,
    isInTransition,
    transitionProgress,
  };
}

/** The scene the position currently sits in. */
export function sceneAt(plan: SessionPlan, position: PlanPosition): Scene {
  return plan.scenes[position.sceneIndex];
}

/** The scene that follows the position, or null at the end of a non-looping plan. */
export function nextScene(
  plan: SessionPlan,
  position: PlanPosition,
): Scene | null {
  const next = position.sceneIndex + 1;
  if (next < plan.scenes.length) return plan.scenes[next];
  return plan.loop ? plan.scenes[0] : null;
}

/** Milliseconds remaining until the next scene begins. */
export function msUntilNextScene(
  plan: SessionPlan,
  position: PlanPosition,
): number {
  const current = plan.scenes[position.sceneIndex];
  return Math.max(0, current.durationMs - position.sceneElapsedMs);
}
