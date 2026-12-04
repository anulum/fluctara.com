// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — IEC 61672-1 A-weighting and cumulative 8-hour acoustic dose tests

import { describe, expect, it } from "vitest";
import {
  AcousticDoseTracker,
  EIGHT_HOUR_SECONDS,
  projectAcousticDose,
} from "./acoustic-dose";

describe("AcousticDoseTracker & projectAcousticDose", () => {
  it("matches IEC 61672-1 Class-1 A-weighting curve across 31.5 Hz .. 16 kHz", () => {
    const targets: readonly [number, number, number][] = [
      [31.5, -39.4, 1.5],
      [63, -26.2, 1.0],
      [125, -16.1, 0.7],
      [250, -8.6, 0.5],
      [500, -3.2, 0.4],
      [1000, 0.0, 0.15],
      [2000, 1.2, 0.5],
      [4000, 1.0, 0.6],
      [8000, -1.1, 1.1],
      [16000, -6.6, 2.0],
    ];
    for (const [freqHz, expectedDb, tolDb] of targets) {
      const tracker = new AcousticDoseTracker(48_000, 94);
      const total = 48_000;
      const fade = 2_400;
      const wave = new Float32Array(total);
      let sqSum = 0;
      for (let n = 0; n < total; n += 1) {
        let win = 1;
        if (n < fade) win = 0.5 * (1 - Math.cos((Math.PI * n) / fade));
        else if (n >= total - fade) win = 0.5 * (1 - Math.cos((Math.PI * (total - 1 - n)) / fade));
        const s = 0.1 * win * Math.sin((2 * Math.PI * freqHz * n) / 48_000);
        wave[n] = s;
        sqSum += s * s;
      }
      const unweightedDbfs = 10 * Math.log10(sqSum / total);
      const snap = tracker.ingestStereo(wave, wave);
      const relDb = (snap.laeq_dbfs ?? -120) - unweightedDbfs;
      expect(Math.abs(relDb - expectedDb)).toBeLessThanOrEqual(tolDb);
    }
  });

  it("tracks cumulative 8-hour dose, 96 kHz direct rate, reset, and advisory statuses", () => {
    const tracker = new AcousticDoseTracker(48_000, 94);
    expect(tracker.snapshot().laeq_dbfs).toBeNull();

    // 80 dBA at 94 dB reference -> -14 dBFS RMS -> peak = sqrt(2)*10^(-14/20)
    const peak = Math.SQRT2 * 10 ** (-14 / 20);
    const sec = new Float32Array(48_000);
    for (let n = 0; n < 48_000; n += 1) {
      sec[n] = peak * Math.sin((2 * Math.PI * 1000 * n) / 48_000);
    }
    const snap = tracker.ingestStereo(sec, sec);
    expect(Math.abs((snap.estimated_laeq_dba ?? 0) - 80)).toBeLessThan(0.08);
    expect(snap.status).toBe("nominal");

    tracker.reset();
    expect(tracker.snapshot().frames_processed).toBe(0);

    // Direct >= 88.2 kHz path + caution and exceeded classifications.
    const hiRate = new AcousticDoseTracker(96_000, 94);
    const loud = new Float32Array(9600);
    const mid = new Float32Array(9600);
    for (let n = 0; n < 9600; n += 1) {
      loud[n] = 0.9 * Math.sin((2 * Math.PI * 1000 * n) / 96_000);
      mid[n] = 0.35 * Math.sin((2 * Math.PI * 1000 * n) / 96_000);
    }
    expect(hiRate.ingestStereo(mid, mid).status).toBe("caution");
    hiRate.reset();
    expect(hiRate.ingestStereo(loud, loud).status).toBe("exceeded");

    const proj100 = projectAcousticDose(80, EIGHT_HOUR_SECONDS);
    expect(proj100.dose_percent_80dba_8h).toBeCloseTo(100, 5);
    expect(proj100.status).toBe("exceeded");
    expect(projectAcousticDose(80, EIGHT_HOUR_SECONDS * 0.6).status).toBe("caution");
    expect(projectAcousticDose(72, 3600).status).toBe("nominal");
  });

  it("rejects out-of-range rates, non-finite samples, and mismatched channel counts", () => {
    expect(() => new AcousticDoseTracker(4000, 94)).toThrow("sampleRateHz");
    expect(() => new AcousticDoseTracker(48_000, 40)).toThrow("referenceSplDba");
    const tracker = new AcousticDoseTracker(48_000, 94);
    expect(() => tracker.ingestStereo(new Float32Array(4), new Float32Array(3))).toThrow(
      "identical frame counts",
    );
    expect(() =>
      tracker.ingestStereo(new Float32Array([Number.NaN]), new Float32Array([0])),
    ).toThrow("finite");
    expect(() => projectAcousticDose(80, 10, 4000)).toThrow("sampleRateHz");
    expect(() => projectAcousticDose(80, 10, 48_000, 130)).toThrow("referenceSplDba");
    expect(() => projectAcousticDose(-1, 10)).toThrow("estimatedLaeqDba");
    expect(() => projectAcousticDose(80, 0)).toThrow("elapsedSeconds");
  });

  it("matches pre-optimisation IEEE-754 golden dose outputs bit-for-bit across all sample rates and chunk boundaries", () => {
    const f64Hex = (v: number | null): string => {
      if (v === null) return "null";
      const buf = new ArrayBuffer(8);
      new Float64Array(buf)[0] = v;
      return new BigUint64Array(buf)[0].toString(16).padStart(16, "0");
    };

    const goldens: readonly {
      rate: number;
      frames: number;
      laeqHex: string;
      estHex: string;
      lexHex: string;
      doseHex: string;
    }[] = [
      {
        rate: 44_100,
        frames: 11_025,
        laeqHex: "c0373d245ebb07ea",
        estHex: "4051b0b6e8513e06",
        lexHex: "4034258a221d97ca",
        doseHex: "3f1b1d58f5ed2dc9",
      },
      {
        rate: 48_000,
        frames: 12_000,
        laeqHex: "c0373c0185b8421d",
        estHex: "4051b0ff9e91ef79",
        lexHex: "403426acfb205d96",
        doseHex: "3f1b2471c2a93200",
      },
      {
        rate: 88_200,
        frames: 22_050,
        laeqHex: "c03742ddd5b74997",
        estHex: "4051af488a922d9a",
        lexHex: "40341fd0ab21561a",
        doseHex: "3f1af9b306dc62d9",
      },
      {
        rate: 96_000,
        frames: 24_000,
        laeqHex: "c037422372631b60",
        estHex: "4051af7723673928",
        lexHex: "4034208b0e758452",
        doseHex: "3f1afe391ebfe5c8",
      },
      {
        rate: 192_000,
        frames: 48_000,
        laeqHex: "c0373f3a079ed23c",
        estHex: "4051b0317e184b71",
        lexHex: "403423747939cd76",
        doseHex: "3f1b10583e6a9f79",
      },
    ];

    for (const g of goldens) {
      const left = new Float32Array(g.frames);
      const right = new Float32Array(g.frames);
      for (let i = 0; i < g.frames; i += 1) {
        const t = i / g.rate;
        left[i] =
          0.14 * Math.sin(2 * Math.PI * 440 * t) +
          0.06 * Math.sin(2 * Math.PI * 3_700 * t + 0.3);
        right[i] =
          0.11 * Math.sin(2 * Math.PI * 450 * t + 0.7) +
          0.05 * Math.sin(2 * Math.PI * 8_200 * t);
      }

      const single = new AcousticDoseTracker(g.rate, 94).ingestStereo(left, right);
      expect(f64Hex(single.laeq_dbfs)).toBe(g.laeqHex);
      expect(f64Hex(single.estimated_laeq_dba)).toBe(g.estHex);
      expect(f64Hex(single.lex_8h_dba)).toBe(g.lexHex);
      expect(f64Hex(single.dose_percent_80dba_8h)).toBe(g.doseHex);

      // Multi-chunk streaming (including an empty block) must stay 0-ULP identical.
      const chunked = new AcousticDoseTracker(g.rate, 94);
      const c1 = 127;
      const c2 = Math.floor(g.frames / 2);
      chunked.ingestStereo(new Float32Array(0), new Float32Array(0));
      chunked.ingestStereo(left.subarray(0, c1), right.subarray(0, c1));
      chunked.ingestStereo(left.subarray(c1, c2), right.subarray(c1, c2));
      const snapChunked = chunked.ingestStereo(left.subarray(c2), right.subarray(c2));
      expect(Object.is(snapChunked.laeq_dbfs, single.laeq_dbfs)).toBe(true);
      expect(Object.is(snapChunked.dose_percent_80dba_8h, single.dose_percent_80dba_8h)).toBe(
        true,
      );
    }
  });
});
