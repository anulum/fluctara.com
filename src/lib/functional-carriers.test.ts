// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Functional carriers, `-16 LUFS` / `-1 dBTP` mastering, and API client tests

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CANONICAL_5LIMIT_RATIOS,
  CHORD_VOICINGS,
  DEFAULT_CEILING_DBTP,
  DEFAULT_TARGET_LUFS,
  TONNETZ_HARMONY_GOVERNANCE,
  TUNING_PROFILES,
  VELVET_PINK_GOVERNANCE,
  applyTonnetzTransform,
  fetchFunctionalCarrierCatalogue,
  generateHarmonicTriad,
  generateVelvetPinkCarrier,
  normaliseLufsDbtp,
  projectServerAcousticDose,
  renderServerFunctionalCarrierWav,
  triadFiveLimitRatios,
  type ChordVoicingId,
  type TonnetzTransform,
  type TonnetzTriad,
  type TuningProfileId,
} from "./functional-carriers";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("functional harmonic carriers and velvet-pink envelopes", () => {
  it("labels all non-standard tunings as cultural or exploratory non-clinical profiles", () => {
    expect(TUNING_PROFILES.standard_440.claim_stage).toBe("exploratory");
    expect(TUNING_PROFILES.verdi_432.claim_stage).toBe("cultural");
    expect(TUNING_PROFILES.cosmic_octave_136_10.claim_stage).toBe("cultural");
    expect(TUNING_PROFILES.schumann_harmonic_7_83.claim_stage).toBe("exploratory");
    expect(TUNING_PROFILES.golden_lattice_phi.claim_stage).toBe("cultural");
    expect(VELVET_PINK_GOVERNANCE.claim_stage).toBe("exploratory");
  });

  it("generates deterministic velvet-pink and harmonic triads and masters to -16 LUFS / -1 dBTP", () => {
    const vp1 = generateVelvetPinkCarrier({ sampleRateHz: 48_000, numSamples: 24_000, seed: 42 });
    const vp2 = generateVelvetPinkCarrier({ sampleRateHz: 48_000, numSamples: 24_000, seed: 42 });
    expect(vp1.left).toEqual(vp2.left);
    expect(vp1.right).toEqual(vp2.right);
    expect(vp1.left).not.toEqual(vp1.right);

    for (const tuning of Object.keys(TUNING_PROFILES) as TuningProfileId[]) {
      for (const voicing of Object.keys(CHORD_VOICINGS) as ChordVoicingId[]) {
        const triad = generateHarmonicTriad({
          sampleRateHz: 48_000,
          numSamples: 24_000,
          tuning,
          voicing,
          beatHz: 7.83,
          envelopeDepth: 0.2,
          amplitude: 0.45,
        });
        const mastered = normaliseLufsDbtp(triad.left, triad.right, 48_000);
        expect(mastered.gated).toBe(true);
        expect(mastered.outputTruePeakDbtp).toBeLessThanOrEqual(DEFAULT_CEILING_DBTP + 0.05);
        if (!mastered.ceilingClamped) {
          expect(Math.abs(mastered.outputLufs - DEFAULT_TARGET_LUFS)).toBeLessThan(0.2);
        }
      }
    }

    // Short ungated (< 0.4 s) + impulse ceiling clamp + fade=0 tiny buffer.
    const tiny = generateHarmonicTriad({ sampleRateHz: 8_000, numSamples: 3 });
    expect(tiny.left.length).toBe(3);
    const shortMaster = normaliseLufsDbtp(
      vp1.left.subarray(0, 4800),
      vp1.right.subarray(0, 4800),
      48_000,
    );
    expect(shortMaster.gated).toBe(false);
    const impulse = new Float32Array(24_000);
    impulse[500] = 0.95;
    const clamped = normaliseLufsDbtp(impulse, impulse, 48_000);
    expect(clamped.ceilingClamped).toBe(true);
    expect(clamped.outputTruePeakDbtp).toBeLessThanOrEqual(DEFAULT_CEILING_DBTP + 0.05);
  });

  it("validates all synthesis and mastering bounds fail-closed", () => {
    expect(() => generateVelvetPinkCarrier({ sampleRateHz: 4000 })).toThrow("sampleRateHz");
    expect(() => generateVelvetPinkCarrier({ numSamples: 0 })).toThrow("numSamples");
    expect(() => generateVelvetPinkCarrier({ alpha: 3 })).toThrow("alpha");
    expect(() => generateVelvetPinkCarrier({ sampleRateHz: 8000, centerHz: 4000 })).toThrow(
      "centerHz",
    );
    expect(() => generateVelvetPinkCarrier({ qFactor: 0.1 })).toThrow("qFactor");
    expect(() => generateVelvetPinkCarrier({ velvetDensityHz: 10 })).toThrow("velvetDensityHz");
    expect(() => generateVelvetPinkCarrier({ velvetMix: 2 })).toThrow("velvetMix");
    expect(() => generateVelvetPinkCarrier({ modulationHz: 0.01 })).toThrow("modulationHz");
    expect(() => generateVelvetPinkCarrier({ modulationDepth: -1 })).toThrow("modulationDepth");
    expect(() => generateVelvetPinkCarrier({ interauralPhaseOffsetRad: 4 })).toThrow(
      "interauralPhaseOffsetRad",
    );
    expect(() => generateVelvetPinkCarrier({ amplitude: 0 })).toThrow("amplitude");
    expect(() => generateVelvetPinkCarrier({ seed: -1 })).toThrow("seed");

    expect(() =>
      generateHarmonicTriad({ tuning: "bad" as unknown as TuningProfileId }),
    ).toThrow("unsupported_tuning_profile");
    expect(() =>
      generateHarmonicTriad({ voicing: "bad" as unknown as ChordVoicingId }),
    ).toThrow("unsupported_chord_voicing");
    expect(() => generateHarmonicTriad({ sampleRateHz: 4000 })).toThrow("sampleRateHz");
    expect(() => generateHarmonicTriad({ numSamples: 0 })).toThrow("numSamples");
    expect(() => generateHarmonicTriad({ rootHz: 10 })).toThrow("rootHz");
    expect(() => generateHarmonicTriad({ beatHz: 0.01 })).toThrow("beatHz");
    expect(() => generateHarmonicTriad({ envelopeDepth: 2 })).toThrow("envelopeDepth");
    expect(() => generateHarmonicTriad({ amplitude: 0 })).toThrow("amplitude");
    expect(() => generateHarmonicTriad({ rootHz: 55, beatHz: 100 })).toThrow("below 20 Hz");
    expect(() =>
      generateHarmonicTriad({
        sampleRateHz: 8000,
        rootHz: 1600,
        voicing: "schumann_modes",
        beatHz: 100,
      }),
    ).toThrow("Nyquist");

    const one = new Float32Array([0.1, -0.1]);
    expect(() => normaliseLufsDbtp(one, one, 32_000)).toThrow("44100 or 48000");
    expect(() => normaliseLufsDbtp(one, new Float32Array([0.1]), 48_000)).toThrow("equal length");
    expect(() => normaliseLufsDbtp(new Float32Array([Number.NaN]), new Float32Array([0.1]), 48_000)).toThrow(
      "finite",
    );
    expect(() => normaliseLufsDbtp(one, one, 48_000, -1)).toThrow("targetLufs");
    expect(() => normaliseLufsDbtp(one, one, 48_000, -16, 0)).toThrow("ceilingDbtp");
    expect(() => normaliseLufsDbtp(new Float32Array(100), new Float32Array(100), 48_000)).toThrow(
      "silent",
    );
  });

  it("calls server functional-carrier catalogue, WAV render, and dose endpoints", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: string) => {
        if (input.endsWith("/catalogue")) {
          return Response.json({ schema_version: "fluctara.functional-carriers.v1" });
        }
        if (input.endsWith("/render")) {
          return new Response(new Uint8Array([82, 73, 70, 70]), {
            status: 200,
            headers: {
              "Content-Type": "audio/wav",
              "X-Fluctara-Integrated-LUFS": "-16.00",
              "X-Fluctara-True-Peak-dBTP": "-1.20",
              "X-Fluctara-LAeq-dBA": "77.90",
              "X-Fluctara-Claim-Stage": "cultural",
            },
          });
        }
        return Response.json({
          sample_rate_hz: 48_000,
          frames_processed: 48_000,
          elapsed_seconds: 1,
          reference_spl_dba: 94,
          laeq_dbfs: -16,
          estimated_laeq_dba: 78,
          lex_8h_dba: 33.4,
          dose_percent_80dba_8h: 0.002,
          status: "nominal",
          authority: "digital_iec61672_a_weighting_with_nominal_spl_offset_not_calibrated_dosimeter",
        });
      }),
    );

    const cat = await fetchFunctionalCarrierCatalogue();
    expect(cat.schema_version).toBe("fluctara.functional-carriers.v1");
    const wav = await renderServerFunctionalCarrierWav({ mode: "harmonic_triad" });
    expect(wav.integratedLufs).toBe(-16);
    expect(wav.truePeakDbtp).toBe(-1.2);
    expect(wav.estimatedLaeqDba).toBe(77.9);
    expect(wav.claimStage).toBe("cultural");
    const dose = await projectServerAcousticDose(78, 1);
    expect(dose.status).toBe("nominal");

    vi.stubGlobal("fetch", vi.fn(async () => new Response("err", { status: 422 })));
    await expect(fetchFunctionalCarrierCatalogue()).rejects.toThrow("The functional carriers could not be loaded. The server did not accept this.");
    await expect(renderServerFunctionalCarrierWav({})).rejects.toThrow("The functional carrier could not be rendered. The server did not accept this.");
    await expect(projectServerAcousticDose(78, 1)).rejects.toThrow("The acoustic dose could not be calculated. The server did not accept this.");
  });

  it("keeps the ceiling when the true peak lies between samples at either buffer edge", () => {
    // Two equal samples overshoot between them (about 1.25×); at the very start and end only the
    // head and tail windows of the true-peak meter see that overshoot.
    const edges = new Float32Array(42);
    edges.set([0.8, 0.8], 0);
    edges.set([0.85, 0.85], 40);
    const short = new Float32Array([0.5, 0.5, -0.5, -0.5, 0.5]);
    // Longer than one 400 ms gating block, so the meter runs its gates and finds nothing above them.
    const silence = new Float32Array(24_000);
    expect(() => normaliseLufsDbtp(silence, silence.slice(), 48_000)).toThrow("cannot normalise silent audio");
    for (const signal of [edges, short]) {
      const mastered = normaliseLufsDbtp(signal, signal.slice(), 48_000);
      expect(mastered.outputTruePeakDbtp).toBeLessThanOrEqual(-1 + 1e-6);
    }
  });

  it("falls back to the mastering targets and an exploratory stage when render headers are missing", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1]), { status: 200 })));
    expect(await renderServerFunctionalCarrierWav({})).toMatchObject({
      integratedLufs: -16, truePeakDbtp: -1, estimatedLaeqDba: null, claimStage: "exploratory",
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1]), {
      status: 200, headers: { "X-Fluctara-LAeq-dBA": "silent", "X-Fluctara-Claim-Stage": "exploratory" },
    })));
    expect((await renderServerFunctionalCarrierWav({})).estimatedLaeqDba).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(new Uint8Array([1]), {
      status: 200, headers: { "X-Fluctara-LAeq-dBA": "loud" },
    })));
    expect((await renderServerFunctionalCarrierWav({})).estimatedLaeqDba).toBeNull();
  });

  it("enforces exact Neo-Riemannian involutions and bounded 5-limit JI ratios with zero comma drift", () => {
    expect(TONNETZ_HARMONY_GOVERNANCE.claim_stage).toBe("exploratory");
    expect(CANONICAL_5LIMIT_RATIOS[0]).toEqual([1, 1]);
    expect(CANONICAL_5LIMIT_RATIOS[4]).toEqual([5, 4]);
    expect(CANONICAL_5LIMIT_RATIOS[7]).toEqual([3, 2]);
    expect(CANONICAL_5LIMIT_RATIOS[11]).toEqual([15, 8]);

    const transforms: readonly TonnetzTransform[] = ["P", "L", "R", "N", "S"];
    for (let pc = 0; pc < 12; pc += 1) {
      for (const mode of ["major", "minor"] as const) {
        const tri: TonnetzTriad = { rootPc: pc, mode };
        for (const t of transforms) {
          expect(applyTonnetzTransform(applyTonnetzTransform(tri, t), t)).toEqual(tri);
        }
      }
    }
    const commaCycle: readonly TonnetzTransform[] = ["N", "P", "N", "P", "N", "P", "N", "P", "L", "P"];
    let state: TonnetzTriad = { rootPc: 0, mode: "major" };
    for (let rep = 0; rep < 6; rep += 1) {
      for (const t of commaCycle) state = applyTonnetzTransform(state, t);
    }
    expect(state).toEqual({ rootPc: 0, mode: "major" });
    expect(triadFiveLimitRatios(state)).toEqual([1, 1.25, 1.5]);

    // Verify all 24 major/minor triads match Rust TriadState::five_limit_fraction_pairs
    // exactly (root anchored on CANONICAL_5LIMIT_RATIOS, third 5/4 or 6/5, fifth 3/2 pure).
    const rustTable: readonly [number, "major" | "minor", readonly [number, number, number]][] = [
      [0, "major", [1 / 1, 5 / 4, 3 / 2]],
      [0, "minor", [1 / 1, 6 / 5, 3 / 2]],
      [1, "major", [16 / 15, 4 / 3, 8 / 5]],
      [1, "minor", [16 / 15, 32 / 25, 8 / 5]],
      [2, "major", [9 / 8, 45 / 32, 27 / 16]],
      [2, "minor", [9 / 8, 27 / 20, 27 / 16]],
      [3, "major", [6 / 5, 3 / 2, 9 / 5]],
      [3, "minor", [6 / 5, 36 / 25, 9 / 5]],
      [4, "major", [5 / 4, 25 / 16, 15 / 8]],
      [4, "minor", [5 / 4, 3 / 2, 15 / 8]],
      [5, "major", [4 / 3, 5 / 3, 1 / 1]],
      [5, "minor", [4 / 3, 8 / 5, 1 / 1]],
      [6, "major", [45 / 32, 225 / 128, 135 / 128]],
      [6, "minor", [45 / 32, 27 / 16, 135 / 128]],
      [7, "major", [3 / 2, 15 / 8, 9 / 8]],
      [7, "minor", [3 / 2, 9 / 5, 9 / 8]],
      [8, "major", [8 / 5, 1 / 1, 6 / 5]],
      [8, "minor", [8 / 5, 48 / 25, 6 / 5]],
      [9, "major", [5 / 3, 25 / 24, 5 / 4]],
      [9, "minor", [5 / 3, 1 / 1, 5 / 4]],
      [10, "major", [9 / 5, 9 / 8, 27 / 20]],
      [10, "minor", [9 / 5, 27 / 25, 27 / 20]],
      [11, "major", [15 / 8, 75 / 64, 45 / 32]],
      [11, "minor", [15 / 8, 9 / 8, 45 / 32]],
    ];
    for (const [rootPc, mode, expected] of rustTable) {
      const got = triadFiveLimitRatios({ rootPc, mode });
      expect(got[0]).toBeCloseTo(expected[0], 12);
      expect(got[1]).toBeCloseTo(expected[1], 12);
      expect(got[2]).toBeCloseTo(expected[2], 12);
      const thirdRatio = got[1] / got[0] < 1 ? (2 * got[1]) / got[0] : got[1] / got[0];
      const fifthRatio = got[2] / got[0] < 1 ? (2 * got[2]) / got[0] : got[2] / got[0];
      expect(thirdRatio).toBeCloseTo(mode === "major" ? 5 / 4 : 6 / 5, 12);
      expect(fifthRatio).toBeCloseTo(3 / 2, 12);
    }
    // Regression guard: E major third must be pure 25/16 (386.31 c above 5/4), NOT wolf 8/5 (+41 c).
    const eMaj = triadFiveLimitRatios({ rootPc: 4, mode: "major" });
    expect(Math.abs(eMaj[1] - 8 / 5)).toBeGreaterThan(0.03);
  });

  it("measures finite ungated loudness when ceiling attenuation pushes every 400 ms block below -70 LUFS", () => {
    const sampleRateHz = 48_000;
    const n = Math.round(sampleRateHz * 1.0);
    const left = new Float32Array(n);
    const right = new Float32Array(n);
    // High-crest K-weighted signal: a zero-slope Hann-shaped infrasonic swell (0.9 true peak,
    // attenuated by the BS.1770 RLB high-pass filter) plus a quiet 1 kHz bed just above -70 LUFS.
    // Clamping the peak to -12 dBTP attenuates every 400 ms block below BS.1770's -70 LUFS
    // absolute gate, exercising the ungated finite loudness path.
    for (let i = 0; i < n; i += 1) {
      const t = i / sampleRateHz;
      const sample = 0.45 * (1 - Math.cos(2 * Math.PI * t)) + 0.00035 * Math.sin(2 * Math.PI * 1000 * t);
      left[i] = sample;
      right[i] = sample;
    }
    const res = normaliseLufsDbtp(left, right, sampleRateHz, -16, -12);
    expect(res.ceilingClamped).toBe(true);
    expect(res.inputLufs).toBeGreaterThan(-70);
    expect(res.outputLufs).toBeLessThan(-70);
    expect(res.outputTruePeakDbtp).toBeLessThanOrEqual(-11.99);
  });
});
