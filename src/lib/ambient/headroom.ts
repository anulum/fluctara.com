// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bed-only peak admission against the carrier's own headroom
//
// AUD-009 caps the sum of the carrier's peak and the bed's peak. The backend
// already enforces that ceiling, but only on a captured interval, and its own
// result names its authority `..._not_runtime_permission`: an offline pass is
// not permission for a live session. Nothing enforced it at runtime, so a plan
// could carry a bed that pushes the mix past the ceiling and simply play.
//
// The rule this module implements is one-directional, and it is the card's:
// the carrier is never lowered to make a bed fit. The bed gets whatever
// headroom the carrier leaves, and is clamped or refused when it wants more.
//
// Three statements carry the bound, and the backend repository proves them in
// `formal/lean/MixPeak.lean`: gain times peak, summed over the scenes, bounds the
// mix (`mix_peak`); between two knots that sum stays below the larger of its values
// at the knots (`peak_between_knots`); and a bed whose gain is within the remaining
// headroom keeps the mix within the ceiling (`bed_fits`).

import { MIN_FADE_S, boundaryCurve, fadeCurveTable, scenesAreCorrelated } from "../crossfade";
import type { SceneBody, SessionPlan } from "../session-plans";
import { sceneOffsets, totalPlanDurationMs } from "../session-timeline";
import { unqualifiableScenes } from "./bed-scope";

/**
 * Ceiling for the summed peak, mirroring `ambient_policy.qualify_ambient_interval`.
 *
 * Named in dBTP by AUD-009, but the backend compares a *sample* peak against it
 * (`np.max(np.abs(...)) > 10 ** (-1 / 20)`), and so does this module. Neither
 * models inter-sample peaks; `audio-quality.ts` already declares true-peak
 * measurement unimplemented, and this module does not quietly claim otherwise.
 */
export const PEAK_SUM_CEILING_DBFS = -1;

/** {@link PEAK_SUM_CEILING_DBFS} as a linear amplitude. */
export const PEAK_SUM_CEILING_LINEAR = 10 ** (PEAK_SUM_CEILING_DBFS / 20);

/**
 * Upper bound on a bed chunk's sample peak, per full-scale float32.
 *
 * The catalogue declares no peak for a source and the chunk render path
 * (`build_procedural_soundscape_asset`) gates repetition, adjacent delta and
 * safety flags but *not* amplitude — the `max_sample_peak_linear` gate belongs
 * to the package path, which chunks do not take. So the only bound the wire
 * contract guarantees is full scale, and a worst case may not assume better.
 */
export const BED_SAMPLE_PEAK_BOUND = 1;

/**
 * Worst-case sample peak of one scene, per output channel.
 *
 * Every body type peaks at its own `amplitude`, and the switch is exhaustive so
 * that a new body type has to state its own bound rather than inherit this one.
 */
export function scenePeak(body: SceneBody): number {
  switch (body.type) {
    // `sin(phase) * amplitude * envelope` in tonal-worklet.js, envelope ≤ 1
    // (identically 1 outside isochronic). Exact up to the worklet's -1 dBFS
    // amplitude cap (0.891); above it this is a bound.
    case "binaural":
    case "solfeggio":
    case "isochronic":
      return body.amplitude;
    // `shaped * amplitude` in noise-worklet.js. |shaped| ≤ 1 holds for every
    // colour: white is `state / 0x80000000 - 1` over a uint32; brown is clamped
    // to [-1, 1] outright; blue is `(white - previousWhite) * 0.5` and violet
    // `(blue - previousBlue) * 0.25`, both ≤ 1 from the white bound alone. Pink
    // is the one shaped by a three-pole filter with no structural bound, so it
    // was measured rather than assumed: 0.905481 over 300 s at 48 kHz on the
    // seed the catalogue pins, comfortably inside the bound used here.
    case "noise":
      return body.amplitude;
  }
}

/** Where the carrier's own peak lands, and what is overlapping when it does. */
export interface CarrierPeak {
  /** Worst-case summed sample peak of the carrier alone, per channel. */
  linear: number;
  /** Earliest offset from the session's audio start at which that peak occurs. */
  atSeconds: number;
  /** How many scene occurrences are audible at that instant. */
  overlappingScenes: number;
}

/** One scheduled occurrence of a scene, mirroring what `armScene` schedules. */
interface Occurrence {
  peak: number;
  startS: number;
  boundaryS: number;
  stopAtS: number;
  fadeInS: number;
  fadeOutS: number;
  fadeIn: Float32Array;
  fadeOut: Float32Array | null;
}

/** Read a fade table at a fractional progress, as Web Audio interpolates it. */
function tableAt(table: Float32Array, progress: number): number {
  const steps = table.length - 1;
  const position = Math.min(steps, Math.max(0, progress * steps));
  const lower = Math.floor(position);
  const upper = Math.min(steps, lower + 1);
  return table[lower] + (table[upper] - table[lower]) * (position - lower);
}

/**
 * Gain of one occurrence at `t`.
 *
 * `armScene` writes three phases: the fade-in curve, a hold at 1 until the
 * scene's boundary, then either the fade-out curve or a step to 0. They abut
 * exactly whenever `transitionInMs <= durationMs`, which `validateScene`
 * enforces — but the 20 ms fade floor can still stretch a fade past a shorter
 * scene, so where phases overlap this takes the larger. Overstating a gain can
 * only refuse a bed that would have fitted; understating one would admit a bed
 * that does not, and only the second is a safety failure.
 */
function gainAt(occurrence: Occurrence, t: number): number {
  if (t < occurrence.startS || t > occurrence.stopAtS) return 0;
  let gain = 0;
  if (t <= occurrence.startS + occurrence.fadeInS) {
    gain = tableAt(occurrence.fadeIn, (t - occurrence.startS) / occurrence.fadeInS);
  }
  if (t >= occurrence.startS + occurrence.fadeInS && t <= occurrence.boundaryS) {
    gain = Math.max(gain, 1);
  }
  if (occurrence.fadeOut !== null && t >= occurrence.boundaryS) {
    gain = Math.max(
      gain,
      tableAt(occurrence.fadeOut, (t - occurrence.boundaryS) / occurrence.fadeOutS),
    );
  }
  return gain;
}

/** Build the occurrences one cycle of the plan schedules, at `cycleStartS`. */
function cycleOccurrences(plan: SessionPlan, cycleStartS: number, cycleIndex = 0): Occurrence[] {
  const offsets = sceneOffsets(plan);
  return plan.scenes.map((scene, index) => {
    const startS = cycleStartS + offsets[index] / 1_000;
    const boundaryS = startS + scene.durationMs / 1_000;
    const hasPrev = index > 0 || (plan.loop && cycleIndex > 0);
    const prev = plan.scenes[(index - 1 + plan.scenes.length) % plan.scenes.length];
    const inCorrelated = hasPrev && scenesAreCorrelated(prev.body, scene.body);
    const hasNext = index + 1 < plan.scenes.length || plan.loop;
    const next = plan.scenes[(index + 1) % plan.scenes.length];
    const outCorrelated = hasNext && scenesAreCorrelated(scene.body, next.body);
    const fadeInS = Math.max(MIN_FADE_S, scene.transitionInMs / 1_000);
    const fadeOutS = Math.max(MIN_FADE_S, next.transitionInMs / 1_000);
    return {
      peak: scenePeak(scene.body),
      startS,
      boundaryS,
      stopAtS: hasNext ? boundaryS + fadeOutS : boundaryS,
      fadeInS,
      fadeOutS,
      fadeIn: fadeCurveTable(boundaryCurve(scene.transitionCurve, inCorrelated), false),
      fadeOut: hasNext
        ? fadeCurveTable(boundaryCurve(next.transitionCurve, outCorrelated), true)
        : null,
    };
  });
}

/**
 * Worst-case summed sample peak of the carrier, over the whole schedule.
 *
 * Every scheduled gain is a curve *table* that Web Audio interpolates linearly,
 * so between two knots each gain lies on a line, or below it where two phases
 * overlap and the larger counts. The maximum of the sum can only sit on a table
 * knot. Evaluating the sum at the union of all knots is therefore exact for the
 * schedule, not a sampling of it — no step size to choose and nothing to miss
 * between samples.
 *
 * A looping plan is walked for three cycles so that the wrap from the last
 * scene into the next cycle's first is surrounded on both sides; every instant
 * evaluated is one a real session actually schedules, so the maximum is the
 * true one rather than an inflated one.
 */
export function carrierWorstCasePeak(plan: SessionPlan): CarrierPeak {
  const passes = plan.loop ? 3 : 1;
  const cycleS = totalPlanDurationMs(plan) / 1_000;
  const occurrences: Occurrence[] = [];
  for (let cycle = 0; cycle < passes; cycle++) {
    occurrences.push(...cycleOccurrences(plan, cycle * cycleS, cycle));
  }
  const knots = new Set<number>();
  for (const occurrence of occurrences) {
    const inSteps = occurrence.fadeIn.length - 1;
    for (let i = 0; i <= inSteps; i++) {
      knots.add(occurrence.startS + (i / inSteps) * occurrence.fadeInS);
    }
    knots.add(occurrence.boundaryS);
    if (occurrence.fadeOut !== null) {
      const outSteps = occurrence.fadeOut.length - 1;
      for (let i = 0; i <= outSteps; i++) {
        knots.add(occurrence.boundaryS + (i / outSteps) * occurrence.fadeOutS);
      }
    }
  }
  let linear = 0;
  let atSeconds = 0;
  let overlappingScenes = 0;
  // Sorted so a tie is resolved by the earliest instant rather than by insertion
  // order. Several knots can reach the same maximum — a plan whose scenes carry
  // equal amplitudes reaches it once per boundary — and without an ordering the
  // instant reported would depend on the order the knots happened to be built in,
  // which is not a property of the schedule.
  for (const t of [...knots].sort((a, b) => a - b)) {
    let sum = 0;
    let overlapping = 0;
    for (const occurrence of occurrences) {
      const gain = gainAt(occurrence, t);
      if (gain > 0) overlapping++;
      sum += occurrence.peak * gain;
    }
    if (sum > linear) {
      linear = sum;
      atSeconds = t;
      overlappingScenes = overlapping;
    }
  }
  return { linear, atSeconds, overlappingScenes };
}

/**
 * Linear amplitude a bed may occupy under this plan's carrier.
 *
 * The master gain scales the carrier and the bed alike — the bed joins at the
 * master, upstream of the route — and `clampVolume` bounds it to [0, 1], so the
 * ratio this compares is the same at every volume and the worst case is unity.
 */
export function bedHeadroomLinear(plan: SessionPlan): number {
  return PEAK_SUM_CEILING_LINEAR - carrierWorstCasePeak(plan).linear;
}

/**
 * The gain to set for a bed level: the largest float32 that is not above it.
 *
 * A Web Audio gain holds a float32 and rounds to the nearest one, which is above
 * the level about half the time. A bed clamped to the exact headroom could then
 * pass the ceiling by one rounding step.
 */
export function bedGainLinear(gainDb: number): number {
  const level = 10 ** (gainDb / 20);
  const float = new Float32Array([level]);
  if (float[0] > level) new Uint32Array(float.buffer)[0] -= 1;
  return float[0];
}

/**
 * Loudest bed level this plan admits, or `null` when the carrier leaves none.
 *
 * `null` means the carrier alone already reaches the ceiling, so no attenuation
 * however deep would fit a bed underneath it.
 */
export function maxAdmissibleBedGainDb(plan: SessionPlan): number | null {
  const headroom = bedHeadroomLinear(plan);
  if (headroom <= 0) return null;
  return 20 * Math.log10(headroom / BED_SAMPLE_PEAK_BOUND);
}

/** What the peak policy decided about one plan's bed. */
export type BedAdmission =
  | { outcome: "admitted"; gainDb: number; carrierPeakLinear: number; headroomLinear: number }
  | {
      outcome: "clamped";
      gainDb: number;
      requestedGainDb: number;
      reason: string;
      carrierPeakLinear: number;
      headroomLinear: number;
    }
  | { outcome: "refused"; reason: string; carrierPeakLinear: number; headroomLinear: number };

/**
 * Decide whether this plan's carrier leaves room for the requested bed.
 *
 * Clamping is preferred to refusing: a bed that is merely too loud becomes a
 * quieter bed rather than silence. Refusal is for the two cases where no bed
 * can play — the carrier reaching the ceiling on its own, and headroom so thin
 * that the admissible level falls below `minGainDb`, the quietest level the
 * configuration language can express before a bed is simply off.
 */
export function admitBed(
  plan: SessionPlan,
  requestedGainDb: number,
  minGainDb: number,
): BedAdmission {
  const carrier = carrierWorstCasePeak(plan);
  const headroomLinear = PEAK_SUM_CEILING_LINEAR - carrier.linear;
  const shared = { carrierPeakLinear: carrier.linear, headroomLinear };
  // Scope before level: a bed under a carrier that cannot be qualified is
  // refused however much headroom is going spare.
  const unqualifiable = unqualifiableScenes(plan);
  if (unqualifiable.length > 0) {
    return {
      outcome: "refused",
      reason:
        `No bed under ${unqualifiable.join(", ")}: the scene type has no probe ` +
        `to qualify a bed against`,
      ...shared,
    };
  }
  const ceiling = maxAdmissibleBedGainDb(plan);
  if (ceiling === null || ceiling < minGainDb) {
    return {
      outcome: "refused",
      reason:
        `Carrier peaks at ${carrier.linear.toFixed(3)} against a ` +
        `${PEAK_SUM_CEILING_LINEAR.toFixed(3)} ceiling, leaving no room for a bed`,
      ...shared,
    };
  }
  if (requestedGainDb <= ceiling) {
    return { outcome: "admitted", gainDb: requestedGainDb, ...shared };
  }
  return {
    outcome: "clamped",
    gainDb: ceiling,
    requestedGainDb,
    reason:
      `Bed reduced from ${requestedGainDb.toFixed(1)} dB to ${ceiling.toFixed(1)} dB ` +
      `to stay under the ${PEAK_SUM_CEILING_DBFS} dB peak ceiling`,
    ...shared,
  };
}
