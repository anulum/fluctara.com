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
});
