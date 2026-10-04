// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real AudioWorklet PCM timeline and seek qualification
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import fixture from "./fixtures/studio-timeline.json";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import { createSessionPlayer, type SessionPlayer } from "../src/lib/session-player";
import { volumeAt } from "../src/lib/studio-automation";

/** One real browser render quantum, anchored in the audio context's sample clock. */
interface PCMQuantum { frame: number; left: Float32Array; right: Float32Array }

/** Capture the actual post-route graph with bounded PCM storage and silent physical output. */
async function capture(context: AudioContext) {
  const url = URL.createObjectURL(new Blob([`
    class Capture extends AudioWorkletProcessor {
      process(inputs) {
        const channels=inputs[0];
        if(channels && channels[0]) this.port.postMessage({frame:currentFrame,left:channels[0].slice(),right:(channels[1]||channels[0]).slice()});
        return true;
      }
    }
    registerProcessor('studio-pcm-capture',Capture);
  `], { type: "text/javascript" }));
  await context.audioWorklet.addModule(url);
  URL.revokeObjectURL(url);
  const node = new AudioWorkletNode(context, "studio-pcm-capture", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2] });
  const silent = context.createGain(); silent.gain.value = 0; node.connect(silent); silent.connect(context.destination);
  const quanta: PCMQuantum[] = [];
  node.port.onmessage = (event: MessageEvent<PCMQuantum>) => { if (quanta.length < 4000) quanta.push(event.data); };
  return { node, quanta, dispose: () => { node.port.onmessage = null; node.disconnect(); silent.disconnect(); } };
}

/** Select actual stereo PCM by context frame, independent of UI or elapsed wall-clock time. */
function frames(quanta: PCMQuantum[], start: number, count: number) {
  const result: { frame: number; left: number; right: number }[] = [];
  for (const quantum of quanta) for (let i = 0; i < quantum.left.length; i++) {
    const frame = quantum.frame + i;
    if (frame >= start && frame < start + count) result.push({ frame, left: quantum.left[i], right: quantum.right[i] });
  }
  return result;
}

/** Start the real player from an actual click, respecting Chromium's autoplay policy. */
async function startWithGesture(player: SessionPlayer): Promise<void> {
  const button = document.createElement("button"); button.textContent = "Start PCM qualification";
  const started = new Promise<void>((resolve, reject) => { button.onclick = () => { void player.start().then(resolve, reject); }; });
  document.body.append(button);
  try { await page.getByRole("button", { name: "Start PCM qualification", exact: true }).click(); await started; }
  finally { button.remove(); }
}

it.each([44100, 48000] as const)("preserves real carrier PCM, ramp gain and phase after pause/seek at %i Hz", async rate => {
  const content = parseStudioTimeline({ ...fixture, sample_rate_hz: rate, master_volume: 1 });
  const compiled = compileStudioTimeline(content), context = new AudioContext({ sampleRate: rate });
  const sink = await capture(context);
  let anchor = 0;
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: sink.node, sceneVolume: compiled.sceneVolume,
    onSceneArmed: scene => { if (scene.index === 0) anchor = Math.round(scene.startS * rate); } });
  try {
    await startWithGesture(player);
    await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(anchor + rate * 0.4);
    const pcm = frames(sink.quanta, anchor + Math.round(rate * 0.2), 1000);
    expect(pcm).toHaveLength(1000);
    let error = 0;
    for (const sample of pcm) {
      const frame = sample.frame - anchor, gain = volumeAt(compiled.sceneVolume[0], frame);
      error = Math.max(error, Math.abs(sample.left - Math.sin(2 * Math.PI * 220 * frame / rate) * 0.25 * gain),
        Math.abs(sample.right - Math.sin(2 * Math.PI * 230 * frame / rate) * 0.25 * gain));
    }
    expect(error).toBeLessThan(0.00001);
    await player.pause(); const pausedAt = context.currentTime;
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(context.currentTime).toBe(pausedAt);
    const target = Math.round(rate * 0.4), receipt = await player.seek(target * 1000 / rate);
    expect(receipt?.planFrame).toBe(target);
    await player.resume();
    const start = receipt!.audioStartFrame + Math.round(rate * 0.05);
    await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(start + 1100);
    const after = frames(sink.quanta, start, 1000); expect(after).toHaveLength(1000);
    error = 0;
    for (const sample of after) {
      const frame = target + sample.frame - receipt!.audioStartFrame, gain = volumeAt(compiled.sceneVolume[0], frame);
      error = Math.max(error, Math.abs(sample.left - Math.sin(2 * Math.PI * 220 * frame / rate) * 0.25 * gain),
        Math.abs(sample.right - Math.sin(2 * Math.PI * 230 * frame / rate) * 0.25 * gain));
    }
    expect(error).toBeLessThan(0.00001);
    // A source boundary seek also carries the incoming oscillator's accumulated phase.
    const boundary = await player.seek(44100 * 1000 / rate);
    expect(boundary?.sceneIndex).toBe(1);
    expect(boundary?.planFrame).toBe(44100);
    player.stop(); expect(player.isPlaying).toBe(false);
  } finally { player.stop(); sink.dispose(); try { if (context.state !== "closed") await context.close(); } finally { player.dispose(); } }
});

it.each([0.1, 1.6, 100])("renders the supported %s Hz isochronic duty in real stereo PCM", async pulse => {
  const rate = 48000, original = parseStudioTimeline(fixture);
  const iso = { ...original.scenes[1], duration_frames: Math.max(original.scenes[1].duration_frames, Math.ceil(rate * 1.5 / pulse)), body: { type: "isochronic" as const, carrier_hz: 220, pulse_hz: pulse, duty_cycle: 0.5, amplitude: 0.25 } };
  const compiled = compileStudioTimeline({ ...original, sample_rate_hz: rate, master_volume: 1, scenes: [iso], markers: [] });
  const context = new AudioContext({ sampleRate: rate }), sink = await capture(context); let anchor = 0;
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: sink.node, sceneVolume: compiled.sceneVolume,
    onSceneArmed: scene => { anchor = Math.round(scene.startS * rate); } });
  try {
    await startWithGesture(player);
    await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(anchor + rate * 0.4);
    const pcm = frames(sink.quanta, anchor + rate * 0.15, rate * 0.2); expect(pcm).toHaveLength(rate * 0.2);
    const peak = Math.max(...pcm.map(sample => Math.abs(sample.left)));
    expect(peak).toBeGreaterThan(0.2); expect(peak).toBeLessThanOrEqual(0.25);
    expect(pcm.every(sample => Number.isFinite(sample.left) && sample.left === sample.right)).toBe(true);
    if (pulse === 100) {
      const off = pcm.filter(sample => (((sample.frame - anchor) * pulse / rate) % 1) > 0.6);
      expect(off.length).toBeGreaterThan(3000); expect(off.every(sample => sample.left === 0)).toBe(true);
    } else {
      // A real seek reaches the silent duty interval even for the ten-second 0.1 Hz cycle.
      const target = Math.round(rate * 0.6 / pulse), receipt = await player.seek(target * 1000 / rate);
      expect(receipt?.planFrame).toBe(target);
      const start = receipt!.audioStartFrame + Math.round(rate * 0.05);
      await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(start + 1100);
      const off = frames(sink.quanta, start, 1000); expect(off).toHaveLength(1000);
      expect(off.every(sample => sample.left === 0 && sample.right === 0)).toBe(true);
    }
  } finally { player.stop(); sink.dispose(); try { if (context.state !== "closed") await context.close(); } finally { player.dispose(); } }
});

it.each(["mute", "solo"])("retains exact silent frame intervals for %s without attaching an ambient node", async mode => {
  const original = parseStudioTimeline(fixture);
  const compiled = compileStudioTimeline({ ...original, master_volume: 1, scenes: original.scenes.map((scene, index) => ({ ...scene, muted: mode === "mute", solo: mode === "solo" && index === 1 })) });
  const context = new AudioContext({ sampleRate: 44100 }), sink = await capture(context); let anchor = 0;
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context, outputNode: sink.node, sceneVolume: compiled.sceneVolume,
    onSceneArmed: scene => { if (!scene.index) anchor = Math.round(scene.startS * 44100); } });
  try {
    await startWithGesture(player);
    await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(anchor + 22050);
    const pcm = frames(sink.quanta, anchor + 10000, 1000);
    expect(pcm).toHaveLength(1000); expect(pcm.every(sample => sample.left === 0 && sample.right === 0)).toBe(true);
    if (mode === "solo") {
      const receipt = await player.seek(48510 * 1000 / 44100);
      expect(receipt?.sceneIndex).toBe(1);
      const start = receipt!.audioStartFrame + 2205;
      await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0).toBeGreaterThan(start + 1100);
      const audible = frames(sink.quanta, start, 1000); expect(audible).toHaveLength(1000);
      expect(audible.some(sample => Math.abs(sample.left) > 0.2)).toBe(true);
    }
    expect(player.ambientConsumption()).toBeNull();
  } finally { player.stop(); sink.dispose(); try { if (context.state !== "closed") await context.close(); } finally { player.dispose(); } }
});
