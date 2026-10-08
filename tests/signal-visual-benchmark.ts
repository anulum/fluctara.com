// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual native browser observation and rendering workload matrix
import { createStereoSignalObserver, SIGNAL_FFT_SIZES } from "../src/lib/visuals/signal-observer";
import { measureSignal } from "../src/lib/visuals/signal-metrics";
import { drawSignal, type SpectrogramRow } from "../src/lib/visuals/canvas-render";
import { createVisualRuntime, type VisualReceipt } from "../src/lib/visuals/visual-runtime";
import type { VisualQuality, VisualScene } from "../src/lib/visuals/scene-state";

/** One measured pipeline sample, in monotonic milliseconds. */
interface PipelineTime { readMs: number; metricsMs: number; drawMs: number; totalMs: number }
/** One current-source benchmark row, without a hardware latency or isolation claim. */
interface BenchmarkRow {
  sampleRateHz: number; fftSize: number; quality: VisualQuality; source: string; scene: VisualScene;
  warmup: number; samples: PipelineTime[]; observations: VisualReceipt[];
}
/** Private harness result made available only to the owning benchmark driver. */
declare global { interface Window { signalBenchmark: { complete: boolean; error: string | null; rows: BenchmarkRow[] } } }

const scenes: readonly VisualScene[] = ["waveform", "spectrum", "spectrogram", "lissajous", "wave", "field"];
const qualities: readonly VisualQuality[] = ["low", "medium", "high"];
window.signalBenchmark = { complete: false, error: null, rows: [] };

/** Keep this owned workload on native samples and production observer/metrics/drawing code. */
async function benchmark(): Promise<void> {
  const canvas = document.querySelector("canvas");
  if (!canvas) throw new Error("The owned benchmark canvas is absent.");
  const requestedRate = Number(new URL(location.href).searchParams.get("rate"));
  if (requestedRate !== 44100 && requestedRate !== 48000) throw new Error("Choose a qualified native sample rate.");
  for (const rate of [requestedRate]) {
    const context = new AudioContext({ sampleRate: rate });
    try {
      await context.resume();
      if (context.sampleRate !== rate) throw new Error("The benchmark sample rate is unavailable.");
      for (const fftSize of SIGNAL_FFT_SIZES) for (const kind of ["tone", "square", "silence"] as const) {
        const tone = context.createOscillator(), gain = context.createGain(), merger = context.createChannelMerger(2), physical = context.createGain();
        tone.type = kind === "square" ? "square" : "sine"; tone.frequency.value = 32 * rate / fftSize;
        gain.gain.value = kind === "silence" ? 0 : 0.25; physical.gain.value = 0;
        tone.connect(gain); gain.connect(merger, 0, 0); gain.connect(merger, 0, 1); merger.connect(physical); physical.connect(context.destination); tone.start();
        try {
          for (const quality of qualities) {
            let observer = createStereoSignalObserver(merger, fftSize);
            try {
              await new Promise(resolve => setTimeout(resolve, Math.ceil(fftSize / rate * 1000) + 30));
              let proof = measureSignal(observer.read(), "left", 0, rate / 2);
              const settled = () => kind === "silence" ? proof.rms === 0 && proof.peakHz === null : proof.rms > 0.1 && proof.peakHz === tone.frequency.value;
              const sourceDeadline = performance.now() + 500;
              while (!settled() && performance.now() < sourceDeadline) {
                await new Promise(resolve => setTimeout(resolve, 10));
                proof = measureSignal(observer.read(), "left", 0, rate / 2);
              }
              if (!settled()) throw new Error(`Native source acceptance failed: ${JSON.stringify({rate,fftSize,kind,quality,rms:proof.rms,peakHz:proof.peakHz,expectedHz:tone.frequency.value,contextTimeS:context.currentTime})}`);
              const history: SpectrogramRow[] = [];
              const capacity = quality === "low" ? 32 : quality === "medium" ? 64 : 128;
              for (let row = 0; row < capacity; row++) {
                const value = observer.read(); history.push({ contextTimeS: value.contextTimeS, db: value.leftDb });
              }
              for (const scene of scenes) {
                await new Promise(resolve => setTimeout(resolve, Math.ceil(fftSize / rate * 1000) + 30));
                proof = measureSignal(observer.read(), "left", 0, rate / 2);
                const sceneDeadline = performance.now() + 500;
                while (!settled() && performance.now() < sceneDeadline) {
                  await new Promise(resolve => setTimeout(resolve, 10));
                  proof = measureSignal(observer.read(), "left", 0, rate / 2);
                }
                if (!settled()) throw new Error(`Native scene acceptance failed: ${JSON.stringify({rate,fftSize,kind,quality,scene,rms:proof.rms,peakHz:proof.peakHz,expectedHz:tone.frequency.value,contextTimeS:context.currentTime})}`);
                const row: BenchmarkRow = { sampleRateHz: rate, fftSize, quality, source: kind, scene, warmup: 5, samples: [], observations: [] };
                for (let repeat = 0; repeat < 25; repeat++) {
                  const clockBefore = context.currentTime;
                  const deadline = performance.now() + 500;
                  while (context.currentTime <= clockBefore) {
                    await new Promise(resolve => setTimeout(resolve, 4));
                    if (performance.now() >= deadline) throw new Error("The native audio clock did not advance before timing.");
                  }
                  const begin = performance.now(), value = observer.read(), read = performance.now();
                  const metrics = measureSignal(value, "left", 0, rate / 2), measured = performance.now();
                  drawSignal(canvas, value, metrics, { scene, quality, channel: "left", palette: "cyan", binding: "elapsed", seed: 42,
                    frame: Math.round(context.currentTime * rate) }, history);
                  const drawn = performance.now();
                  if (repeat >= row.warmup) row.samples.push({ readMs: read - begin, metricsMs: measured - read, drawMs: drawn - measured, totalMs: drawn - begin });
                }
                observer.dispose();
                const runtime = createVisualRuntime(canvas, () => ({ node: merger, epoch: 1, frame: Math.round(context.currentTime * rate), playing: true }),
                  { scene, quality, channel: "left", palette: "cyan", binding: "elapsed", seed: 42, fftSize, lowerHz: 0, upperHz: rate / 2 },
                  event => { if (event.status === "drawing") row.observations.push(event.receipt);
                    else if (event.status === "failed") throw new Error("Native benchmark renderer failed."); }, false);
                try { await new Promise(resolve => setTimeout(resolve, 350)); }
                finally { runtime.dispose(); }
                if (row.observations.length < 2) throw new Error("The actual animation loop did not produce enough observations.");
                window.signalBenchmark.rows.push(row);
                observer = createStereoSignalObserver(merger, fftSize);
              }
            } finally { observer.dispose(); }
          }
        } finally { tone.stop(); tone.disconnect(); gain.disconnect(); merger.disconnect(); physical.disconnect(); }
      }
    } finally { await context.close(); }
  }
}

const button = document.querySelector("button");
if (!button) throw new Error("The explicit benchmark start button is absent.");
button.addEventListener("click", () => {
  button.disabled = true;
  void benchmark().then(() => { window.signalBenchmark.complete = true; })
    .catch(error => { window.signalBenchmark.error = error instanceof Error ? error.message : "Native benchmark failed."; window.signalBenchmark.complete = true; });
}, { once: true });
