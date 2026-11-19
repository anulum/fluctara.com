// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Adaptive pure-tone threshold staircase

/** Loudest probe level (dB re full scale); the staircase never plays above it. */
export const STAIRCASE_CEILING_DBFS = -20;
/** Quietest probe level (dB re full scale). */
export const STAIRCASE_FLOOR_DBFS = -100;
/** First probe level, comfortably audible on most headphones at a moderate system volume. */
export const STAIRCASE_START_DBFS = -40;
/** Reversals before the step narrows from 10 dB to 5 dB. */
const COARSE_REVERSALS = 2;
/** Reversals that end a run; the threshold averages the last four. */
const FINISHING_REVERSALS = 6;
/** Trial limit for one ear and tone, so a run always ends. */
const MAX_TRIALS = 30;

/** One adaptive run for one ear and frequency (descending, one-up one-down). */
export interface StaircaseState {
  /** Level of the next probe in dB re full scale. */ levelDbfs: number;
  /** Levels at which the direction reversed, in order. */ reversals: number[];
  /** Direction of the last change: −1 quieter, +1 louder, 0 none yet. */ direction: -1 | 0 | 1;
  /** Probes answered so far. */ trials: number;
  /** Whether the run has ended. */ done: boolean;
  /** Estimated threshold once done, or ``null`` when the run could not settle. */ thresholdDbfs: number | null;
}

/** Start a run at the default level. */
export function startStaircase(startDbfs: number = STAIRCASE_START_DBFS): StaircaseState {
  const level = Math.min(STAIRCASE_CEILING_DBFS, Math.max(STAIRCASE_FLOOR_DBFS, startDbfs));
  return { levelDbfs: level, reversals: [], direction: 0, trials: 0, done: false, thresholdDbfs: null };
}

function finish(state: StaircaseState, reversals: number[], trials: number, threshold: number | null): StaircaseState {
  return { ...state, reversals, trials, done: true, thresholdDbfs: threshold };
}

/**
 * Record one answer: heard → the next probe is quieter, not heard → louder.
 *
 * The step is 10 dB until two reversals, then 5 dB. After six reversals the
 * threshold is the mean of the last four reversal levels. A run that asks for a
 * level above the ceiling ends without a threshold (not audible at a safe level);
 * one that is heard at the floor ends with the floor as an upper bound.
 */
export function answerStaircase(state: StaircaseState, heard: boolean): StaircaseState {
  if (state.done) return state;
  const trials = state.trials + 1;
  const direction: -1 | 1 = heard ? -1 : 1;
  const reversals = state.direction !== 0 && direction !== state.direction ? [...state.reversals, state.levelDbfs] : state.reversals;
  if (reversals.length >= FINISHING_REVERSALS) {
    const last = reversals.slice(-4);
    return finish(state, reversals, trials, last.reduce((sum, level) => sum + level, 0) / last.length);
  }
  if (heard && state.levelDbfs <= STAIRCASE_FLOOR_DBFS) return finish(state, reversals, trials, STAIRCASE_FLOOR_DBFS);
  if (trials >= MAX_TRIALS) return finish(state, reversals, trials, null);
  const step = reversals.length < COARSE_REVERSALS ? 10 : 5;
  const next = state.levelDbfs + direction * step;
  if (next > STAIRCASE_CEILING_DBFS) return finish(state, reversals, trials, null);
  return { levelDbfs: Math.max(STAIRCASE_FLOOR_DBFS, next), reversals, direction, trials, done: false, thresholdDbfs: null };
}
