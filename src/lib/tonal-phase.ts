// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deterministic oscillator-phase custody across session scenes.

import { SOLFEGGIO_BEAT_HZ } from "./scene-render";
import type { SceneBody, SessionPlan } from "./session-plans";

const TAU = Math.PI * 2;

/** Scene body rendered by the continuous tonal engine. */
export type TonalSceneBody = Exclude<SceneBody, { type: "noise" }>;

/** Wrapped oscillator phases in radians. */
export interface OscillatorPhase {
  leftRad: number;
  rightRad: number;
  pulseRad: number;
}

/** Oscillator frequencies in hertz. */
export interface OscillatorRates {
  leftHz: number;
  rightHz: number;
  pulseHz: number;
}

/** Phase and rate state carried between scene boundaries. */
export interface PhaseCursor extends OscillatorPhase, OscillatorRates {}

/** Per-scene phases and terminal cursor for one plan cycle. */
export interface CyclePhaseMap {
  starts: OscillatorPhase[];
  end: PhaseCursor;
}

/** Frozen zero-phase, zero-rate cursor used at initial playback. */
export const ZERO_PHASE_CURSOR: Readonly<PhaseCursor> = Object.freeze({
  leftRad: 0,
  rightRad: 0,
  pulseRad: 0,
  leftHz: 0,
  rightHz: 0,
  pulseHz: 0,
});

/** Narrow a scene body to one supported by the tonal engine. */
export function isTonalBody(body: SceneBody): body is TonalSceneBody {
  return body.type !== "noise";
}

/** Stereo carrier and modulation rates used by the browser tonal engine. */
export function ratesForBody(body: TonalSceneBody): OscillatorRates {
  switch (body.type) {
    case "binaural":
      return {
        leftHz: body.carrierHz,
        rightHz: body.carrierHz + body.beatHz,
        pulseHz: body.beatHz,
      };
    case "isochronic":
      return {
        leftHz: body.carrierHz,
        rightHz: body.carrierHz,
        pulseHz: body.pulseHz,
      };
    case "solfeggio":
      return {
        leftHz: body.frequencyHz,
        rightHz: body.frequencyHz + SOLFEGGIO_BEAT_HZ,
        pulseHz: SOLFEGGIO_BEAT_HZ,
      };
  }
}

function wrapRadians(value: number): number {
  const wrapped = value % TAU;
  const positive = wrapped < 0 ? wrapped + TAU : wrapped;
  return positive < 1e-9 || TAU - positive < 1e-9 ? 0 : positive;
}

function advance(cursor: PhaseCursor, durationS: number): PhaseCursor {
  return {
    ...cursor,
    leftRad: wrapRadians(cursor.leftRad + TAU * cursor.leftHz * durationS),
    rightRad: wrapRadians(cursor.rightRad + TAU * cursor.rightHz * durationS),
    pulseRad: wrapRadians(cursor.pulseRad + TAU * cursor.pulseHz * durationS),
  };
}

/**
 * Reconstruct a tonal voice at an exact sample-frame offset from its authored
 * scene start. The offset may extend into the outgoing crossfade tail.
 */
export function phaseAtSceneOffset(
  plan: SessionPlan,
  phaseMap: CyclePhaseMap,
  sceneIndex: number,
  offsetMs: number,
  sampleRate: number,
  cycle = 0,
): OscillatorPhase {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error("sampleRate must be positive and finite");
  }
  const item = plan.scenes[sceneIndex];
  if (!item || !isTonalBody(item.body)) {
    throw new Error(`scene ${sceneIndex} is not tonal`);
  }
  const safeOffsetMs = Math.max(0, Number.isFinite(offsetMs) ? offsetMs : 0);
  const cycleMs = plan.scenes.reduce((sum, scene) => sum + scene.durationMs, 0);
  const sceneStartMs = plan.scenes
    .slice(0, sceneIndex)
    .reduce((sum, scene) => sum + scene.durationMs, cycle * cycleMs);
  const startFrame = Math.round((sceneStartMs * sampleRate) / 1_000);
  const offsetFrame = Math.round(((sceneStartMs + safeOffsetMs) * sampleRate) / 1_000);
  const cursor: PhaseCursor = {
    ...phaseMap.starts[sceneIndex],
    ...ratesForBody(item.body),
  };
  const atOffset = advance(cursor, (offsetFrame - startFrame) / sampleRate);
  return {
    leftRad: atOffset.leftRad,
    rightRad: atOffset.rightRad,
    pulseRad: atOffset.pulseRad,
  };
}

/**
 * Derive each scene's inherited phase and the cursor for the following cycle.
 * Noise keeps the last tonal rates advancing silently; a leading noise scene in
 * the first cycle has zero rates. This makes loop-wrap custody explicit without
 * allocating or simulating samples.
 */
export function buildCyclePhaseMap(
  plan: SessionPlan,
  initial: PhaseCursor,
  sampleRate: number,
  cycle = 0,
): CyclePhaseMap {
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new Error("sampleRate must be positive and finite");
  }
  let cursor = { ...initial };
  const starts: OscillatorPhase[] = [];
  const cycleStartMs = cycle * plan.scenes.reduce((sum, item) => sum + item.durationMs, 0);
  let elapsedMs = cycleStartMs;
  for (const item of plan.scenes) {
    starts.push({
      leftRad: cursor.leftRad,
      rightRad: cursor.rightRad,
      pulseRad: cursor.pulseRad,
    });
    if (isTonalBody(item.body)) cursor = { ...cursor, ...ratesForBody(item.body) };
    const startFrame = Math.round((elapsedMs * sampleRate) / 1_000);
    elapsedMs += item.durationMs;
    const endFrame = Math.round((elapsedMs * sampleRate) / 1_000);
    cursor = advance(cursor, (endFrame - startFrame) / sampleRate);
  }
  return { starts, end: cursor };
}
