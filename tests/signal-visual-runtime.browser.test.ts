// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual visual lifecycle, transport generations and bounded history
import { expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { createVisualRuntime, type VisualRuntimeOptions, type VisualRuntimeEvent } from "../src/lib/visuals/visual-runtime";
import type { AudioObservationSource } from "../src/lib/audio-observation";

const options: VisualRuntimeOptions = { scene: "spectrogram", quality: "high", channel: "left", palette: "cyan",
  binding: "elapsed", seed: 17, fftSize: 512, lowerHz: 0, upperHz: 20000 };

/** Start the actual graph through an explicit browser gesture. */
async function resume(context: AudioContext): Promise<void> {
  const button = document.createElement("button"); button.textContent = "Start visual lifecycle test";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void context.resume().then(resolve, reject); }; });
  document.body.append(button);
  try { await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; }
  finally { button.remove(); }
}

it("runs twenty actual mount/dispose cycles without stopping the source, and resets seek history", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), output = context.createAnalyser(), silent = context.createGain();
  tone.frequency.value = 750; tone.connect(output); output.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  let source: AudioObservationSource | null = null;
  const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 80; document.body.append(canvas);
  try {
    await resume(context);
    await expect.poll(() => context.currentTime).toBeGreaterThan(0.04);
    for (let cycle = 0; cycle < 20; cycle++) {
      const events: VisualRuntimeEvent[] = [];
      const runtime = createVisualRuntime(canvas, () => source, options, event => events.push(event), true);
      runtime.snapshot(); expect(events.at(-1)?.status).toBe("waiting");
      source = { node: output, epoch: cycle * 2, frame: 44100, playing: true };
      await expect.poll(() => {
        runtime.snapshot(); const observed = events.at(-1);
        return observed?.status === "drawing" ? observed.receipt.metrics.rms : 0;
      }).toBeGreaterThan(0.6);
      const first = events.at(-1); expect(first?.status).toBe("drawing");
      if (first?.status !== "drawing") throw new Error("Expected measured runtime frame");
      expect(first.receipt.metrics.rms).toBeGreaterThan(0.6);
      expect(first.receipt.epoch).toBe(cycle * 2); expect(first.receipt.frame).toBe(44100);
      expect(first.receipt.historyEndS! - first.receipt.historyStartS!).toBeGreaterThanOrEqual(0);
      source = { ...source, epoch: cycle * 2 + 1, frame: 22050 };
      runtime.snapshot();
      const afterSeek = events.at(-1);
      if (afterSeek?.status !== "drawing") throw new Error("Expected measured seek frame");
      expect(afterSeek.receipt.epoch).toBe(cycle * 2 + 1); expect(afterSeek.receipt.frame).toBe(22050);
      expect(afterSeek.receipt.historyStartS).toBe(afterSeek.receipt.historyEndS);
      runtime.update({ ...options, channel: "right", fftSize: 2048, quality: "low" }); runtime.snapshot();
      const changed = events.at(-1);
      if (changed?.status !== "drawing") throw new Error("Expected changed observation");
      expect(changed.receipt.quality).toBe("low");
      expect(changed.receipt.metrics.windowMs).toBeCloseTo(2048 / context.sampleRate * 1000, 6);
      if (cycle === 0) {
        runtime.pause(false); await context.suspend(); source = { ...source, playing: false };
        await expect.poll(() => events.at(-1)?.status).toBe("waiting");
        runtime.pause(true); runtime.snapshot();
        const pausedSnapshot = events.at(-1);
        if (pausedSnapshot?.status !== "drawing") throw new Error("Expected explicit paused snapshot");
        expect(pausedSnapshot.receipt.transportAdvancing).toBe(false);
        expect(pausedSnapshot.receipt.hostOffsetMs).toBeNull();
        await context.resume(); source = { ...source, playing: true };
      }
      runtime.dispose(); runtime.dispose();
      const count = events.length; runtime.snapshot(); runtime.pause(false); runtime.update(options);
      await new Promise(resolve => setTimeout(resolve, 20)); expect(events.length).toBe(count);
      expect(context.state).toBe("running");
      const samples = new Float32Array(output.fftSize); output.getFloatTimeDomainData(samples);
      expect(Math.max(...samples.map(Math.abs))).toBeGreaterThan(0.9);
      source = null;
    }
    const events: VisualRuntimeEvent[] = [];
    source = { node: output, epoch: 50, frame: 0, playing: true };
    const runtime = createVisualRuntime(canvas, () => source, options, event => events.push(event), false);
    await expect.poll(() => events.at(-1)?.status).toBe("drawing");
    runtime.pause(true); expect(events.at(-1)?.status).toBe("paused");
    const count = events.length; await new Promise(resolve => setTimeout(resolve, 80)); expect(events.length).toBe(count);
    runtime.pause(false); await expect.poll(() => events.at(-1)?.status).toBe("drawing");
    await context.close();
    await expect.poll(() => events.at(-1)?.status).toBe("failed");
    const failed = events.at(-1); if (failed?.status === "failed") expect(failed.message).toContain("Audio controls remain available");
    runtime.dispose();
  } finally { canvas.remove(); if (context.state !== "closed") { tone.stop(); await context.close(); } }
});

it("bounds slow-frame adaptation and refuses a real unavailable canvas while audio continues", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  tone.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  const canvas = document.createElement("canvas"); canvas.width = 160; canvas.height = 80;
  let source: AudioObservationSource | null = { node: tone, epoch: 0, frame: 0, playing: true };
  const events: VisualRuntimeEvent[] = [];
  const runtime = createVisualRuntime(canvas, () => source, options, event => events.push(event), true);
  try {
    await resume(context); runtime.snapshot();
    for (let frame = 0; frame < 7; frame++) {
      await new Promise(resolve => setTimeout(resolve, 220)); runtime.snapshot();
    }
    const event = events.at(-1);
    if (event?.status !== "drawing") throw new Error("Expected actual slow drawing receipt");
    expect(event.receipt.quality).toBe("low"); expect(event.receipt.droppedFrames).toBeGreaterThan(0);
    for (let frame = 0; frame < 150; frame++) runtime.snapshot();
    runtime.pause(false); runtime.pause(true);
    source = null; runtime.snapshot(); expect(events.at(-1)?.status).toBe("waiting");
    runtime.dispose();
    const unavailable = document.createElement("canvas");
    expect(unavailable.getContext("bitmaprenderer")).not.toBeNull();
    const failures: VisualRuntimeEvent[] = [];
    const broken = createVisualRuntime(unavailable, () => ({ node: tone, epoch: 1, frame: 0, playing: true }), options,
      value => failures.push(value), true);
    broken.snapshot(); expect(failures.at(-1)?.status).toBe("failed");
    expect(context.state).toBe("running");
    broken.update(options); broken.pause(false); broken.snapshot(); broken.dispose();
  } finally { runtime.dispose(); tone.stop(); await context.close(); }
});

it("reports unavailable output mapping for a real running offline audio context", async () => {
  const context = new OfflineAudioContext(2, 44100, 44100), source = context.createConstantSource();
  source.offset.value = 0.25; source.connect(context.destination); source.start();
  const canvas = document.createElement("canvas"), events: VisualRuntimeEvent[] = [];
  const rendered = context.startRendering();
  const runtime = createVisualRuntime(canvas, () => ({ node: source, epoch: 1, frame: Math.round(context.currentTime * context.sampleRate),
    playing: context.state === "running" }), options, event => events.push(event), true);
  try {
    expect(context.state).toBe("running"); runtime.snapshot();
    const event = events.at(-1); expect(event?.status).toBe("drawing");
    if (event?.status !== "drawing") throw new Error("Expected actual offline observation");
    expect(event.receipt.mappedHostTimeMs).toBeNull(); expect(event.receipt.hostOffsetMs).toBeNull();
    const buffer = await rendered; expect(buffer.getChannelData(0).every(sample => sample === 0.25)).toBe(true);
  } finally { runtime.dispose(); await rendered; }
});


it("refuses a late replayed native animation callback after disposal without reading audio", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  tone.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const captured: FrameRequestCallback[] = [];
  let reads = 0;
  const capture = vi.spyOn(window, "requestAnimationFrame").mockImplementation(callback => {
    // The constructor registers its first callback synchronously before any browser-driver await.
    if (captured.length === 0) captured.push(callback); return nativeRaf(callback);
  });
  const events: VisualRuntimeEvent[] = [], canvas = document.createElement("canvas");
  const runtime = createVisualRuntime(canvas, () => {
    reads++; return { node: tone, epoch: 1, frame: 0, playing: context.state === "running" };
  }, options, event => events.push(event), false);
  try {
    await resume(context); await expect.poll(() => events.at(-1)?.status).toBe("drawing");
    runtime.dispose(); const count = events.length, readCount = reads;
    const late = captured[0];
    if (!late) throw new Error("Expected the owned scheduled browser callback");
    // Replay only a negative late-delivery event through native RAF; do not fabricate signal data.
    await new Promise<void>(resolve => nativeRaf(now => { late(now); resolve(); }));
    expect(events.length).toBe(count); expect(reads).toBe(readCount); expect(context.state).toBe("running");
  } finally { capture.mockRestore(); runtime.dispose(); tone.stop(); await context.close(); }
});


it("refuses actual transferred-canvas failures during update and native tab hiding, preserving audio", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  tone.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  const canvas = document.createElement("canvas"), offscreen = canvas.transferControlToOffscreen();
  expect(() => canvas.getContext("2d")).toThrow(DOMException);
  const source = () => ({ node: tone, epoch: 1, frame: 0, playing: context.state === "running" });
  const updateEvents: VisualRuntimeEvent[] = [], hiddenEvents: VisualRuntimeEvent[] = [];
  const updated = createVisualRuntime(canvas, source, options, event => updateEvents.push(event), true);
  const hidden = createVisualRuntime(canvas, source, options, event => hiddenEvents.push(event), true);
  try {
    await resume(context); updated.update(options); expect(updateEvents.at(-1)?.status).toBe("failed");
    await commands.signalBackground(true);
    await expect.poll(() => document.visibilityState).toBe("hidden");
    expect(hiddenEvents.at(-1)?.status).toBe("failed");
    expect(context.state).toBe("running");
    updated.dispose(); hidden.dispose();
    expect(offscreen.width).toBe(canvas.width);
  } finally {
    await commands.signalBackground(false); updated.dispose(); hidden.dispose(); tone.stop(); await context.close();
  }
});
