// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Synthetic EEG source for the EVS dashboard
//
// The Entrainment Verification Score engine on the backend is real: it runs a
// spectral analysis of a voltage stream and scores how strongly the brain tracks
// a target frequency. To exercise it without a headset, this module produces an
// honest *demo* EEG signal — a sine at a chosen "actual" frequency over an
// EEG-like 1/f background. It is deterministic (no randomness) so it is testable
// and so consecutive calls stitch into one continuous waveform via `startSample`.
// When the actual frequency matches the target, the real engine returns a high
// score; off-target, a low one. Nothing here fakes the score.

export interface EvsSignalOptions {
  /** The frequency actually present in the synthetic brain signal (Hz). */
  actualHz: number;
  /** Sampling rate (Hz). */
  sampleRate: number;
  /** Number of samples to generate this call. */
  count: number;
  /** Running absolute sample index, for phase continuity across calls. */
  startSample: number;
  /** Amplitude of the target sine, in EEG µV scale (default 25). */
  amplitude?: number;
  /** Amplitude of the EEG-like background floor, µV scale (default 8). */
  backgroundLevel?: number;
}

// A small fixed set of background oscillations, one per band, giving an
// EEG-like broadband floor the target sine must rise above.
const BACKGROUND = [
  { hz: 3, a: 1.0 },
  { hz: 7, a: 0.7 },
  { hz: 11, a: 0.6 },
  { hz: 21, a: 0.4 },
  { hz: 38, a: 0.3 },
] as const;

/** Generate `count` voltage samples of the demo EEG signal. */
export function evsSamples(o: EvsSignalOptions): number[] {
  const amp = o.amplitude ?? 25;
  const bg = o.backgroundLevel ?? 8;
  const out: number[] = new Array<number>(o.count);
  for (let i = 0; i < o.count; i++) {
    const t = (o.startSample + i) / o.sampleRate;
    let v = amp * Math.sin(2 * Math.PI * o.actualHz * t);
    for (const c of BACKGROUND) {
      v += bg * c.a * Math.sin(2 * Math.PI * c.hz * t + c.hz);
    }
    out[i] = v;
  }
  return out;
}

/** Total energy (sum of squares) of a sample buffer — a cheap signal-power proxy. */
export function energy(samples: number[]): number {
  let e = 0;
  for (const v of samples) e += v * v;
  return e;
}
