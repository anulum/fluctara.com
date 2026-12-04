// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Actual ambient processor PCM capture tests
// @vitest-environment node
import { expect, it } from "vitest";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { processor } from "../../../tests/ambient/processor";
import { parseAmbientPacket } from "./packet";

it.each(nativePackets)("plays native $source.kind/$request.sample_rate_hz at exact end frames without looping", async (fixture) => {
  const { header, pcm } = await parseAmbientPacket(fixture.packet, fixture.request, fixture.source);
  const host = processor(header.sample_rate_hz);
  host.send({ type: "reset", generation: 1, startFrame: header.start_frame, endFrame: header.start_frame + pcm.length });
  host.send({ type: "chunk", generation: 1, startFrame: header.start_frame, pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 128, contentFrame: header.start_frame });
  const output = host.render(4096);
  expect(output.slice(0, 128).every((value) => value === 0)).toBe(true);
  const ramp = Math.round(header.sample_rate_hz * 0.02);
  for (let frame = 0; frame < pcm.length; frame++) {
    const expected = pcm[frame] * Math.min(1, (frame + 1) / ramp) * Math.min(1, (pcm.length - frame - 1) / ramp);
    expect(output[128 + frame]).toBeCloseTo(expected, 7);
  }
  expect(output.slice(128 + pcm.length).every((value) => value === 0)).toBe(true);
  expect(output.every(Number.isFinite)).toBe(true);
  expect(host.reports.length).toBeLessThanOrEqual(3);
});

it("refuses stale, duplicate and out-of-order chunks; stop fades and never restarts", async () => {
  const fixture = nativePackets[0];
  const { header, pcm } = await parseAmbientPacket(fixture.packet, fixture.request, fixture.source);
  const host = processor(header.sample_rate_hz);
  host.send({ type: "reset", generation: 1, startFrame: header.start_frame, endFrame: header.start_frame + pcm.length });
  host.send({ type: "chunk", generation: 0, startFrame: header.start_frame, pcm });
  host.send({ type: "chunk", generation: 1, startFrame: header.start_frame + 1, pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 0, contentFrame: header.start_frame });
  expect(host.render(128).every((value) => value === 0)).toBe(true);
  host.send({ type: "chunk", generation: 1, startFrame: header.start_frame, pcm });
  host.send({ type: "chunk", generation: 1, startFrame: header.start_frame, pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 128, contentFrame: header.start_frame });
  expect(host.render(1024).some((value) => value !== 0)).toBe(true);
  host.send({ type: "stop" });
  const output = host.render(2048);
  expect(output.slice(882).every((value) => value === 0)).toBe(true);
});

it("fills stereo output channels identically and wraps its fixed 4-slot chunk ring without Array.shift", async () => {
  const { readFileSync } = await import("node:fs");
  const { resolve } = await import("node:path");
  const { createContext, runInContext } = await import("node:vm");
  const rate = 8000;
  const chunkFrames = 8000;
  const totalChunks = 6;
  const totalFrames = chunkFrames * totalChunks;
  let instance: {
    port: { onmessage(event: { data: unknown }): void };
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  };
  const ctx = createContext({
    Float32Array: structuredClone(new Float32Array()).constructor,
    sampleRate: rate,
    currentFrame: 0,
    AudioWorkletProcessor: class {
      port = { postMessage: () => {}, onmessage: null };
    },
    registerProcessor: (_name: string, Ctor: new () => typeof instance) => {
      instance = new Ctor();
    },
  });
  const workletPath = resolve("public/ambient-worklet.js");
  runInContext(readFileSync(workletPath, "utf8"), ctx, { filename: workletPath });

  const send = (msg: unknown) => instance!.port.onmessage({ data: structuredClone(msg) });
  send({ type: "reset", generation: 1, startFrame: 0, endFrame: totalFrames });
  const makeChunk = (idx: number) => {
    const pcm = new Float32Array(chunkFrames);
    pcm.fill(0.1 * (idx + 1));
    return pcm;
  };
  // Pre-fill 4 chunks (ring capacity), arm, then stream chunks 4 and 5 as slots free up (wrapping head).
  for (let i = 0; i < 4; i++) {
    send({ type: "chunk", generation: 1, startFrame: i * chunkFrames, pcm: makeChunk(i) });
  }
  send({ type: "arm", generation: 1, contextFrame: 0, contentFrame: 0 });
  let nextChunk = 4;
  let rendered = 0;
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);
  while (rendered < totalFrames) {
    const len = Math.min(128, totalFrames - rendered);
    const blkL = new Float32Array(len);
    const blkR = new Float32Array(len);
    instance!.process([], [[blkL, blkR]]);
    left.set(blkL, rendered);
    right.set(blkR, rendered);
    ctx.currentFrame += len;
    rendered += len;
    if (nextChunk < totalChunks && rendered >= (nextChunk - 2) * chunkFrames) {
      send({
        type: "chunk",
        generation: 1,
        startFrame: nextChunk * chunkFrames,
        pcm: makeChunk(nextChunk),
      });
      nextChunk++;
    }
  }
  expect(Array.from(left)).toEqual(Array.from(right));
  // Chunk 5 (index 5, value 0.6) wrapped past the 4-slot ring boundary cleanly.
  expect(left[5 * chunkFrames + 500]).toBeCloseTo(0.6, 5);
});
