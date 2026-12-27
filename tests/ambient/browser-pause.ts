// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Real ambient pause and resume sample continuity
import { AmbientController, type AmbientStatus } from "../../src/lib/ambient/controller";
import type { AmbientSource } from "../../src/lib/ambient/contracts";
import { createAmbientStream } from "../../src/lib/ambient/stream";

/** Suspend the real audio clock three times and compare every resumed sample to native PCM. */
export async function captureAmbientPause() {
  await fetch("/native-reset", { method: "POST" });
  await fetch("/native-release", { method: "POST" });
  const fixtures: { source: AmbientSource }[] = await (await fetch("/fixtures")).json();
  const reference = new Float32Array(await (await fetch("/native-reference")).arrayBuffer());
  const context = new AudioContext({ sampleRate: 44100 });
  const states: (AmbientStatus & { time: number })[] = [];
  const pauses: { frame: number; frozen: boolean }[] = [];
  let controller: AmbientController | undefined;
  let sink: AudioWorkletNode | undefined;
  let node: AudioWorkletNode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waitUntil = async (predicate: () => boolean) => {
    const deadline = performance.now() + 120_000;
    while (!predicate()) {
      if (performance.now() > deadline) throw new Error("Pause acceptance timed out");
      if (states.at(-1)?.state === "error") throw new Error(states.at(-1)?.message);
      await new Promise<void>((resolve) => { timer = setTimeout(resolve, 10); });
    }
  };
  try {
    node = await createAmbientStream(context);
    await context.audioWorklet.addModule("/capture-worklet.js");
    sink = new AudioWorkletNode(context, "ambient-test-capture");
    node.connect(sink);
    sink.connect(context.destination); // Capture sink emits silence to the physical output.
    controller = new AmbientController(context, node, (status) => states.push({ ...status, time: context.currentTime }));
    await context.resume();
    const anchor = Math.ceil(context.currentTime * 44100) + 22050;
    controller.start(fixtures[0].source, 2, 3, { contextFrame: anchor, contentFrame: 0 });
    await waitUntil(() => states.some((state) => state.state === "playing"));
    for (const seconds of [0.4, 0.9, 1.4]) {
      await waitUntil(() => context.currentTime >= anchor / 44100 + seconds);
      await context.suspend();
      const at = context.currentTime;
      await new Promise<void>((resolve) => { timer = setTimeout(resolve, 100); });
      pauses.push({ frame: Math.round(at * 44100), frozen: context.currentTime === at });
      await context.resume();
    }
    await waitUntil(() => context.currentTime >= anchor / 44100 + 2);
    await context.suspend();
    const captured = new Promise<{ start: number; pcm: Float32Array }>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Capture sink did not respond")), 120_000);
      sink!.port.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
    });
    sink.port.postMessage("capture");
    const { start, pcm } = await captured;
    let maxError = 0;
    let mismatches = 0;
    let frames = 0;
    for (let index = 0; index < pcm.length; index++) {
      const content = start + index - anchor;
      if (content < 0.04 * 44100) continue;
      const error = Math.abs(pcm[index] - reference[content]);
      maxError = Math.max(maxError, error);
      if (error > 1e-7) mismatches++;
      frames++;
    }
    const requests: { start: number; count: number; id: string }[] = await (await fetch("/native-status")).json();
    const sequential = requests.every((request, index) => request.start === index * 88200);
    return { anchor, pauses, maxError, mismatches, frames, sequential, states, requests,
      passed: maxError < 1e-7 && frames > 80000 && pauses.every((pause) => pause.frozen) && sequential &&
        pcm.every(Number.isFinite) && states.every((state) => state.pendingRequests <= 2 && state.reservedBytes <= 4 * 88200 * 4) };
  } finally {
    clearTimeout(timer);
    controller?.dispose();
    node?.disconnect();
    sink?.disconnect();
    sink?.port.close();
    await context.close();
  }
}
