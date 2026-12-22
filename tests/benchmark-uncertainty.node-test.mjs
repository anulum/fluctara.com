// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The stated uncertainty agrees with the GUM's own table and example
import assert from "node:assert/strict";
import test from "node:test";
import { coverageFactor, meanUncertainty } from "../benchmarks/uncertainty.mjs";

test("coverage factors equal the 95 % column of JCGM 100:2008, table G.2", () => {
  const table = { 1: 12.71, 2: 4.3, 3: 3.18, 4: 2.78, 5: 2.57, 9: 2.26, 10: 2.23, 19: 2.09, 20: 2.09, 50: 2.01, 100: 1.984 };
  for (const [degrees, factor] of Object.entries(table)) {
    const digits = degrees === "100" ? 3 : 2;
    assert.equal(Number(coverageFactor(Number(degrees)).toFixed(digits)), factor, `${degrees} degrees`);
  }
});

test("twenty thermometer readings give the uncertainty of JCGM 100:2008, 4.4.3", () => {
  const readings = [
    96.9, 98.18, 98.25, 98.61, 99.03, 99.49, 99.56, 99.74, 99.89, 100.07,
    100.33, 100.42, 100.68, 100.95, 101.11, 101.2, 101.57, 101.84, 102.36, 102.72,
  ];
  const result = meanUncertainty(readings);
  assert.equal(result.count, 20);
  assert.equal(result.mean.toFixed(3), "100.145");
  assert.equal(result.standard_uncertainty.toFixed(3), "0.333");
  assert.equal(result.expanded_uncertainty, result.coverage_factor * result.standard_uncertainty);
  assert.equal(result.coverage_probability, 0.95);
});

test("one sample states no uncertainty and no sample is refused", () => {
  assert.deepEqual(meanUncertainty([3]), {
    count: 1, mean: 3, standard_uncertainty: null, coverage_factor: null,
    coverage_probability: 0.95, expanded_uncertainty: null,
  });
  assert.throws(() => meanUncertainty([]), /At least one sample/);
});
