// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual shared graph observations through browser playback
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { createAudioGraph } from "../audio-graph";
import { cymaticsApi } from "./client";
import { defaultControls, defaultStudy } from "./contracts";
import { followedControls, playingFrame } from "./playback";
import { commands } from "vitest/browser";
import { localTone } from "../../../tests/cymatics-browser";

it("refuses a different actual Web Audio node at the observed-frame boundary", async () => {
  const context = new AudioContext();
  try {
    const wrongNode = context.createGain();
    expect(() => playingFrame(wrongNode as unknown as AnalyserNode)).toThrow("Unsupported audio analyser frame size");
  } finally { await context.close(); }
});

it("reads the actual shared media graph and carries its PCM and sample clock through real spectrum and image APIs", async () => {
  await commands.selectCymaticsAccount(0);
  const audio = document.createElement("audio");
  const start = document.createElement("button");
  start.textContent = "Start declared playback";
  const url = URL.createObjectURL(localTone(440));
  audio.src = url;
  document.body.append(audio, start);
  const graph = createAudioGraph(audio)!;
  start.onclick = async () => { await graph.resume(); await audio.play(); };
  try {
    await page.getByRole("button", { name: "Start declared playback" }).click();
    await expect.poll(() => audio.currentTime).toBeGreaterThan(0);
    await expect.poll(() => playingFrame(graph.analyser).signal?.some((value) => value !== 0)).toBe(true);
    const frame = playingFrame(graph.analyser);
    expect(frame.signal).toHaveLength(graph.analyser.fftSize);
    expect(frame.sample_rate).toBe(graph.analyser.context.sampleRate);
    const signal = new AbortController().signal;
    const peak = await cymaticsApi.peak(frame, signal);
    expect(Math.abs(peak! - 440)).toBeLessThanOrEqual(frame.sample_rate / frame.signal!.length);
    for (const kind of ["spectrum", "chladni", "faraday"] as const) {
      const next = followedControls({ ...defaultControls(), width: 32, height: 16, study: defaultStudy(kind) }, frame, peak)!;
      const rendered = await cymaticsApi.render(next, signal);
      expect(rendered.controls).toEqual(next);
      if (kind === "spectrum") expect(rendered.controls.study).toEqual(frame);
      else expect(rendered.controls.study).toMatchObject({ frequency: peak });
    }
    const observations: { frame: number; spectrum: number; image: number; total: number }[] = [];
    const implementations = new Set<string>();
    for (let i = 0; i < 10; i++) {
      const started = performance.now();
      const pcm = playingFrame(graph.analyser);
      const sampled = performance.now();
      const detected = await cymaticsApi.peak(pcm, signal);
      const analysed = performance.now();
      const next = followedControls({ ...defaultControls(), study: defaultStudy("spectrum") }, pcm, detected)!;
      const output = await cymaticsApi.render(next, signal);
      const finished = performance.now();
      expect(output.controls.study).toEqual(pcm);
      implementations.add(output.implementation);
      observations.push({ frame: sampled - started, spectrum: analysed - sampled, image: finished - analysed, total: finished - started });
    }
    await commands.recordCymaticsTimings({
      basis: "non-isolated loopback browser and actual backend", unit: "ms", iterations: observations.length,
      browser: navigator.userAgent, sample_rate: graph.analyser.context.sampleRate, frame_size: graph.analyser.fftSize,
      dimensions: [defaultControls().width, defaultControls().height], implementations: [...implementations], observations,
    });
  } finally {
    audio.pause(); graph.dispose(); audio.remove(); start.remove(); URL.revokeObjectURL(url);
  }
});
