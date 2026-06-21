// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — EEG band classification from beat (entrainment) frequency.
//
// The band a protocol phase targets is determined by its beat frequency, not a
// per-category guess. These boundaries are the standard clinical EEG bands so
// the label shown to the user is derived from the engine's real phase params.

export type BandName = "Delta" | "Theta" | "Alpha" | "Beta" | "Gamma";

/**
 * Classify a beat frequency (Hz) into its EEG band.
 *
 * Boundaries: Delta < 4, Theta 4–<8, Alpha 8–<13, Beta 13–<30, Gamma ≥ 30.
 * Non-finite or negative input is treated as 0 Hz (Delta), so the UI never
 * shows a blank band for malformed engine data.
 */
export function bandForBeat(beatHz: number): BandName {
  const hz = Number.isFinite(beatHz) && beatHz > 0 ? beatHz : 0;
  if (hz < 4) return "Delta";
  if (hz < 8) return "Theta";
  if (hz < 13) return "Alpha";
  if (hz < 30) return "Beta";
  return "Gamma";
}
