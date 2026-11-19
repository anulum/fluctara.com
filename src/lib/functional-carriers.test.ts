// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Functional carriers, `-16 LUFS` / `-1 dBTP` mastering, and API client tests

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CHORD_VOICINGS,
  DEFAULT_CEILING_DBTP,
  DEFAULT_TARGET_LUFS,
  TUNING_PROFILES,
  VELVET_PINK_GOVERNANCE,
  fetchFunctionalCarrierCatalogue,
  generateHarmonicTriad,
  generateVelvetPinkCarrier,
  normaliseLufsDbtp,
  projectServerAcousticDose,
  renderServerFunctionalCarrierWav,
  type ChordVoicingId,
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
    await expect(fetchFunctionalCarrierCatalogue()).rejects.toThrow("HTTP 422");
    await expect(renderServerFunctionalCarrierWav({})).rejects.toThrow("HTTP 422");
    await expect(projectServerAcousticDose(78, 1)).rejects.toThrow("HTTP 422");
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
});
