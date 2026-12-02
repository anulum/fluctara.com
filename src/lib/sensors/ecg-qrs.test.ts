// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — ECG QRS detection tests (Butterworth sections and online Pan-Tompkins)
import { describe, expect, it } from "vitest";

import { addNoiseAndWander, makeEcgFromBeats, makeSyntheticEcg, type SyntheticBeat } from "./ecg-fixtures";
import {
  BiquadFilterState,
  PanTompkinsDetector,
  QRS_RR_LIMITS_MS,
  butterworthBiquad,
  parabolicPeakOffset,
  type BiquadCoeffs,
} from "./ecg-qrs";

/** Magnitude of a section's frequency response `H(e^{jω})` at `fHz`. */
function gainAt(c: BiquadCoeffs, fHz: number, fsHz: number): number {
  const w = (2 * Math.PI * fHz) / fsHz;
  const numRe = c.b0 + c.b1 * Math.cos(w) + c.b2 * Math.cos(2 * w);
  const numIm = -(c.b1 * Math.sin(w) + c.b2 * Math.sin(2 * w));
  const denRe = 1 + c.a1 * Math.cos(w) + c.a2 * Math.cos(2 * w);
  const denIm = -(c.a1 * Math.sin(w) + c.a2 * Math.sin(2 * w));
  return Math.hypot(numRe, numIm) / Math.hypot(denRe, denIm);
}

/** Feed `samples` through a fresh detector in packets of `packetSize` and collect every R-R interval. */
function detectInPackets(sampleRateHz: number, samples: readonly number[], packetSize: number): number[] {
  const detector = new PanTompkinsDetector(sampleRateHz);
  const intervals: number[] = [];
  for (let start = 0; start < samples.length; start += packetSize) {
    intervals.push(...detector.ingest(samples.slice(start, start + packetSize)));
  }
  return intervals;
}

/** Beats starting at `firstS`, separated by `intervalsS`, with per-beat amplitudes (default 1). */
function beatsFrom(firstS: number, intervalsS: readonly number[], amplitudeOf: (beat: number) => number = () => 1): SyntheticBeat[] {
  const beats: SyntheticBeat[] = [{ timeS: firstS, amplitude: amplitudeOf(0) }];
  for (const [i, intervalS] of intervalsS.entries()) {
    beats.push({ timeS: beats[i].timeS + intervalS, amplitude: amplitudeOf(i + 1) });
  }
  return beats;
}

/** The true intervals of `beats` in milliseconds. */
function trueIntervalsMs(beats: readonly SyntheticBeat[]): number[] {
  return beats.slice(1).map((beat, i) => (beat.timeS - beats[i].timeS) * 1000);
}

/** For each reported interval, its distance to the closest true interval. */
function errorsMs(reported: readonly number[], truth: readonly number[]): number[] {
  return reported.map((rr) => Math.min(...truth.map((tr) => Math.abs(tr - rr))));
}

describe("butterworthBiquad", () => {
  it("designs a low-pass section with unit DC gain, −3 dB at the cut-off and a zero at Nyquist", () => {
    const c = butterworthBiquad("lowpass", 15, 130);
    expect(gainAt(c, 0, 130)).toBeCloseTo(1, 12);
    expect(gainAt(c, 15, 130)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(gainAt(c, 65, 130)).toBeCloseTo(0, 12);
    expect(gainAt(c, 30, 130)).toBeLessThan(gainAt(c, 15, 130));
  });

  it("designs a high-pass section with a zero at DC, −3 dB at the cut-off and unit gain at Nyquist", () => {
    const c = butterworthBiquad("highpass", 5, 130);
    expect(gainAt(c, 0, 130)).toBeCloseTo(0, 12);
    expect(gainAt(c, 5, 130)).toBeCloseTo(Math.SQRT1_2, 12);
    expect(gainAt(c, 65, 130)).toBeCloseTo(1, 12);
    expect(gainAt(c, 1, 130)).toBeLessThan(gainAt(c, 5, 130));
  });
});

describe("BiquadFilterState", () => {
  it("settles a unit step at the low-pass DC gain and returns the high-pass output to zero", () => {
    const lowpass = new BiquadFilterState(butterworthBiquad("lowpass", 15, 130));
    const highpass = new BiquadFilterState(butterworthBiquad("highpass", 5, 130));
    let low = 0;
    let high = 0;
    for (let i = 0; i < 2000; i += 1) {
      low = lowpass.step(1);
      high = highpass.step(1);
    }
    expect(low).toBeCloseTo(1, 9);
    expect(high).toBeCloseTo(0, 9);
  });

  it("scales a steady sinusoid by the section's designed gain", () => {
    const fs = 130;
    const f = 10;
    const coeffs = butterworthBiquad("lowpass", 15, fs);
    const filter = new BiquadFilterState(coeffs);
    let peak = 0;
    for (let i = 0; i < fs * 20; i += 1) {
      const y = filter.step(Math.sin((2 * Math.PI * f * i) / fs));
      if (i >= fs * 10) peak = Math.max(peak, Math.abs(y));
    }
    // 13 samples per period sample the crest closely enough for a 0.5 % bound.
    expect(peak).toBeLessThanOrEqual(gainAt(coeffs, f, fs) + 1e-9);
    expect(peak).toBeGreaterThan(gainAt(coeffs, f, fs) * 0.995);
  });
});

describe("parabolicPeakOffset", () => {
  it("finds the vertex of the parabola through three samples", () => {
    expect(parabolicPeakOffset(1, 2, 1)).toBeCloseTo(0, 12);
    // y = -(x - 0.25)^2 sampled at -1, 0, 1.
    expect(parabolicPeakOffset(-1.5625, -0.0625, -0.5625)).toBeCloseTo(0.25, 12);
    expect(parabolicPeakOffset(-0.5625, -0.0625, -1.5625)).toBeCloseTo(-0.25, 12);
  });

  it("clamps to half a sample and gives zero for a flat top", () => {
    expect(parabolicPeakOffset(1, 0.9, 0)).toBe(-0.5);
    expect(parabolicPeakOffset(0, 0.9, 1)).toBe(0.5);
    expect(parabolicPeakOffset(3, 3, 3)).toBe(0);
  });
});

describe("PanTompkinsDetector", () => {
  it("measures 1000 ms and 800 ms R-R intervals within 1 ms at the Polar H10's 130 Hz", () => {
    const rr60 = new PanTompkinsDetector(130).ingest(makeSyntheticEcg(130, 60, 8));
    expect(rr60.length).toBeGreaterThanOrEqual(5);
    for (const rr of rr60) expect(Math.abs(rr - 1000)).toBeLessThan(1);

    const rr75 = new PanTompkinsDetector(130).ingest(makeSyntheticEcg(130, 75, 8));
    expect(rr75.length).toBeGreaterThanOrEqual(6);
    for (const rr of rr75) expect(Math.abs(rr - 800)).toBeLessThan(1);
  });

  it("returns the same intervals when the ECG arrives in Polar-sized packets", () => {
    const ecg = makeSyntheticEcg(130, 72, 10);
    const whole = new PanTompkinsDetector(130).ingest(ecg);
    expect(whole.length).toBeGreaterThanOrEqual(8);
    expect(detectInPackets(130, ecg, 73)).toEqual(whole);
    expect(detectInPackets(130, ecg, 1)).toEqual(whole);
  });

  it.each([0.5, 0.9, 1.3])("detects beats on a clean baseline when the first R peak comes %f s in, after the warm-up", (firstS) => {
    const beats = beatsFrom(firstS, new Array<number>(12).fill(0.85));
    const intervals = new PanTompkinsDetector(130).ingest(makeEcgFromBeats(130, beats, firstS + 12 * 0.85 + 1));
    expect(intervals.length).toBeGreaterThanOrEqual(11);
    for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(1);
  });

  it.each([250, 500, 1000])("keeps 1 ms accuracy on an irregular rhythm at %i Hz", (fs) => {
    const beats = beatsFrom(0.3, Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? 0.9 : 1.13)));
    const intervals = new PanTompkinsDetector(fs).ingest(makeEcgFromBeats(fs, beats, 14.5));
    expect(intervals.length).toBe(13);
    for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(1);
  });

  it.each([500, 1000])("keeps 2 ms accuracy under 10 µV noise and baseline wander at %i Hz", (fs) => {
    // Identical beats hide a mislocated R peak (the error repeats and cancels in every interval); noise
    // makes a wrong search window pick a different sample on every beat.
    const beats = beatsFrom(0.3, Array.from({ length: 16 }, (_, i) => 0.85 + 0.1 * Math.sin(i * 0.5)));
    const noisy = addNoiseAndWander(makeEcgFromBeats(fs, beats, beats[16].timeS + 1), fs, 10, 150, fs);
    const intervals = new PanTompkinsDetector(fs).ingest(noisy);
    expect(intervals.length).toBeGreaterThanOrEqual(14);
    for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(2);
  });

  it("holds back the merged interval around a missed weak beat instead of reporting it", () => {
    const beats = beatsFrom(
      0.3,
      Array.from({ length: 13 }, (_, i) => (i % 2 === 0 ? 0.9 : 1.13)),
      (beat) => [0.45, 1, 0.7][beat % 3],
    );
    for (const fs of [130, 500]) {
      const intervals = new PanTompkinsDetector(fs).ingest(makeEcgFromBeats(fs, beats, 14.5));
      expect(intervals.length).toBeGreaterThanOrEqual(5);
      for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(1);
    }
  });

  it.each([
    [10, 0.35],
    [10, 1.0],
    [25, 0.1],
    [25, 0.7],
    [25, 1.0],
  ])("reports only true intervals within 2 ms under %i µV noise and baseline wander, first beat at %f s", (noiseUv, firstS) => {
    const beats = beatsFrom(
      firstS,
      Array.from({ length: 24 }, (_, i) => 0.85 + 0.1 * Math.sin(i * 0.5)),
      (beat) => 1 + 0.15 * Math.sin(beat * 0.9),
    );
    const clean = makeEcgFromBeats(130, beats, beats[24].timeS + 1);
    const noisy = addNoiseAndWander(clean, 130, noiseUv, 150, Math.round(firstS * 1000) + noiseUv);
    const intervals = new PanTompkinsDetector(130).ingest(noisy);
    expect(intervals.length).toBeGreaterThanOrEqual(22);
    for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(2);
  });

  it("does not report the interval from a noise detection made before the first real beat", () => {
    // After a warm-up without any beat the threshold sits at the noise floor, so a small bump at 0.5 s
    // is taken for a beat. Its distance to the first real beat (800 ms) lies within 15 % of the true
    // 850 ms rhythm, so only the strength rule keeps it out of the report.
    const beats = beatsFrom(1.3, new Array<number>(10).fill(0.85));
    const ecg = makeEcgFromBeats(130, [{ timeS: 0.5, amplitude: 0.15 }, ...beats], 1.3 + 10 * 0.85 + 1);
    const intervals = new PanTompkinsDetector(130).ingest(ecg);
    expect(intervals.length).toBeGreaterThanOrEqual(9);
    for (const rr of intervals) expect(Math.abs(rr - 850)).toBeLessThan(1);
  });

  it("starts reporting only when two consecutive intervals agree", () => {
    // 600 and 1200 ms disagree, and 1200 and 850 ms differ by more than 15 % of their mean, so the
    // first interval reported is the 850 ms that the next 850 ms confirms.
    const beats = beatsFrom(0.3, [0.6, 1.2, ...new Array<number>(10).fill(0.85)]);
    const intervals = new PanTompkinsDetector(130).ingest(makeEcgFromBeats(130, beats, beats[12].timeS + 1));
    expect(intervals.length).toBe(10);
    for (const rr of intervals) expect(Math.abs(rr - 850)).toBeLessThan(1);
  });

  it("follows a sudden change of rhythm once three consistent intervals confirm it", () => {
    const intervalsS = [...new Array<number>(10).fill(1.0), ...new Array<number>(12).fill(0.55)];
    const beats = beatsFrom(0.3, intervalsS);
    const intervals = new PanTompkinsDetector(130).ingest(makeEcgFromBeats(130, beats, beats[22].timeS + 1));
    for (const error of errorsMs(intervals, trueIntervalsMs(beats))) expect(error).toBeLessThan(1);
    expect(intervals.filter((rr) => Math.abs(rr - 1000) < 1).length).toBeGreaterThanOrEqual(9);
    expect(intervals.filter((rr) => Math.abs(rr - 550) < 1).length).toBeGreaterThanOrEqual(10);
  });

  it("recovers after a large artefact without reporting a wrong interval", () => {
    const beats = beatsFrom(0.3, new Array<number>(20).fill(0.8));
    const artefact: SyntheticBeat = { timeS: 8.7, amplitude: 10 };
    const ecg = makeEcgFromBeats(130, [...beats, artefact], beats[20].timeS + 1);
    const intervals = new PanTompkinsDetector(130).ingest(ecg);
    for (const rr of intervals) expect(Math.abs(rr - 800)).toBeLessThan(1);
    expect(intervals.length).toBeGreaterThanOrEqual(14);
  });

  it("reports no interval for a flat line", () => {
    expect(new PanTompkinsDetector(130).ingest(new Array<number>(130 * 10).fill(0))).toEqual([]);
  });

  it("never reports a beat-to-beat gap outside its limits", () => {
    expect(new PanTompkinsDetector(130).ingest(makeSyntheticEcg(130, 20, 20))).toEqual([]);
    const slow = new PanTompkinsDetector(130).ingest(makeSyntheticEcg(130, 30, 20));
    expect(slow.length).toBeGreaterThanOrEqual(5);
    for (const rr of slow) {
      expect(rr).toBeGreaterThanOrEqual(QRS_RR_LIMITS_MS.min);
      expect(rr).toBeLessThanOrEqual(QRS_RR_LIMITS_MS.max);
    }
  });

  it.each([30, 0, -130, Number.NaN, Number.POSITIVE_INFINITY])("refuses a sample rate of %f Hz", (fs) => {
    expect(() => new PanTompkinsDetector(fs)).toThrow(RangeError);
  });
});
