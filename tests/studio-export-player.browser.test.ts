// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual player graph and frozen export waveform parity
import { expect, it } from "vitest";
import { commands, page } from "vitest/browser";
import { createSessionPlayer } from "../src/lib/session-player";
import { compileStudioTimeline, parseStudioTimeline } from "../src/lib/studio-timeline";
import { studioProjects } from "../src/lib/studio-projects";
import { StudioAudioExports } from "../src/lib/studio-export-client";
import type { CrossfadeCurve } from "../src/lib/crossfade";
import { HANGING_STEP_MS } from "../config/test/limits";

/** One actual browser quantum in the context's sample clock. */
interface Quantum { frame: number; left: Float32Array; right: Float32Array }

/** Capture the existing post-route player graph without emitting physical audio. */
async function capture(context: AudioContext) {
  const url = URL.createObjectURL(new Blob([`
    class Capture extends AudioWorkletProcessor {
      expected = 0;
      process(inputs) {
        const channels=inputs[0];
        if(channels && channels[0]) {
          const frame=Math.max(currentFrame,this.expected);
          this.expected=frame+channels[0].length;
          this.port.postMessage({frame,
            left:channels[0].slice(),right:(channels[1]||channels[0]).slice()});
        }
        return true;
      }
    }
    registerProcessor('studio-export-capture',Capture);
  `], { type: "text/javascript" }));
  try { await context.audioWorklet.addModule(url); }
  finally { URL.revokeObjectURL(url); }
  const node = new AudioWorkletNode(context, "studio-export-capture", {
    numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
  });
  const silent = context.createGain(); silent.gain.value = 0;
  node.connect(silent); silent.connect(context.destination);
  const quanta: Quantum[] = [];
  node.port.onmessage = (event: MessageEvent<Quantum>) => { if (quanta.length < 2000) quanta.push(event.data); };
  return { node, quanta, dispose: () => { node.port.onmessage = null; node.disconnect(); silent.disconnect(); } };
}

/** Author every existing body with finite exact frames, shared curve and actual automation. */
function composition(rate: number, curve: CrossfadeCurve, mode: "all" | "mute" | "solo") {
  const bodies = [
    { type: "binaural", carrier_hz: 220, beat_hz: 10, amplitude: 0.25 },
    { type: "noise", color: "pink", amplitude: 0.25 },
    { type: "isochronic", carrier_hz: 220, pulse_hz: 1.6, duty_cycle: 0.5, amplitude: 0.25 },
    { type: "solfeggio", frequency_hz: 528, amplitude: 0.25 },
  ];
  const length = rate / 10;
  return parseStudioTimeline({
    schema_version: "fluctara.studio-project.v2", title: "Actual complete player graph",
    sample_rate_hz: rate, master_volume: 0.8, loop: true, markers: [],
    scenes: bodies.map((body, index) => ({ id: String(index), label: String(index),
      body, duration_frames: length, transition_frames: rate / 50, transition_curve: curve,
      muted: mode === "mute" && index === 0, solo: mode === "solo" && index === 2,
      volume: [{ frame: 0, value: 1, rule: "step" },
        { frame: length / 2, value: 0.25, rule: "linear" },
        { frame: Math.floor(length * 3 / 4), value: 0.5, rule: "step" }],
    })),
  });
}

it.each([
  [44100, "linear", "all"], [48000, "linear", "all"],
  [44100, "raised-cosine", "all"], [48000, "raised-cosine", "all"],
  [44100, "logarithmic", "all"], [48000, "logarithmic", "all"],
  [44100, "hold", "all"], [48000, "hold", "all"],
  [44100, "linear", "mute"], [48000, "linear", "solo"],
] as const)("matches full existing player PCM against frozen two-cycle export at %i Hz/%s/%s", async (rate, curve, mode) => {
  const owner = (await commands.selectCymaticsAccount(1)).id;
  const content = composition(rate, curve, mode), signal = new AbortController().signal;
  const saved = await studioProjects.save(content, crypto.randomUUID(), null, signal);
  const api = new StudioAudioExports(owner);
  let job = await api.submit(saved, { format: "wav", bit_depth: 32, cycles: 2 }, crypto.randomUUID(), signal);
  const deadline = performance.now() + HANGING_STEP_MS;
  while ((job.state === "queued" || job.state === "running") && performance.now() < deadline) {
    await new Promise(resolve => setTimeout(resolve, 50));
    job = await api.read(job.operation_id, signal);
  }
  expect(job.state).toBe("succeeded");
  const bytes = new DataView(await (await api.download(job, signal)).arrayBuffer());
  expect(bytes.getUint16(20, true)).toBe(3); // Actual IEEE float master, not a resampled approximation.
  const compiled = compileStudioTimeline(content), context = new AudioContext({ sampleRate: rate });
  const sink = await capture(context);
  let anchor = -1;
  const player = createSessionPlayer(compiled.plan, { contextFactory: () => context,
    outputNode: sink.node, sceneVolume: compiled.sceneVolume,
    onSceneArmed: scene => { if (anchor < 0 && scene.index === 0) anchor = Math.round(scene.startS * rate); },
  });
  const button = document.createElement("button"); button.textContent = "Start original player graph";
  const started = new Promise<void>((resolve, reject) => {
    button.onclick = () => { void player.start().then(resolve, reject); };
  });
  document.body.append(button);
  try {
    await page.getByRole("button", { name: "Start original player graph", exact: true }).click();
    await started;
    await expect.poll(() => sink.quanta.at(-1)?.frame ?? 0)
      .toBeGreaterThan(anchor + job.manifest.frame_count);
    let compared = 0, maximum = 0, sumSquared = 0, contiguous = true;
    let worst: { frame: number; left: number; right: number; expectedLeft: number; expectedRight: number } | null = null;
    for (const quantum of sink.quanta) for (let index = 0; index < quantum.left.length; index++) {
      const frame = quantum.frame + index - anchor;
      if (frame < 0 || frame >= job.manifest.frame_count) continue;
      if (frame !== compared) contiguous = false;
      const left = Math.abs(quantum.left[index] - bytes.getFloat32(44 + frame * 8, true));
      const right = Math.abs(quantum.right[index] - bytes.getFloat32(48 + frame * 8, true));
      if (Math.max(left, right) > maximum) worst = { frame, left: quantum.left[index], right: quantum.right[index],
        expectedLeft: bytes.getFloat32(44 + frame * 8, true), expectedRight: bytes.getFloat32(48 + frame * 8, true) };
      maximum = Math.max(maximum, left, right); sumSquared += left * left + right * right; compared++;
    }
    expect(contiguous).toBe(true);
    expect(compared).toBe(job.manifest.frame_count);
    console.info(JSON.stringify({ rate, curve, mode, compared, maximum, rms: Math.sqrt(sumSquared / (compared * 2)), worst }));
    expect(maximum).toBeLessThan(0.00001);
  } finally {
    button.remove(); player.stop(); sink.dispose();
    try { if (context.state !== "closed") await context.close(); }
    finally { player.dispose(); }
  }
});
