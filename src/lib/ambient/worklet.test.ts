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
