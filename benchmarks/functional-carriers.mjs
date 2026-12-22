// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Node/V8 throughput benchmark for functional carriers and LAeq dose tracking

import { performance } from "node:perf_hooks";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { meanUncertainty } from "./uncertainty.mjs";

function loadTsModule(relPath, exportsMap = {}) {
  const fullPath = resolve(process.cwd(), relPath);
  const source = readFileSync(fullPath, "utf8");
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const mod = { exports: {} };
  const req = (id) => {
    if (id in exportsMap) return exportsMap[id];
    throw new Error(`Unexpected benchmark import: ${id}`);
  };
  const fn = new Function("module", "exports", "require", transpiled);
  fn(mod, mod.exports, req);
  return mod.exports;
}

const doseMod = loadTsModule("src/lib/acoustic-dose.ts");
const carrierMod = loadTsModule("src/lib/functional-carriers.ts", {
  "./api": { authenticatedFetch: async () => new Response() },
  "./acoustic-dose": doseMod,
});

function medianMs(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function bench(name, fn, rounds = 15) {
  fn();
  const times = [];
  for (let i = 0; i < rounds; i += 1) {
    const t0 = performance.now();
    fn();
    times.push(performance.now() - t0);
  }
  return { name, median_ms: Number(medianMs(times).toFixed(3)), uncertainty_ms: meanUncertainty(times) };
}

const sampleRateHz = 48_000;
const twoSecFrames = 96_000;
const sampleTriad = carrierMod.generateHarmonicTriad({
  sampleRateHz,
  numSamples: twoSecFrames,
  tuning: "verdi_432",
  voicing: "major_just",
  beatHz: 7.83,
});

const rows = [
  bench("harmonic_triad_2s_48khz_stereo", () =>
    carrierMod.generateHarmonicTriad({
      sampleRateHz,
      numSamples: twoSecFrames,
      tuning: "cosmic_octave_136_10",
      voicing: "golden_phi",
      beatHz: 7.83,
    }),
  ),
  bench("velvet_pink_2s_48khz_stereo", () =>
    carrierMod.generateVelvetPinkCarrier({
      sampleRateHz,
      numSamples: twoSecFrames,
      alpha: 1.0,
      centerHz: 220,
      qFactor: 5.0,
    }),
  ),
  bench("lufs_dbtp_master_2s_48khz_stereo", () =>
    carrierMod.normaliseLufsDbtp(sampleTriad.left, sampleTriad.right, sampleRateHz),
  ),
  bench("iec61672_laeq_dose_2s_48khz_stereo", () => {
    const tracker = new doseMod.AcousticDoseTracker(sampleRateHz, 94);
    tracker.ingestStereo(sampleTriad.left, sampleTriad.right);
  }),
];

for (const row of rows) {
  row.realtime_factor = Number((2000 / row.median_ms).toFixed(1));
  if (row.median_ms > 500) {
    throw new Error(`Benchmark ${row.name} exceeded 500 ms budget: ${row.median_ms} ms`);
  }
}

console.log(JSON.stringify({ schema: "fluctara.bench-functional-carriers.v1", rows }, null, 2));
