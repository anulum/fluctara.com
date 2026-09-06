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
}

/** What the sum of the stems does and does not account for. */
export interface StemSumReport {
  left: { maxAbsError: number; atFrame: number };
  right: { maxAbsError: number; atFrame: number };
  /** Frames where more than one stem is sounding: the crossfade, not the tails. */
  overlappingFrames: number;
  /** RMS of the complete capture, so a pass on silence is visible as one. */
  completeRms: number;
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
 * component decomposition is most likely to be wrong.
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
  const channels = ["left", "right"] as const;
  const worst = { left: { maxAbsError: 0, atFrame: -1 }, right: { maxAbsError: 0, atFrame: -1 } };
  let energy = 0;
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
      const error = Math.abs(result.complete[channel][frame] - result.masterVolume * total);
      if (error > worst[channel].maxAbsError) {
        worst[channel] = { maxAbsError: error, atFrame: frame };
      }
    }
    energy += result.complete.left[frame] * result.complete.left[frame];
  }
  return {
    left: worst.left,
    right: worst.right,
    overlappingFrames,
    completeRms: Math.sqrt(energy / frames),
  };
}
