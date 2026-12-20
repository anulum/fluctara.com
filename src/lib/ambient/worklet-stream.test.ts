// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Continuous native worklet refill and underrun capture
// @vitest-environment node
import { expect, it } from "vitest";
import { processor } from "../../../tests/ambient/processor";
import { nativeStreamChunks } from "../../../tests/ambient/stream-fixtures";

it("refills native two-second intervals without altering samples at chunk seams", async () => {
  const chunks = await nativeStreamChunks();
  const host = processor(44100);
  host.send({ type: "reset", generation: 1, startFrame: 0, endFrame: 8 * 44100 });
  for (const chunk of chunks.slice(0, 2)) host.send({ type: "chunk", generation: 1, startFrame: chunk.header.start_frame, pcm: chunk.pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 0, contentFrame: 0 });
  const first = host.render(2 * 44100);
  expect(first.some((value) => value !== 0)).toBe(true);
  for (const chunk of chunks.slice(2)) host.send({ type: "chunk", generation: 1, startFrame: chunk.header.start_frame, pcm: chunk.pcm });
  const rest = host.render(6 * 44100);
  for (let block = 1; block < 4; block++) {
    const actual = rest.subarray((block - 1) * 88200, block * 88200);
    const expected = chunks[block].pcm;
    const limit = block === 3 ? expected.length - 882 : expected.length;
    expect(actual.subarray(0, limit)).toEqual(expected.subarray(0, limit));
  }
  expect(host.reports.filter((report) => (report as { underrunFrames?: number }).underrunFrames)).toEqual([]);
});

it("fades on missing native interval and recovers at current content without replay", async () => {
  const chunks = await nativeStreamChunks();
  const host = processor(44100);
  host.send({ type: "reset", generation: 1, startFrame: 0, endFrame: 8 * 44100 });
  for (const chunk of chunks.slice(0, 2)) host.send({ type: "chunk", generation: 1, startFrame: chunk.header.start_frame, pcm: chunk.pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 0, contentFrame: 0 });
  const initial = host.render(4 * 44100);
  const gap = host.render(2 * 44100);
  const last = initial[initial.length - 1];
  for (let frame = 0; frame < 882; frame++) expect(gap[frame]).toBeCloseTo(last * (881 - frame) / 882, 7);
  expect(gap.subarray(882).every((value) => value === 0)).toBe(true);
  const underruns = host.reports.map((report) => (report as { underrunFrames?: number }).underrunFrames ?? 0);
  expect(Math.max(...underruns)).toBeGreaterThan(44100);
  host.send({ type: "reset", generation: 2, startFrame: 6 * 44100, endFrame: 8 * 44100 });
  host.send({ type: "chunk", generation: 1, startFrame: 4 * 44100, pcm: chunks[2].pcm });
  host.send({ type: "chunk", generation: 2, startFrame: 6 * 44100, pcm: chunks[3].pcm });
  host.send({ type: "arm", generation: 2, contextFrame: 6 * 44100, contentFrame: 6 * 44100 });
  const recovered = host.render(2 * 44100);
  expect(recovered.subarray(882, 88200 - 882)).toEqual(chunks[3].pcm.subarray(882, 88200 - 882));
  expect(recovered.some((value) => value !== 0)).toBe(true);
});

it("keeps nonfinite port data out of audio even if a sender bypasses packet validation", async () => {
  const chunks = await nativeStreamChunks();
  const damaged = chunks[0].pcm.slice();
  damaged[1024] = NaN;
  const host = processor(44100);
  host.send({ type: "reset", generation: 1, startFrame: 0, endFrame: 8 * 44100 });
  host.send({ type: "chunk", generation: 1, startFrame: 0, pcm: damaged });
  host.send({ type: "chunk", generation: 1, startFrame: 88200, pcm: chunks[1].pcm });
  host.send({ type: "arm", generation: 1, contextFrame: 0, contentFrame: 0 });
  const output = host.render(8192);
  expect(output.every(Number.isFinite)).toBe(true);
  expect(output.subarray(0, 1024).some((sample) => sample !== 0)).toBe(true);
  expect(output.subarray(1024 + 882).every((sample) => sample === 0)).toBe(true);
  expect(host.reports.some((report) => Number((report as { underrunFrames?: number }).underrunFrames) > 0)).toBe(true);
});

/** Arm a ramp whose sample values identify their original content frame. */
function startRamp(host: ReturnType<typeof processor>, generation: number) {
  const pcm = Float32Array.from({ length: 4096 }, (_, frame) => frame / 4096);
  host.send({ type: "reset", generation, startFrame: 0, endFrame: pcm.length });
  host.send({ type: "chunk", generation, startFrame: 0, pcm });
  host.send({ type: "arm", generation, contextFrame: 0, contentFrame: 0 });
  return pcm;
}

it.each([44100, 48000])("consumes each frame once through repeated, backward and recovered clocks at %i Hz", (rate) => {
  const host = processor(rate);
  const pcm = startRamp(host, 1);
  host.render(1280);
  host.setContextFrame(1152);
  expect(host.render(128)).toEqual(pcm.slice(1280, 1408));
  host.setContextFrame(64);
  expect(host.render(96)).toEqual(pcm.slice(1408, 1504));
  host.setContextFrame(1504);
  expect(host.render(128)).toEqual(pcm.slice(1504, 1632));
  host.setContextFrame(2048);
  expect(host.render(128)).toEqual(pcm.slice(2048, 2176));
});

it.each([44100, 48000])("reports the end despite a stuck clock and starts a fresh generation at %i Hz", (rate) => {
  const host = processor(rate);
  const pcm = startRamp(host, 1);
  for (let i = 0; i < 40; i++) {
    host.setContextFrame(0);
    host.render(128);
  }
  expect(host.reports.at(-1)).toMatchObject({
    type: "progress", generation: 1, contentFrame: 4096, lastConsumedFrame: 4095,
    underrunFrames: 0, ended: true,
  });
  host.setContextFrame(0);
  startRamp(host, 2);
  expect(host.render(1280).slice(1024)).toEqual(pcm.slice(1024, 1280));
  expect(host.reports.at(-1)).toMatchObject({ generation: 2, contentFrame: 128, ended: false });
});

it.each([44100, 48000])("refuses stale rearming but accepts a future anchor for unplayed content at %i Hz", (rate) => {
  const host = processor(rate);
  const pcm = startRamp(host, 1);
  host.render(1280);
  host.setContextFrame(1152);
  const arm = (contextFrame: number, contentFrame: number) =>
    host.send({ type: "arm", generation: 1, contextFrame, contentFrame });
  arm(1152, 1280);
  expect(host.reports.at(-1)).toMatchObject({ type: "late" });
  arm(1408, 0);
  expect(host.reports.at(-1)).toMatchObject({ type: "late" });
  arm(1408, 1536);
  expect(host.reports.at(-1)).toMatchObject({ type: "armed" });
  host.setContextFrame(1408);
  expect(host.render(128)).toEqual(pcm.slice(1536, 1664));
});
