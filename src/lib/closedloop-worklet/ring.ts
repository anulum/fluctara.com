// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared sensor packet queue and signal slot routing

import type { SignalFrameV1 } from "../sensor-bus";
import type {
  RealtimePacketQuality,
  SensorRingPacketInput,
  SensorRingPushResult,
  SensorSampleRingBuffer,
} from "./contracts";

/** Number of packet slots in the SharedArrayBuffer SPSC sensor ring. */
export const SENSOR_RING_CAPACITY = 64;

/** Maximum f64 samples packed into one SPSC ring slot. */
export const SENSOR_RING_MAX_SLOT_SAMPLES = 64;

/** Stride in f64 elements of each SPSC ring slot (8 header fields + 64 samples). */
export const SENSOR_RING_SLOT_STRIDE = 72;

/** Byte size of the SharedArrayBuffer SPSC sensor ring (32-byte Int32 header + 64 slots). */
export const SENSOR_RING_SAB_BYTES = 32 + SENSOR_RING_CAPACITY * SENSOR_RING_SLOT_STRIDE * 8;

/** Encode packet quality for both shared and port transports. */
export function qualityCode(quality: RealtimePacketQuality | undefined): number {
  if (quality === "warning") return 1;
  if (quality === "invalid") return 2;
  return 0;
}

/**
 * Create a lock-free SPSC `SharedArrayBuffer` sensor sample ring buffer when supported.
 *
 * @param existingBuffer Optional pre-allocated `SharedArrayBuffer` of at least `SENSOR_RING_SAB_BYTES`.
 * @returns Ring buffer handle, or `null` when `SharedArrayBuffer` is unavailable in this browsing context.
 */
export function createSensorSampleRingBuffer(
  existingBuffer?: SharedArrayBuffer,
): SensorSampleRingBuffer | null {
  if (typeof SharedArrayBuffer === "undefined") {
    return null;
  }
  let sab: SharedArrayBuffer;
  try {
    sab = existingBuffer ?? new SharedArrayBuffer(SENSOR_RING_SAB_BYTES);
  } catch {
    return null;
  }
  if (sab.byteLength < SENSOR_RING_SAB_BYTES) {
    throw new RangeError(`SharedArrayBuffer must be at least ${SENSOR_RING_SAB_BYTES} bytes`);
  }
  const header = new Int32Array(sab, 0, 8);
  const slots = new Float64Array(sab, 32, SENSOR_RING_CAPACITY * SENSOR_RING_SLOT_STRIDE);

  return {
    buffer: sab,
    pushSamples(packet: SensorRingPacketInput): SensorRingPushResult {
      const total = packet.samples.length;
      if (total === 0) {
        return { writtenSlots: 0, dropped: false };
      }
      const qCode = qualityCode(packet.quality);
      const uncNs = Math.max(0, packet.clockUncertaintyNs ?? 0);
      const neededSlots = Math.ceil(total / SENSOR_RING_MAX_SLOT_SAMPLES);
      const writeSeq = Atomics.load(header, 0);
      const readSeq = Atomics.load(header, 1);
      const used = (writeSeq - readSeq) | 0;
      if (used + neededSlots > SENSOR_RING_CAPACITY) {
        Atomics.add(header, 2, 1);
        return { writtenSlots: 0, dropped: true };
      }

      let writtenSlots = 0;
      for (let offset = 0; offset < total; offset += SENSOR_RING_MAX_SLOT_SAMPLES) {
        const chunkLen = Math.min(SENSOR_RING_MAX_SLOT_SAMPLES, total - offset);
        const slotIndex = (writeSeq + writtenSlots) & (SENSOR_RING_CAPACITY - 1);
        const base = slotIndex * SENSOR_RING_SLOT_STRIDE;
        slots[base] = packet.slotIdx;
        slots[base + 1] = packet.sampleRateHz;
        slots[base + 2] = chunkLen;
        slots[base + 3] = uncNs;
        slots[base + 4] = qCode;
        slots[base + 5] = packet.enqueueMs;
        slots[base + 6] = 0;
        slots[base + 7] = 0;
        for (let i = 0; i < chunkLen; i += 1) {
          slots[base + 8 + i] = packet.samples[offset + i];
        }
        writtenSlots += 1;
      }
      Atomics.store(header, 0, (writeSeq + writtenSlots) | 0);
      return { writtenSlots, dropped: false };
    },
    signalTrustReset(): void {
      Atomics.add(header, 3, 1);
    },
    droppedCount(): number {
      return Atomics.load(header, 2);
    },
    pendingSlots(): number {
      return (Atomics.load(header, 0) - Atomics.load(header, 1)) | 0;
    },
  };
}

/** Map one canonical SignalFrame channel descriptor onto its real-time worklet slot index (`0..3`), or `null` for a measure no slot carries. */
export function inferWorkletSlotForMeasure(measureId: string, unitUcum: string): number | null {
  const lower = measureId.toLowerCase();
  const unit = unitUcum.toLowerCase();
  if (
    lower.startsWith("motion.") ||
    lower.includes("acc") ||
    lower.includes("gyro") ||
    lower.includes("ecg") ||
    lower.includes("ppg")
  ) {
    return null;
  }
  if ((lower.includes("rr") || lower.includes("ibi") || lower.includes("interbeat")) && (unit === "ms" || unit === "s")) {
    return 2;
  }
  if (lower.includes("resp") || lower.includes("breath")) {
    return 3;
  }
  if (lower.includes("delta") || lower.includes("sws") || lower.includes("slow_wave")) {
    return 0;
  }
  return 1;
}

/**
 * Return the unique real-time worklet slot indices (`0..3`) occupied by `frame`.
 * Motion, ECG and PPG channels feed no slot, so a frame of only those occupies none.
 */
export function inferWorkletSlotsForFrame(frame: SignalFrameV1): number[] {
  if (frame.channels.length === 0 || frame.sample_count <= 0) return [];
  const seen = new Set<number>();
  for (const desc of frame.channels) {
    const slotIdx = inferWorkletSlotForMeasure(desc.measure_id, desc.unit_ucum);
    if (slotIdx !== null) seen.add(slotIdx);
  }
  return [...seen].sort((a, b) => a - b);
}
