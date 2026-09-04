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
