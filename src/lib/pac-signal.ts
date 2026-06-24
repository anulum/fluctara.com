// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Synthetic theta–gamma signal for the PAC screen
//
// The backend measures phase–amplitude coupling (PAC) for real. To exercise it
// without a headset, this builds an honest demo signal: a theta carrier plus a
// gamma carrier whose amplitude is modulated by the theta phase. The `coupling`
// knob (0–1) sets how strongly the gamma envelope tracks theta — at 0 the two are
// independent (no coupling), at 1 the gamma bursts ride the theta peaks (strong
// coupling). Deterministic, so it is testable and reproducible.

export interface PacSignalOptions {
  /** Theta (phase) frequency, Hz. */
  thetaHz: number;
  /** Gamma (amplitude) frequency, Hz. */
  gammaHz: number;
  /** Coupling strength 0–1 (how much theta phase modulates gamma amplitude). */
  coupling: number;
  /** Sampling rate, Hz. */
  sampleRate: number;
  /** Number of samples to generate. */
  count: number;
}

/** Generate a theta–gamma phase-amplitude-coupled demo signal. */
export function pacSignal(o: PacSignalOptions): number[] {
  const c = Math.max(0, Math.min(1, o.coupling));
  const out = new Array<number>(o.count);
  for (let i = 0; i < o.count; i++) {
    const t = i / o.sampleRate;
    const thetaPhase = 2 * Math.PI * o.thetaHz * t;
    const theta = Math.sin(thetaPhase);
    // Gamma envelope rises toward the theta peak; at c=0 it is flat (uncoupled).
    const gammaEnv = 1 + c * 0.9 * (0.5 * (1 + Math.sin(thetaPhase)));
    out[i] = theta + 0.5 * gammaEnv * Math.sin(2 * Math.PI * o.gammaHz * t);
  }
  return out;
}
