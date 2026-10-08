// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public session observation coordinates across actual transport operations
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import fixture from "./fixtures/studio-timeline.json";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import { createSessionPlayer, type SessionPlayer } from "../src/lib/session-player";
import { createStereoSignalObserver } from "../src/lib/visuals/signal-observer";
import { measureSignal } from "../src/lib/visuals/signal-metrics";

/** Start the existing public player through an actual explicit browser click. */
async function start(player: SessionPlayer): Promise<void> {
  const button = document.createElement("button"); button.textContent = "Play observed native session";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void player.start().then(resolve, reject); }; });
  document.body.append(button);
  try { await page.getByRole("button", { name: button.textContent, exact: true }).click(); await started; }
  finally { button.remove(); }
}

it.each([44100, 48000])("exposes the actual %i Hz post-route source with seek and pause coordinates", async rate => {
  const context = new AudioContext({ sampleRate: rate }), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const compiled = compileStudioTimeline(parseStudioTimeline({ ...fixture, sample_rate_hz: rate }));
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent, sceneVolume: compiled.sceneVolume });
  expect(player.getObservationSource()).toBeNull();
  try {
    await start(player);
    const first = player.getObservationSource();
    if (!first) throw new Error("Expected the actual post-route observation source");
    expect(first.node.context).toBe(context); expect(first.playing).toBe(true);
    const observer = createStereoSignalObserver(first.node, 4096);
    try {
      await expect.poll(() => measureSignal(observer.read(), "left", 0, rate / 2).rms).toBeGreaterThan(0.01);
      const measured = measureSignal(observer.read(), "left", 0, rate / 2);
      expect(Math.abs(measured.peakHz! - 220)).toBeLessThanOrEqual(rate / 4096 / 2);
      await player.pause();
      const paused = player.getObservationSource();
      expect(paused?.playing).toBe(false); expect(paused?.node).toBe(first.node);
      const target = Math.round(rate * 0.4), receipt = await player.seek(target * 1000 / rate);
      expect(receipt?.planFrame).toBe(target);
      const seeked = player.getObservationSource();
      expect(seeked?.frame).toBe(target); expect(seeked?.playing).toBe(false);
      expect(seeked?.epoch).toBe(receipt?.transportEpoch); expect(seeked?.epoch).not.toBe(first.epoch);
      expect(seeked?.node).not.toBe(first.node);
      observer.dispose();
      await player.resume(); expect(player.getObservationSource()?.playing).toBe(true);
      player.stop(); expect(player.getObservationSource()).toBeNull();
    } finally { observer.dispose(); }
  } finally { player.dispose(); silent.disconnect(); if (context.state !== "closed") await context.close(); }
});

it.each([false, true])("uses the real audio clock beyond the plan boundary with loop=%s before its host callback", async loop => {
  const context = new AudioContext({ sampleRate: 44100 }), silent = context.createGain();
  silent.gain.value = 0; silent.connect(context.destination);
  const compiled = compileStudioTimeline(parseStudioTimeline({ ...fixture, loop, markers: [],
    scenes: [{ ...fixture.scenes[0], duration_frames: 22050, volume: [{ frame: 0, value: 1, rule: "step" }] }] }));
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: silent });
  try {
    await start(player); expect(player.getObservationSource()).not.toBeNull();
    const until = context.currentTime + 0.8, bound = performance.now() + 2000;
    while (context.currentTime < until && performance.now() < bound) { /* Deliberately defer the host timer while native audio advances. */ }
    expect(context.currentTime).toBeGreaterThanOrEqual(until);
    expect(player.isPlaying).toBe(true);
    if (loop) {
      const source = player.getObservationSource();
      expect(source?.playing).toBe(true);
      expect(source?.frame).toBeGreaterThanOrEqual(0);
      expect(source?.frame).toBeLessThan(22050);
    } else expect(player.getObservationSource()).toBeNull();
  } finally { player.dispose(); silent.disconnect(); if (context.state !== "closed") await context.close(); }
});
