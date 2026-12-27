// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Abortable bounded ambient HTTP delivery

import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import { authenticatedFetch } from "../api";
import { refusalText } from "../failure-text";
import { MAX_PACKET_BYTES, validateAmbientRequest } from "./contracts";
import type { AmbientAnyRequest, AmbientChunk, AmbientSource } from "./contracts";
import { AmbientIntegrityError, parseAmbientPacket } from "./packet";

/** Non-transient HTTP refusal; exposed without server response bodies or credentials. */
export class AmbientHttpError extends Error {
  constructor(public readonly status: number) { super(`The ambient sound is not available. ${refusalText(status)}`); }
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, ms);
    signal.addEventListener("abort", abort, { once: true });
  });
}

async function readPacket(response: Response, signal: AbortSignal): Promise<ArrayBuffer> {
  if (response.headers.get("Content-Type")?.split(";")[0].trim() !== "application/octet-stream" ||
      Number(response.headers.get("Content-Length")) > MAX_PACKET_BYTES || !response.body) {
    await response.body?.cancel().catch(() => undefined);
    throw new AmbientIntegrityError();
  }
  const reader = response.body.getReader();
  const abort = () => { void reader.cancel().catch(() => undefined); };
  signal.addEventListener("abort", abort, { once: true });
  const bytes = new Uint8Array(MAX_PACKET_BYTES);
  let length = 0;
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) return bytes.buffer.slice(0, length);
      if (length + value.byteLength > bytes.length) throw new AmbientIntegrityError();
      bytes.set(value, length);
      length += value.byteLength;
    }
  } finally {
    signal.removeEventListener("abort", abort);
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Header binding two-second ambient chunks to an active owning listening admission. */
export const LISTENING_ADMISSION_HEADER = "X-Fluctara-Listening-Admission";

/** Fetch with existing CSRF/session rotation, bounded reads and three transient retries. */
export async function fetchAmbientChunk(
  request: AmbientAnyRequest, source: AmbientSource, signal: AbortSignal, admissionId?: string,
): Promise<AmbientChunk> {
  validateAmbientRequest(request);
  const headers = admissionId ? { [LISTENING_ADMISSION_HEADER]: admissionId } : undefined;
  const backoff = [500, 1000, 2000];
  for (let attempt = 0; ; attempt++) {
    signal.throwIfAborted();
    const controller = new AbortController();
    const abort = () => controller.abort(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("Ambient request timed out")), API_REQUEST_TIMEOUT_MS);
    let retryMs = backoff[attempt];
    try {
      const response = await authenticatedFetch("/api/v1/audio/ambient/chunks", {
        method: "POST", body: JSON.stringify(request), cache: "no-store", signal: controller.signal,
        ...(headers ? { headers } : {}),
      });
      controller.signal.throwIfAborted();
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined);
        if (response.status !== 503 && response.status !== 429) throw new AmbientHttpError(response.status);
        if (response.status === 429) {
          const value = response.headers.get("Retry-After");
          const seconds = value === null ? NaN : Number(value);
          const duration = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value ?? "") - Date.now();
          if (Number.isFinite(duration)) retryMs = Math.min(30000, Math.max(500, duration));
        }
        if (attempt === backoff.length) throw new AmbientHttpError(response.status);
      } else {
        const packet = await readPacket(response, controller.signal);
        const chunk = await parseAmbientPacket(packet, request, source);
        controller.signal.throwIfAborted();
        return chunk;
      }
    } catch (error) {
      signal.throwIfAborted();
      if (error instanceof AmbientIntegrityError || error instanceof AmbientHttpError || attempt === backoff.length) throw error;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
    }
    await delay(retryMs, signal);
  }
}
