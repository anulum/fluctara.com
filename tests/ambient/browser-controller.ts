// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual browser ambient controller recovery capture
import { AmbientController } from "../../src/lib/ambient/controller";
import type { AmbientStatus } from "../../src/lib/ambient/controller";
import type { AmbientSource } from "../../src/lib/ambient/contracts";
import { createAmbientStream } from "../../src/lib/ambient/stream";

/** Capture startup, real starvation and recovery with no physical audio output. */
export async function captureAmbientController() {
  await fetch("/native-reset", { method: "POST" });
  const fixtures: { source: AmbientSource }[] = await (await fetch("/fixtures")).json();
  const reference = new Float32Array(await (await fetch("/native-reference")).arrayBuffer());
  const context = new AudioContext({ sampleRate: 44100 });
  const states: (AmbientStatus & { time: number })[] = [];
  let controller: AmbientController | undefined;
  let capture: AudioWorkletNode | undefined;
  let node: AudioWorkletNode | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    node = await createAmbientStream(context);
    await context.audioWorklet.addModule("/capture-worklet.js");
    capture = new AudioWorkletNode(context, "ambient-test-capture");
    node.connect(capture);
    capture.connect(context.destination); // The capture sink outputs silence.
    controller = new AmbientController(context, node, (status) => states.push({ ...status, time: context.currentTime }));
    await context.resume();
    const anchor = Math.ceil(context.currentTime * 44100) + 22050;
    controller.start(fixtures[0].source, 2, 3, { contextFrame: anchor, contentFrame: 0 });
    const waitUntil = async (predicate: () => boolean) => {
      const deadline = performance.now() + 120_000;
      while (!predicate()) {
        if (performance.now() >= deadline) throw new Error("Browser controller acceptance timed out");
        if (states.at(-1)?.state === "error") throw new Error(states.at(-1)?.message);
        await new Promise<void>((resolve) => { timer = setTimeout(resolve, 20); });
      }
    };
    await waitUntil(() => states.some((state) => state.state === "playing"));
    await waitUntil(() => states.at(-1)?.state === "buffering");
    const starved = context.currentTime;
    await new Promise<void>((resolve) => { timer = setTimeout(resolve, 150); });
    await fetch("/native-release", { method: "POST" });
    await waitUntil(() => states.at(-1)?.state === "playing");
    const recovered = context.currentTime;
    await waitUntil(() => context.currentTime >= recovered + 0.6);
    await context.suspend();
    const result = new Promise<{ start: number; pcm: Float32Array }>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Capture sink did not respond")), 120_000);
      capture!.port.onmessage = ({ data }) => { clearTimeout(timer); resolve(data); };
    });
    capture.port.postMessage("capture");
    const { start, pcm } = await result;
    const checks = (from: number, until: number, silent: boolean) => {
      let maxError = 0;
      let energy = 0;
      let count = 0;
      for (let index = 0; index < pcm.length; index++) {
        const frame = start + index;
        if (frame < from * 44100 || frame >= until * 44100) continue;
        const expected = silent ? 0 : reference[frame - anchor];
        maxError = Math.max(maxError, Math.abs(pcm[index] - expected));
        energy += pcm[index] ** 2;
        count++;
      }
      return { maxError, energy, count, passed: count > 1000 && maxError < 1e-6 && (silent || energy > 0) };
    };
    const steady = checks(anchor / 44100 + 0.1, anchor / 44100 + 3.5, false);
    const silence = checks(starved + 0.04, starved + 0.13, true);
    const recovery = checks(recovered + 0.1, recovered + 0.5, false);
    const requests: { start: number; count: number; id: string }[] = await (await fetch("/native-status")).json();
    const refilled = requests.some((request) => request.start > 4 * 44100 && request.start % 88200 !== 0);
    return { rate: context.sampleRate, anchor, starved, recovered, steady, silence, recovery,
      finite: pcm.every(Number.isFinite), samples: pcm.length, states, requests, refilled,
      passed: steady.passed && silence.passed && recovery.passed && refilled && pcm.every(Number.isFinite) &&
        states.every((state) => state.pendingRequests <= 2 && state.reservedBytes <= 4 * 88200 * 4) };
  } finally {
    clearTimeout(timer);
    controller?.dispose();
    node?.disconnect();
    capture?.disconnect();
    capture?.port.close();
    await context.close();
  }
}
Object.assign(window, { captureAmbientController });
