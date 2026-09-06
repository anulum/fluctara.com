// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Comparing summed component stems against the complete capture
//
// Separated from the capture itself because it needs no browser: the capture can
// only run against a real audio graph, and this can be held to every case a
// decomposition can fail in.

/** One scene's captured output, named by where it came from. */
export interface StemWindow {
  index: number;
  cycle: number;
  left: number[];
  right: number[];
}

/** Both halves of the comparison, captured on one frame window of one run. */
export interface StemCaptureResult {
  rate: number;
  frames: number;
  startFrame: number;
  masterVolume: number;
  /** The route the complete capture passed through, needed to interpret it. */
  route: { mode: string; pan: number; preservesChannelIdentity: boolean };
  complete: { left: number[]; right: number[] };
  stems: StemWindow[];
  /**
   * The ambient bed's own output, before the master bus, when one was playing.
   *
   * Absent means no bed was attached for this capture — which is a different
   * statement from a bed that was attached and silent, and `bedRms` tells the
   * two apart.
   */
  bed?: { left: number[]; right: number[] };
}

/** What the sum of the stems does and does not account for. */
export interface StemSumReport {
  left: { maxAbsError: number; atFrame: number };
  right: { maxAbsError: number; atFrame: number };
  /** Frames where more than one stem is sounding: the crossfade, not the tails. */
  overlappingFrames: number;
  /** RMS of the complete capture, so a pass on silence is visible as one. */
  completeRms: number;
  /**
   * RMS of the bed, or null when no bed was captured.
   *
   * Reported for the same reason as `completeRms`: a decomposition that agrees
   * because the bed contributed nothing has proved nothing about the bed, and
   * this lane has already recorded one margin that was vacuous for exactly that
   * reason.
   */
  bedRms: number | null;
}

/**
 * Compare the summed component stems against the complete captured output.
 *
 * The graph is scenes to scene gain to master to route, so for a route that
 * preserves channel identity the whole is exactly the master volume times the
 * sum of the parts. Any other route mixes channels and this relation does not
 * hold, so it is refused rather than reported with a caveat.
 *
 * `overlappingFrames` is reported because a sum that agrees only where one scene
 * sounds alone has proved nothing about the crossfade, which is where a
 * component decomposition is most likely to be wrong. It counts scenes only: a
 * bed sounds throughout and would otherwise make every frame look like an
 * overlap.
 *
 * When a bed is present it joins the sum as one more component, so the relation
 * checked is `complete = masterVolume * (Σ scenes + bed)`. Rearranged, that is
 * the card's own comparison: the complete capture minus the bed is the carrier.
 *
 * @throws when the route does not preserve channel identity, or when the capture
 * lengths disagree.
 */
export function stemSumError(result: StemCaptureResult): StemSumReport {
  if (!result.route.preservesChannelIdentity) {
    throw new Error("Stem sum is only defined for an identity-preserving route");
  }
  const frames = result.frames;
  if (result.complete.left.length !== frames || result.complete.right.length !== frames) {
    throw new Error("Stem and complete captures disagree on length");
  }
  for (const stem of result.stems) {
    if (stem.left.length !== frames || stem.right.length !== frames) {
      throw new Error("Stem and complete captures disagree on length");
    }
  }
  if (result.bed !== undefined &&
      (result.bed.left.length !== frames || result.bed.right.length !== frames)) {
    throw new Error("Stem and complete captures disagree on length");
  }
  const channels = ["left", "right"] as const;
  const worst = { left: { maxAbsError: 0, atFrame: -1 }, right: { maxAbsError: 0, atFrame: -1 } };
  let energy = 0;
  let bedEnergy = 0;
  let overlappingFrames = 0;
  for (let frame = 0; frame < frames; frame++) {
    let sounding = 0;
    for (const stem of result.stems) {
      if (stem.left[frame] !== 0 || stem.right[frame] !== 0) sounding += 1;
    }
    if (sounding > 1) overlappingFrames += 1;
    for (const channel of channels) {
      let total = 0;
      for (const stem of result.stems) total += stem[channel][frame];
      if (result.bed !== undefined) total += result.bed[channel][frame];
      const error = Math.abs(result.complete[channel][frame] - result.masterVolume * total);
      if (error > worst[channel].maxAbsError) {
        worst[channel] = { maxAbsError: error, atFrame: frame };
      }
    }
    energy += result.complete.left[frame] * result.complete.left[frame];
    if (result.bed !== undefined) bedEnergy += result.bed.left[frame] * result.bed.left[frame];
  }
  return {
    left: worst.left,
    right: worst.right,
    overlappingFrames,
    completeRms: Math.sqrt(energy / frames),
    bedRms: result.bed === undefined ? null : Math.sqrt(bedEnergy / frames),
  };
}
