// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bounded contiguous ambient interval custody

import { isFrame, REQUEST_ONLY_FIELDS, validateAmbientRequest } from "./contracts";
import type { AmbientAnyRequest, AmbientChunk } from "./contracts";

/** Four interval slots include pending, decoded and transferred worklet ownership. */
export class AmbientQueue {
  private readonly slots = new Map<number, { request: AmbientAnyRequest; chunk?: AmbientChunk }>();
  private consumed: number;
  constructor(private readonly identity: AmbientAnyRequest) {
    validateAmbientRequest(identity);
    this.identity = { ...identity };
    this.consumed = identity.start_frame;
  }

  /** Reserve only the next contiguous interval, before issuing a fetch. */
  reserve(request: AmbientAnyRequest): boolean {
    validateAmbientRequest(request);
    if (this.slots.size === 4 || request.start_frame !== this.endFrame ||
        request.source_id !== this.identity.source_id || request.source_version !== this.identity.source_version ||
        request.sample_rate_hz !== this.identity.sample_rate_hz ||
        request.playback_epoch !== this.identity.playback_epoch ||
        request.selection_revision !== this.identity.selection_revision) return false;
    this.slots.set(request.start_frame, { request: { ...request } });
    return true;
  }

  /** Admit exactly one response for a reserved interval; stale/duplicate data is discarded. */
  accept(chunk: AmbientChunk): boolean {
    const slot = this.slots.get(chunk.header.start_frame);
    if (!slot || slot.chunk || chunk.header.start_frame < this.consumed ||
        Object.entries(slot.request).some(([key, value]) => !REQUEST_ONLY_FIELDS.includes(key) &&
          chunk.header[key as keyof typeof chunk.header] !== value)) return false;
    slot.chunk = chunk;
    return true;
  }

  /** Contiguous validated data from a requested frame; pending gaps never count. */
  readyFrames(from: number): number {
    let end = from;
    for (const { request, chunk } of this.slots.values()) {
      if (request.start_frame + request.frame_count <= from) continue;
      if (!chunk || request.start_frame > end) break;
      end = request.start_frame + request.frame_count;
    }
    return end - from;
  }

  /** Transferable contiguous chunks; callers transfer each buffer once. */
  chunks(): AmbientChunk[] {
    const result: AmbientChunk[] = [];
    for (const slot of this.slots.values()) {
      if (!slot.chunk) break;
      result.push(slot.chunk);
    }
    return result;
  }

  /** Drop consumed intervals only on monotonic worklet observations. */
  consume(frame: number): void {
    if (!isFrame(frame) || frame < this.consumed) return;
    this.consumed = frame;
    for (const [start, slot] of this.slots) {
      if (start + slot.request.frame_count <= frame) this.slots.delete(start);
    }
  }

  /** Content frame custody began at. */
  get startFrame(): number { return this.identity.start_frame; }
  /**
   * Latest content frame the worklet reported reaching.
   *
   * Advanced only by {@link consume}, which the controller drives from worklet
   * progress, so this is where playback got to — not how far fetching ran ahead.
   */
  get consumedFrame(): number { return this.consumed; }
  /** Frame immediately after all reserved content. */
  get endFrame(): number {
    let end = this.consumed;
    for (const { request } of this.slots.values()) end = request.start_frame + request.frame_count;
    return end;
  }
  /** Includes in-flight reservations and transferred buffers, not merely heap references. */
  get reservedBytes(): number {
    let bytes = 0;
    for (const { request } of this.slots.values()) bytes += request.frame_count * 4;
    return bytes;
  }
  /** Number of occupied interval slots. */
  get size(): number { return this.slots.size; }
}
