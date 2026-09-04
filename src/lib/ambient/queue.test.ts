// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Ambient interval ownership tests
// @vitest-environment node
import { expect, it } from "vitest";
import { nativePackets } from "../../../tests/ambient/fixtures";
import { parseAmbientPacket } from "./packet";
import { AmbientQueue } from "./queue";

it("keeps native PCM behind its reservation and drops consumed, stale and duplicate data", async () => {
  const fixture = nativePackets[0];
  const chunk = await parseAmbientPacket(fixture.packet, fixture.request, fixture.source);
  const queue = new AmbientQueue(fixture.request);
  expect(queue.accept(chunk)).toBe(false);
  expect(queue.reserve(fixture.request)).toBe(true);
  expect(queue.chunks()).toEqual([]);
  expect(queue.readyFrames(fixture.request.start_frame)).toBe(0);
  expect(queue.accept({ ...chunk, header: { ...chunk.header, selection_revision: 99 } })).toBe(false);
  expect(queue.accept(chunk)).toBe(true);
  expect(queue.accept(chunk)).toBe(false);
  expect(queue.chunks()).toEqual([chunk]);
  expect(queue.readyFrames(fixture.request.start_frame + 1)).toBe(chunk.pcm.length - 1);
  expect(queue.readyFrames(queue.endFrame)).toBe(0);
  expect(queue.reservedBytes).toBe(chunk.pcm.byteLength);
  queue.consume(-1);
  queue.consume(fixture.request.start_frame - 1);
  expect(queue.size).toBe(1);
  queue.consume(queue.endFrame);
  expect(queue.size).toBe(0);
  expect(queue.reservedBytes).toBe(0);
  expect(queue.accept(chunk)).toBe(false);
});

it("bounds reservations and refuses gaps, overlaps and foreign identities", () => {
  const request = nativePackets[0].request;
  const queue = new AmbientQueue(request);
  for (const patch of [{ start_frame: request.start_frame + 1 }, { source_id: "another" },
    { source_version: "2.0.0" }, { sample_rate_hz: 48000 as const }, { playback_epoch: 3 }, { selection_revision: 9 }]) {
    expect(queue.reserve({ ...request, ...patch })).toBe(false);
  }
  for (let i = 0; i < 4; i++) expect(queue.reserve({ ...request, start_frame: queue.endFrame })).toBe(true);
  expect(queue.reserve({ ...request, start_frame: queue.endFrame })).toBe(false);
  expect(queue.size).toBe(4);
  expect(queue.reservedBytes).toBe(4 * request.frame_count * 4);
});
