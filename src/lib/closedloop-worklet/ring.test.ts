// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Closed-loop ring contracts

import { afterEach, expect, it, vi } from "vitest";
import {
  SENSOR_RING_CAPACITY,
  SENSOR_RING_SAB_BYTES,
  createSensorSampleRingBuffer,
} from "../closedloop-worklet-engine";

class SecurityErrorMock extends Error {
  constructor() {
    super("SharedArrayBuffer disabled");
  }
}

afterEach(() => vi.unstubAllGlobals());

it("manages lock-free SPSC SharedArrayBuffer packets, chunking, overflow drops, and missing SAB", () => {
  expect(() => createSensorSampleRingBuffer(new SharedArrayBuffer(16))).toThrow(RangeError);

  const ring = createSensorSampleRingBuffer()!;
  expect(ring).not.toBeNull();
  expect(ring.buffer.byteLength).toBe(SENSOR_RING_SAB_BYTES);
  expect(ring.pushSamples({ slotIdx: 0, samples: [], sampleRateHz: 250, enqueueMs: 0 })).toEqual({
    writtenSlots: 0,
    dropped: false,
  });

  // 130 samples chunks into 3 ring slots (64 + 64 + 2)
  const samples130 = Array.from({ length: 130 }, (_, i) => i * 0.5);
  const res = ring.pushSamples({
    slotIdx: 1,
    samples: samples130,
    sampleRateHz: 250,
    clockUncertaintyNs: 500_000,
    quality: "warning",
    enqueueMs: 12.5,
  });
  expect(res).toEqual({ writtenSlots: 3, dropped: false });
  expect(ring.pendingSlots()).toBe(3);

  // Fill until only 1 slot remains (63/64 used), then push a 2-slot packet (100 samples):
  // must reject atomically with 0 written slots instead of splitting a partial packet into the ring.
  for (let k = 0; k < SENSOR_RING_CAPACITY - 4; k += 1) {
    ring.pushSamples({ slotIdx: 0, samples: [1], sampleRateHz: 250, quality: "invalid", enqueueMs: k });
  }
  expect(ring.pendingSlots()).toBe(SENSOR_RING_CAPACITY - 1);
  const partialSplitAttempt = ring.pushSamples({
    slotIdx: 0,
    samples: Array.from({ length: 100 }, (_, i) => i),
    sampleRateHz: 250,
    enqueueMs: 98,
  });
  expect(partialSplitAttempt).toEqual({ writtenSlots: 0, dropped: true });
  expect(ring.pendingSlots()).toBe(SENSOR_RING_CAPACITY - 1);
  expect(ring.droppedCount()).toBe(1);

  // Fill the final free slot, then confirm a 1-slot overflow also drops cleanly.
  expect(
    ring.pushSamples({ slotIdx: 0, samples: [2], sampleRateHz: 250, quality: "invalid", enqueueMs: 98.5 }),
  ).toEqual({ writtenSlots: 1, dropped: false });
  const overflow = ring.pushSamples({ slotIdx: 0, samples: [99], sampleRateHz: 250, enqueueMs: 99 });
  expect(overflow).toEqual({ writtenSlots: 0, dropped: true });
  expect(ring.droppedCount()).toBe(2);

  ring.signalTrustReset();
  const header = new Int32Array(ring.buffer, 0, 8);
  expect(Atomics.load(header, 3)).toBe(1);

  // Reuse existing valid SharedArrayBuffer
  const preallocRing = createSensorSampleRingBuffer(new SharedArrayBuffer(SENSOR_RING_SAB_BYTES));
  expect(preallocRing).not.toBeNull();

  // Missing SharedArrayBuffer & throwing SharedArrayBuffer constructor
  vi.stubGlobal("SharedArrayBuffer", undefined);
  expect(createSensorSampleRingBuffer()).toBeNull();
  vi.stubGlobal(
    "SharedArrayBuffer",
    function () {
      throw new SecurityErrorMock();
    },
  );
  expect(createSensorSampleRingBuffer()).toBeNull();
});
