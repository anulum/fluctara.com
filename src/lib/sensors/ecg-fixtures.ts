// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Synthetic single-lead ECG for sensor and QRS-detector tests

/** One synthetic heartbeat: when its R peak occurs and how strong it is. */
export interface SyntheticBeat {
  /** Time of the R peak in seconds from the start of the signal. */
  readonly timeS: number;
  /** Scale of the whole complex; `1` gives an R peak of about 1200 µV. */
  readonly amplitude: number;
}

/**
 * Build a synthetic single-lead ECG in µV from explicit beats.
 *
 * Each beat is a biphasic QRS complex (an R peak of about 1200 µV × amplitude between Q and S troughs)
 * with the leading edge of a T wave, drawn from 0.115 s before to 0.154 s after the R peak. Between
 * beats the signal is exactly zero.
 *
 * @param sampleRateHz - Samples per second of the generated signal.
 * @param beats - The beats to draw.
 * @param durationSeconds - Length of the signal in seconds.
 * @returns The samples in µV.
 */
export function makeEcgFromBeats(
  sampleRateHz: number,
  beats: readonly SyntheticBeat[],
  durationSeconds: number,
): number[] {
  const total = Math.round(sampleRateHz * durationSeconds);
  const beforeSamples = (15 / 130) * sampleRateHz;
  const afterSamples = (20 / 130) * sampleRateHz;
  const out = new Array<number>(total).fill(0);
  for (const beat of beats) {
    const center = beat.timeS * sampleRateHz;
    const first = Math.max(0, Math.floor(center - beforeSamples));
    const last = Math.min(total, Math.ceil(center + afterSamples));
    for (let i = first; i < last; i += 1) {
      const dt = (i - center) / sampleRateHz;
      const r = 1200 * Math.exp(-0.5 * (dt / 0.012) ** 2);
      const q = -220 * Math.exp(-0.5 * ((dt + 0.024) / 0.008) ** 2);
      const s = -260 * Math.exp(-0.5 * ((dt - 0.024) / 0.009) ** 2);
      const tWave = 180 * Math.exp(-0.5 * ((dt - 0.22) / 0.04) ** 2);
      out[i] += beat.amplitude * (r + q + s + tWave);
    }
  }
  return out;
}

/**
 * Build a synthetic single-lead ECG in µV at a fixed heart rate, with the first R peak 0.308 s after
 * the start and every beat at amplitude 1.
 *
 * @param sampleRateHz - Samples per second of the generated signal.
 * @param bpm - Heart rate in beats per minute; the R-R interval is `60000 / bpm` ms.
 * @param durationSeconds - Length of the signal in seconds.
 * @returns The samples in µV.
 */
export function makeSyntheticEcg(sampleRateHz: number, bpm: number, durationSeconds: number): number[] {
  const periodS = 60 / bpm;
  const beats: SyntheticBeat[] = [];
  for (let timeS = 40 / 130; timeS < durationSeconds; timeS += periodS) beats.push({ timeS, amplitude: 1 });
  return makeEcgFromBeats(sampleRateHz, beats, durationSeconds);
}

/**
 * Return a deterministic standard-normal generator (a linear congruential generator fed through the
 * Box-Muller transform), so noisy fixtures are identical on every run.
 *
 * @param seed - Any integer; equal seeds give equal sequences.
 * @returns A function that yields the next standard-normal sample.
 */
export function seededGaussian(seed: number): () => number {
  let state = seed >>> 0;
  const uniform = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return (state + 0.5) / 4294967296;
  };
  return () => Math.sqrt(-2 * Math.log(uniform())) * Math.cos(2 * Math.PI * uniform());
}

/**
 * Add white Gaussian noise and a slow sinusoidal baseline wander to a signal.
 *
 * @param samplesUv - The clean signal in µV.
 * @param sampleRateHz - Samples per second of the signal.
 * @param noiseRmsUv - Standard deviation of the white noise in µV.
 * @param wanderUv - Amplitude of a 0.25 Hz baseline wander in µV.
 * @param seed - Seed of the noise sequence.
 * @returns A new array with the noise and wander added.
 */
export function addNoiseAndWander(
  samplesUv: readonly number[],
  sampleRateHz: number,
  noiseRmsUv: number,
  wanderUv: number,
  seed: number,
): number[] {
  const gaussian = seededGaussian(seed);
  return samplesUv.map(
    (v, i) => v + noiseRmsUv * gaussian() + wanderUv * Math.sin((2 * Math.PI * 0.25 * i) / sampleRateHz),
  );
}
