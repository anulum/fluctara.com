// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Interaural balance from the passport's hearing thresholds (cuts only)
import type { PrivacyDecision } from "./api";
import type { Ear, HearingComponent } from "./calibration-passport-contracts";

/** Smallest left/right threshold difference treated as real, in dB; the staircase resolves about ±3 dB. */
export const MIN_INTERAURAL_DIFFERENCE_DB = 6;
/** Largest cut applied to the better-hearing ear, in dB. */
export const MAX_COMPENSATION_CUT_DB = 12;
/** Bandwidth of each compensating band, in octaves. */
export const COMPENSATION_BANDWIDTH_OCTAVES = 1;

/** One peaking cut on one ear. */
export interface CompensationBand {
  /** Centre frequency in Hz, a tone the hearing test measured in both ears. */ frequencyHz: number;
  /** Gain in dB, always negative (a cut). */ gainDb: number;
}

/** Cuts per ear that bring both ears to the same sensation level at the measured tones. */
export interface EarCompensation {
  /** Cuts on the left channel. */ left: CompensationBand[];
  /** Cuts on the right channel. */ right: CompensationBand[];
}

/**
 * Per-ear cuts from the hearing thresholds: at each tone measured in both ears, the ear that
 * hears better is cut by the difference (at most {@link MAX_COMPENSATION_CUT_DB}); differences
 * below {@link MIN_INTERAURAL_DIFFERENCE_DB} are left alone. Nothing is ever boosted, so the
 * output can only get quieter. ``null`` when no tone qualifies.
 */
export function interauralCompensation(hearing: HearingComponent | null): EarCompensation | null {
  if (hearing === null) return null;
  const byEar: Record<Ear, Map<number, number>> = { left: new Map(), right: new Map() };
  for (const tone of hearing.thresholds) byEar[tone.ear].set(tone.frequency_hz, tone.threshold_dbfs);
  const compensation: EarCompensation = { left: [], right: [] };
  for (const frequencyHz of [...byEar.left.keys()].sort((a, b) => a - b)) {
    const right = byEar.right.get(frequencyHz);
    if (right === undefined) continue;
    // A higher threshold means poorer hearing; the other ear is the one to cut.
    const difference = right - (byEar.left.get(frequencyHz) as number);
    if (Math.abs(difference) < MIN_INTERAURAL_DIFFERENCE_DB) continue;
    const band = { frequencyHz, gainDb: -Math.min(Math.abs(difference), MAX_COMPENSATION_CUT_DB) };
    (difference > 0 ? compensation.left : compensation.right).push(band);
  }
  return compensation.left.length + compensation.right.length > 0 ? compensation : null;
}

/** Whether the account currently grants the personalisation purpose. */
export function personalisationGranted(decisions: readonly PrivacyDecision[]): boolean {
  return decisions.some((decision) => decision.purpose_id === "PUR-PERSONALISE" && decision.granted && decision.state === "granted");
}

/** Peaking-filter quality factor for a bandwidth in octaves. */
export function bandQ(octaves: number): number {
  const ratio = 2 ** octaves;
  return Math.sqrt(ratio) / (ratio - 1);
}

/** Plain-English list of the cuts, ear by ear, e.g. "left −8 dB at 2000 Hz". */
export function compensationSummary(compensation: EarCompensation): string {
  const ears = [["left", compensation.left], ["right", compensation.right]] as const;
  return ears
    .flatMap(([ear, bands]) => bands.map((band) => `${ear} ${band.gainDb.toFixed(0).replace("-", "−")} dB at ${band.frequencyHz} Hz`))
    .join("; ");
}
