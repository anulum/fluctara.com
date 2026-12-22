// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Uncertainty of repeated benchmark timings

/** Probability that the interval of the expanded uncertainty is meant to cover. */
export const COVERAGE_PROBABILITY = 0.95;

/**
 * Probability that Student's t lies within `±t`, by the finite series for whole degrees of
 * freedom (Abramowitz and Stegun, 26.7.3 and 26.7.4).
 */
function studentWithin(t, degrees) {
  const theta = Math.atan(t / Math.sqrt(degrees));
  const cosine = Math.cos(theta);
  const odd = degrees % 2 === 1;
  let term = odd ? cosine : 1;
  let sum = degrees === 1 ? 0 : term;
  for (let k = odd ? 3 : 2; k < degrees; k += 2) {
    term *= ((k - 1) / k) * cosine ** 2;
    sum += term;
  }
  return odd ? (2 / Math.PI) * (theta + Math.sin(theta) * sum) : Math.sin(theta) * sum;
}

/** Coverage factor for a mean with `degrees` degrees of freedom, by bisection. */
export function coverageFactor(degrees) {
  let low = 0;
  let high = 16;
  while (high - low > 1e-12) {
    const middle = (low + high) / 2;
    if (studentWithin(middle, degrees) < COVERAGE_PROBABILITY) low = middle;
    else high = middle;
  }
  return high;
}

/**
 * Evaluate the mean of repeated timings and its expanded uncertainty.
 *
 * The standard uncertainty is the experimental standard deviation of the mean, and the coverage
 * factor is the Student t quantile (JCGM 100:2008, 4.2 and G.3). It describes how far repetition
 * on the same host scatters. It covers neither differences between hosts nor a load that shifts
 * every sample, and it assumes that the samples do not depend on each other. One sample shows no
 * scatter, so its uncertainties and coverage factor are `null`.
 */
export function meanUncertainty(samples) {
  const count = samples.length;
  if (count === 0) throw new Error("At least one sample is required");
  const mean = samples.reduce((sum, value) => sum + value, 0) / count;
  let standard = null;
  let factor = null;
  if (count > 1) {
    const squares = samples.reduce((sum, value) => sum + (value - mean) ** 2, 0);
    standard = Math.sqrt(squares / (count - 1) / count);
    factor = coverageFactor(count - 1);
  }
  return {
    count,
    mean,
    standard_uncertainty: standard,
    coverage_factor: factor,
    coverage_probability: COVERAGE_PROBABILITY,
    expanded_uncertainty: standard === null ? null : factor * standard,
  };
}
