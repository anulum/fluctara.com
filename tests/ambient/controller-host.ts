// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Sample-clock host for the production ambient controller
import type { AmbientStatus } from "../../src/lib/ambient/controller";
import { processor } from "./processor";

/** Keep controller context time and actual processor frames on one test clock. */
export async function controllerHost() {
  const { AmbientController } = await import("../../src/lib/ambient/controller");
  const context = Object.assign(new EventTarget(), { currentTime: 0, sampleRate: 44100, state: "running" });
  const audio = processor(44100);
  const messages: Record<string, unknown>[] = [];
  const states: AmbientStatus[] = [];
  let observed = 0;
  let frame = 0;
  let holdArm = false;
  let heldArm: Record<string, unknown> | undefined;
  const port = {
    onmessage: null as ((event: MessageEvent) => void) | null,
    postMessage(message: Record<string, unknown>, transfer: Transferable[] = []) {
      messages.push(message);
      if (holdArm && message.type === "arm") {
        holdArm = false;
        heldArm = message;
        return;
      }
      audio.send(structuredClone(message, { transfer }));
      drain();
    },
    close() {},
  };
  function drain() {
    while (observed < audio.reports.length) {
      const data = audio.reports[observed++];
      port.onmessage?.(new MessageEvent("message", { data }));
    }
  }
  const node = { port, disconnect() {} };
  const controller = new AmbientController(context as unknown as AudioContext, node as unknown as AudioWorkletNode, (status) => states.push(status));
  return {
    controller, context, states, messages,
    holdNextArm() { holdArm = true; },
    releaseArm() {
      if (!heldArm) throw new Error("No held arm message");
      audio.send(heldArm);
      heldArm = undefined;
      drain();
    },
    render(frames: number) {
      const output = new Float32Array(frames);
      for (let offset = 0; offset < frames; offset += 128) {
        const count = Math.min(128, frames - offset);
        output.set(audio.render(count), offset);
        frame += count;
        context.currentTime = frame / 44100;
        drain();
      }
      return output;
    },
  };
}
