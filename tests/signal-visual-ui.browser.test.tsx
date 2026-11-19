// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual optional display controls and native signal UI
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";
import { SignalVisuals } from "../src/components/visuals/SignalVisuals";
import type { AudioObservationSource } from "../src/lib/audio-observation";

afterEach(cleanup);

it("opens without audio and preserves one existing graph across every control and paused snapshot", async () => {
  let source: AudioObservationSource | null = null;
  render(<SignalVisuals source={() => source}/>);
  await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
  await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
  await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
  const context = new AudioContext(), tone = context.createOscillator(), merger = context.createChannelMerger(2), silent = context.createGain();
  tone.frequency.value = 750; tone.connect(merger, 0, 0); tone.connect(merger, 0, 1);
  merger.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  const button = document.createElement("button"); button.textContent = "Start existing UI test audio";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void context.resume().then(resolve, reject); }; });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started;
    button.remove(); source = { node: merger, epoch: 1, frame: 44100, playing: true };
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await expect.element(page.getByLabelText("Left channel RMS", { exact: true })).toHaveTextContent("0.7");
    for (const scene of ["waveform", "spectrum", "spectrogram", "lissajous", "wave", "field"]) {
      await page.getByLabelText("Visual scene", { exact: true }).selectOptions(scene);
      await expect.element(page.getByRole("img", { name: `${scene} of actual left audio`, exact: true })).toBeVisible();
    }
    await page.getByLabelText("Signal channel", { exact: true }).selectOptions("right");
    await expect.element(page.getByLabelText("Right channel RMS", { exact: true })).toHaveTextContent("0.7");
    for (const quality of ["low", "medium", "high"]) await page.getByLabelText("Visual quality", { exact: true }).selectOptions(quality);
    for (const palette of ["cyan", "amber", "violet"]) await page.getByLabelText("Visual palette", { exact: true }).selectOptions(palette);
    for (const binding of ["rms", "band", "phase", "elapsed"]) await page.getByLabelText("Artistic binding", { exact: true }).selectOptions(binding);
    for (const size of ["512", "2048", "4096"]) await page.getByLabelText("FFT window", { exact: true }).selectOptions(size);
    await page.getByLabelText("Artistic seed", { exact: true }).fill("123");
    await page.getByLabelText("Artistic seed", { exact: true }).fill("-1");
    await expect.element(page.getByLabelText("Artistic seed", { exact: true })).toHaveValue(123);
    const sceneControl = document.querySelector<HTMLSelectElement>('select[aria-label="Visual scene"]');
    const fftControl = document.querySelector<HTMLSelectElement>('select[aria-label="FFT window"]');
    if (!sceneControl || !fftControl) throw new Error("Expected actual visual controls");
    // Damage only negative DOM event values; successful choices and audio stay native.
    fireEvent.change(sceneControl, { target: { value: "unavailable-scene" } });
    fireEvent.change(fftControl, { target: { value: "300" } });
    await expect.element(page.getByLabelText("Visual scene", { exact: true })).toHaveValue("field");
    await expect.element(page.getByLabelText("FFT window", { exact: true })).toHaveValue("4096");
    for (const band of ["0:200", "200:2000", "2000:20000"]) await page.getByLabelText("Measured band", { exact: true }).selectOptions(band);
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await page.getByRole("button", { name: "Pause visuals", exact: true }).click();
    await context.suspend(); source = { ...source!, playing: false };
    await page.getByRole("button", { name: "Static snapshot", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Paused audio snapshot");
    await expect.element(page.getByText("Output mapping unavailable", { exact: true })).toBeVisible();
    await context.resume(); source = { ...source!, playing: true };
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await context.close();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Visuals stopped");
    await expect.element(page.getByRole("button", { name: "Static snapshot", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
    source = null;
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
  } finally { button.remove(); cleanup(); if (context.state !== "closed") { tone.stop(); await context.close(); } }
});

it("retains the same native audio across twenty complete visual mount and unmount cycles", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  silent.gain.value = 0; tone.connect(silent); silent.connect(context.destination); tone.start();
  render(<SignalVisuals source={() => ({ node: tone, epoch: 1, frame: 44100, playing: true })}/>);
  const button = document.createElement("button"); button.textContent = "Start twenty-cycle audio";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void context.resume().then(resolve, reject); }; });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; button.remove();
    const before = context.currentTime;
    for (let cycle = 0; cycle < 20; cycle++) {
      await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
      await expect.element(page.getByLabelText("Left channel RMS", { exact: true })).toHaveTextContent("0.7");
      await page.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
      expect(context.state).toBe("running");
      expect(document.querySelector('[aria-label="Signal measurements"]')).toBeNull();
    }
    expect(context.currentTime).toBeGreaterThan(before);
  } finally { button.remove(); cleanup(); tone.stop(); await context.close(); }
});


it("honours actual reduced motion and a native background tab without inventing signal samples", async () => {
  await commands.signalReducedMotion(true);
  render(<SignalVisuals source={() => null}/>);
  try {
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Resume visuals", exact: true })).toBeVisible();
    await commands.signalReducedMotion(false);
    await expect.element(page.getByRole("button", { name: "Resume visuals", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await commands.signalReducedMotion(true);
    await expect.element(page.getByRole("button", { name: "Resume visuals", exact: true })).toBeVisible();
    await commands.signalReducedMotion(false);
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    document.documentElement.dataset.reduceMotion = "true";
    await expect.element(page.getByRole("button", { name: "Resume visuals", exact: true })).toBeVisible();
    delete document.documentElement.dataset.reduceMotion;
    await page.getByRole("button", { name: "Resume visuals", exact: true }).click();
    await commands.signalBackground(true);
    await expect.poll(() => document.visibilityState).toBe("hidden");
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("hidden");
    await commands.signalBackground(false);
    await expect.poll(() => document.visibilityState).toBe("visible");
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Start audio");
  } finally { delete document.documentElement.dataset.reduceMotion; await commands.signalBackground(false); await commands.signalReducedMotion(false); cleanup(); }
});

it("retires actual native canvas context loss while leaving the existing audio running", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  tone.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  render(<SignalVisuals source={() => ({ node: tone, epoch: 1, frame: 44100, playing: true })}/>);
  const button = document.createElement("button"); button.textContent = "Start context-loss test audio";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void context.resume().then(resolve, reject); }; });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; button.remove();
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByLabelText("Left channel RMS", { exact: true })).toHaveTextContent("0.7");
    const canvas = document.querySelector("canvas");
    if (!canvas) throw new Error("Expected the actual signal canvas");
    const losses: boolean[] = [];
    canvas.addEventListener("contextlost", event => losses.push(event.isTrusted), { once: true });
    const beforeLoss = context.currentTime;
    await commands.signalLoseGpu();
    await expect.poll(() => losses).toEqual([true]);
    await expect.element(page.getByRole("status", { name: "Signal visual status" })).toHaveTextContent("Visuals stopped");
    expect(context.state).toBe("running");
    await expect.poll(() => context.currentTime).toBeGreaterThan(beforeLoss + 0.05);
    await expect.element(page.getByRole("button", { name: "Static snapshot", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Hide signal visuals", exact: true }).click();
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByLabelText("Left channel RMS", { exact: true })).toHaveTextContent("0.7");
  } finally { button.remove(); cleanup(); tone.stop(); await context.close(); }
});


it("reports actual audio-clock advancement during deliberately stalled native spectrum readout", async () => {
  const context = new AudioContext(), tone = context.createOscillator(), silent = context.createGain();
  tone.connect(silent); silent.gain.value = 0; silent.connect(context.destination); tone.start();
  const original = AnalyserNode.prototype.getFloatFrequencyData;
  const stall = vi.spyOn(AnalyserNode.prototype, "getFloatFrequencyData").mockImplementation(function (this: AnalyserNode, data) {
    original.call(this, data);
    const deadline = performance.now() + 20;
    while (performance.now() < deadline) { /* Deliberate main-thread load; samples and audio clock stay native. */ }
  });
  render(<SignalVisuals source={() => ({ node: tone, epoch: 1, frame: 44100, playing: context.state === "running" })}/>);
  const button = document.createElement("button"); button.textContent = "Start stalled observation test";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void context.resume().then(resolve, reject); }; });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; button.remove();
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await expect.element(page.getByText("clock advanced during read", { exact: false })).toBeVisible();
    expect(context.state).toBe("running");
  } finally { stall.mockRestore(); button.remove(); cleanup(); tone.stop(); await context.close(); }
});


it("handles native fullscreen buttons, Escape and a refused exit without disrupting observation", async () => {
  render(<SignalVisuals source={() => null}/>);
  try {
    await page.getByRole("button", { name: "Show signal visuals", exact: true }).click();
    await page.getByRole("button", { name: "Visual fullscreen", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Exit visual fullscreen", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Exit visual fullscreen", exact: true }).click();
    await expect.element(page.getByRole("button", { name: "Visual fullscreen", exact: true })).toBeVisible();
    await commands.signalKey("Tab");
    await page.getByRole("button", { name: "Visual fullscreen", exact: true }).click();
    await commands.signalKey("Escape");
    await expect.element(page.getByRole("button", { name: "Visual fullscreen", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Visual fullscreen", exact: true }).click();
    const exitFault = vi.spyOn(document, "exitFullscreen").mockRejectedValueOnce(new DOMException("Owned negative exit fault", "NotAllowedError"));
    try {
      await commands.signalKey("Escape");
      await expect.element(page.getByRole("alert")).toHaveTextContent("Fullscreen is unavailable");
    } finally { exitFault.mockRestore(); if (document.fullscreenElement) await document.exitFullscreen(); }
    await expect.element(page.getByRole("button", { name: "Static snapshot", exact: true })).toBeEnabled();
  } finally { if (document.fullscreenElement) await document.exitFullscreen(); cleanup(); }
});
