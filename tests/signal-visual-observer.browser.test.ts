// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native stereo FFT, silence and observer lifetime acceptance
import { drawSignal } from "../src/lib/visuals/canvas-render";
import { measureSignal } from "../src/lib/visuals/signal-metrics";
import { bindingValue, scenePoints } from "../src/lib/visuals/scene-state";
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { createStereoSignalObserver, SIGNAL_FFT_SIZES, SignalObservationError } from "../src/lib/visuals/signal-observer";

/** Resume the actual audio context through a user gesture. */
async function resume(context: AudioContext): Promise<void> {
  const button = document.createElement("button"); button.textContent = "Observe actual stereo";
  const started = new Promise<void>((resolve, reject) => {
    button.onclick = () => { void context.resume().then(resolve, reject); };
  });
  document.body.append(button);
  try { await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; }
  finally { button.remove(); }
}

/** Measure RMS independently from the observed samples, in digital full-scale units. */
function rms(samples: Float32Array): number {
  return Math.sqrt(samples.reduce((sum, value) => sum + value * value, 0) / samples.length);
}

/** Locate the strongest finite native FFT bin. */
function peak(values: Float32Array): number {
  let index = -1, maximum = -Infinity;
  values.forEach((value, bin) => { if (value > maximum) { index = bin; maximum = value; } });
  return index;
}

for (const rate of [44100, 48000]) for (const size of SIGNAL_FFT_SIZES) {
  it(`observes actual ${rate} Hz stereo at ${size} frames without disconnecting audio`, async () => {
    const context = new AudioContext({ sampleRate: rate });
    const tone = context.createOscillator(), left = context.createGain(), right = context.createGain();
    const merger = context.createChannelMerger(2), output = context.createAnalyser(), silent = context.createGain();
    tone.frequency.value = 32 * rate / size;
    left.gain.value = 0.4; right.gain.value = -0.2;
    tone.connect(left); tone.connect(right); left.connect(merger, 0, 0); right.connect(merger, 0, 1);
    merger.connect(output); output.connect(silent); silent.gain.value = 0; silent.connect(context.destination);
    const observer = createStereoSignalObserver(merger, size);
    tone.start();
    try {
      await resume(context);
      await expect.poll(() => rms(observer.read().left)).toBeCloseTo(0.4 / Math.sqrt(2), 4);
      const snapshot = observer.read();
      expect(snapshot.sampleRateHz).toBe(rate);
      expect(snapshot.fftSize).toBe(size);
      expect(snapshot.leftDb.length).toBe(size / 2);
      expect(peak(snapshot.leftDb)).toBe(32); expect(peak(snapshot.rightDb)).toBe(32);
      expect(rms(snapshot.left)).toBeCloseTo(0.4 / Math.sqrt(2), 4);
      expect(rms(snapshot.right)).toBeCloseTo(0.2 / Math.sqrt(2), 4);
      expect(Math.max(...snapshot.left.map((value, i) => Math.abs(value + 2 * snapshot.right[i])))).toBeLessThan(0.00001);
      const metrics = measureSignal(snapshot, "left", 31.5 * rate / size, 32.5 * rate / size);
      const rightMetrics = measureSignal(snapshot, "right", 31.5 * rate / size, 32.5 * rate / size);
      expect(metrics.rms).toBeCloseTo(0.4 / Math.sqrt(2), 4);
      expect(metrics.peakHz).toBe(tone.frequency.value);
      expect(metrics.correlation).toBeCloseTo(-1, 6);
      expect(Math.abs(metrics.relativePhaseRad!)).toBeCloseTo(Math.PI, 5);
      expect(rightMetrics.bandEnergy / metrics.bandEnergy).toBeCloseTo(0.25, 5);
      expect(metrics.binWidthHz).toBe(rate / size);
      expect(metrics.windowMs).toBe(size / rate * 1000);
      for (const binding of ["rms", "band", "phase", "elapsed"] as const) {
        const value = bindingValue(binding, metrics, rate, rate);
        expect(value).toBeGreaterThanOrEqual(0); expect(value).toBeLessThanOrEqual(1);
        for (const quality of ["low", "medium", "high"] as const) {
          const first = scenePoints(17, rate, rate, quality, value);
          scenePoints(17, rate * 5, rate, quality, value);
          expect(scenePoints(17, rate, rate, quality, value)).toEqual(first);
          expect(scenePoints(18, rate, rate, quality, value)).not.toEqual(first);
        }
      }
      expect(snapshot.leftDb[32] - snapshot.rightDb[32]).toBeCloseTo(20 * Math.log10(2), 3);
      expect(snapshot.readTimeMs).toBeGreaterThan(0);
      expect(snapshot.contextTimeS).toBeGreaterThan(0);
      expect(snapshot.mappedHostTimeMs === null || Number.isFinite(snapshot.mappedHostTimeMs)).toBe(true);
      const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 80;
      for (const scene of ["waveform", "spectrum", "spectrogram", "lissajous", "wave", "field"] as const) {
        for (const quality of ["low", "medium", "high"] as const) {
          for (const palette of ["cyan", "amber", "violet"] as const) {
            const options = { scene, quality, palette, channel: "left" as const, binding: "elapsed" as const, seed: 17, frame: rate };
            drawSignal(canvas, snapshot, metrics, options, [{ contextTimeS: snapshot.contextTimeS, db: snapshot.leftDb }]);
            const image = canvas.getContext("2d")!.getImageData(0, 0, 160, 80).data;
            expect(image.some((value, i) => i % 4 !== 3 && value > 100)).toBe(true);
            drawSignal(canvas, snapshot, metrics, options, [{ contextTimeS: snapshot.contextTimeS, db: snapshot.leftDb }]);
            const repeated = canvas.getContext("2d")!.getImageData(0, 0, 160, 80).data;
            expect(repeated.every((value, i) => value === image[i])).toBe(true);
          }
        }
      }
      observer.dispose(); observer.dispose();
      expect(() => observer.read()).toThrow(SignalObservationError);
      const physical = new Float32Array(output.fftSize);
      await expect.poll(() => { output.getFloatTimeDomainData(physical); return rms(physical); }).toBeGreaterThan(0.05);
      expect(context.state).toBe("running");
    } finally { observer.dispose(); tone.stop(); await context.close(); }
  });
}

it("reports actual silence and retires safely after player graph disposal", async () => {
  const context = new AudioContext(), source = context.createConstantSource(), silent = context.createGain();
  source.offset.value = 0; silent.gain.value = 0;
  source.connect(silent); silent.connect(context.destination);
  const observer = createStereoSignalObserver(source, 512); source.start();
  try {
    await resume(context);
    await expect.poll(() => context.currentTime).toBeGreaterThan(0.04);
    const snapshot = observer.read();
    expect(rms(snapshot.left)).toBe(0); expect(rms(snapshot.right)).toBe(0);
    expect(peak(snapshot.leftDb)).toBe(-1); expect(peak(snapshot.rightDb)).toBe(-1);
    const metrics = measureSignal(snapshot, "left", 0, context.sampleRate / 2);
    expect(metrics.rms).toBe(0); expect(metrics.peak).toBe(0); expect(metrics.peakHz).toBeNull();
    expect(metrics.peakDb).toBe(-Infinity); expect(metrics.bandEnergy).toBe(0);
    expect(metrics.correlation).toBeNull(); expect(metrics.relativePhaseRad).toBeNull();
    expect(bindingValue("phase", metrics, 0, context.sampleRate)).toBe(0);
    // Negative control: corrupt only the measured native spectrum, never a positive audio fixture.
    snapshot.leftDb[1] = 0;
    expect(() => expect(measureSignal(snapshot, "left", 0, context.sampleRate / 2).peakHz).toBeNull()).toThrow();
    snapshot.leftDb[1] = -Infinity;
    expect(measureSignal(snapshot, "left", 0, context.sampleRate / 2).peakHz).toBeNull();
    for (const band of [[-1, 1], [0, 0], [2, 1], [NaN, 1], [0, Infinity], [0, context.sampleRate]]) {
      expect(() => measureSignal(snapshot, "left", band[0], band[1])).toThrow(RangeError);
    }
    for (const coordinates of [[-1, 0, 44100, 0], [0x100000000, 0, 44100, 0], [0.5, 0, 44100, 0],
      [0, -1, 44100, 0], [0, 0.5, 44100, 0], [0, 0, 0, 0], [0, 0, Infinity, 0],
      [0, 0, 44100, -1], [0, 0, 44100, 2], [0, 0, 44100, NaN]]) {
      expect(() => scenePoints(coordinates[0], coordinates[1], coordinates[2], "low", coordinates[3])).toThrow(RangeError);
    }
    source.disconnect(); observer.dispose(); observer.dispose();
    expect(() => observer.read()).toThrow(SignalObservationError);
  } finally { source.stop(); await context.close(); }
  expect(() => createStereoSignalObserver(source, 512)).toThrow(SignalObservationError);
});

it("refuses unsupported public JavaScript windows and reports absent native output mapping", () => {
  const context = new OfflineAudioContext(2, 512, 44100), source = context.createConstantSource();
  source.offset.value = 0;
  expect(() => Reflect.apply(createStereoSignalObserver, null, [source, 128])).toThrow(SignalObservationError);
  const observer = createStereoSignalObserver(source, 512);
  try { expect(observer.read().mappedHostTimeMs).toBeNull(); }
  finally { observer.dispose(); }
});

it("reports a suspended real context's output mapping as unavailable", async () => {
  const context = new AudioContext(), source = context.createConstantSource();
  const observer = createStereoSignalObserver(source, 512);
  try {
    await context.suspend();
    expect(context.state).toBe("suspended");
    expect(observer.read().mappedHostTimeMs).toBeNull();
  }
  finally { observer.dispose(); await context.close(); }
});

it("retires a live native output mapping while suspended and restores it after resume", async () => {
  const context = new AudioContext(), source = context.createConstantSource(), silent = context.createGain();
  source.offset.value = 0; source.connect(silent); silent.connect(context.destination);
  const observer = createStereoSignalObserver(source, 512);
  source.start();
  try {
    await resume(context);
    await expect.poll(() => context.getOutputTimestamp().contextTime).toBeGreaterThan(0);
    await expect.poll(() => observer.read().mappedHostTimeMs).not.toBeNull();
    expect(Number.isFinite(observer.read().mappedHostTimeMs)).toBe(true);
    await context.suspend();
    expect(context.state).toBe("suspended");
    expect(observer.read().mappedHostTimeMs).toBeNull();
    await resume(context);
    await expect.poll(() => observer.read().mappedHostTimeMs).not.toBeNull();
    expect(Number.isFinite(observer.read().mappedHostTimeMs)).toBe(true);
  } finally { observer.dispose(); source.stop(); source.disconnect(); silent.disconnect(); await context.close(); }
});

/** Render identical native stereo PCM through the original output with an optional owned tap. */
async function renderedStereo(rate: number, size: 512 | 2048 | 4096,
  mode: "baseline" | "attached" | "retired" | "swapped" | "disconnected"): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, rate / 4, rate);
  const left = context.createOscillator(), right = context.createOscillator(), merger = context.createChannelMerger(2);
  left.frequency.value = 440; right.frequency.value = 660;
  const leftGain = context.createGain(), rightGain = context.createGain();
  leftGain.gain.value = 0.4; rightGain.gain.value = 0.2;
  left.connect(leftGain); right.connect(rightGain);
  leftGain.connect(merger, 0, mode === "swapped" ? 1 : 0);
  rightGain.connect(merger, 0, mode === "swapped" ? 0 : 1);
  const output = context.createAnalyser(); merger.connect(output); output.connect(context.destination);
  const observer = mode === "baseline" ? null : createStereoSignalObserver(output, size);
  if (mode === "retired") observer!.dispose();
  if (mode === "disconnected") output.disconnect(context.destination);
  left.start(); right.start();
  try { return await context.startRendering(); }
  finally { observer?.dispose(); }
}

/** Compare both complete actual output channels, rejecting any changed sample or channel identity. */
function assertSamePCM(actual: AudioBuffer, reference: AudioBuffer): void {
  expect(actual.sampleRate).toBe(reference.sampleRate); expect(actual.length).toBe(reference.length);
  expect(actual.numberOfChannels).toBe(2);
  for (let channel = 0; channel < 2; channel++) {
    expect(actual.getChannelData(channel)).toEqual(reference.getChannelData(channel));
  }
}

it.each([44100, 48000])("preserves every original %i Hz stereo output sample with attached and retired taps", async rate => {
  const reference = await renderedStereo(rate, 512, "baseline");
  expect(rms(reference.getChannelData(0))).toBeGreaterThan(0.2);
  expect(rms(reference.getChannelData(1))).toBeGreaterThan(0.1);
  for (const size of [512, 2048, 4096] as const) {
    assertSamePCM(await renderedStereo(rate, size, "attached"), reference);
    assertSamePCM(await renderedStereo(rate, size, "retired"), reference);
  }
  const switched = await renderedStereo(rate, 2048, "swapped");
  expect(() => assertSamePCM(switched, reference)).toThrow();
  const disconnected = await renderedStereo(rate, 2048, "disconnected");
  expect(rms(disconnected.getChannelData(0))).toBe(0);
  expect(() => assertSamePCM(disconnected, reference)).toThrow();
});
