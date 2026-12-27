// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact ambient catalogue revalidation

import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import { authenticatedFetch } from "../api";
import { AmbientHttpError } from "./api";
import type { AmbientSource } from "./contracts";

/**
 * Check current lifecycle and catalogue identity without replacing queued PCM.
 * This is a freshness check, not carrier qualification or a playback permit.
 * The catalogue has no native manifest digest; each PCM packet still verifies it.
 * Callers must bind completion to their selection/epoch and guard resume separately.
 */
export async function revalidateAmbientSource(source: AmbientSource, signal: AbortSignal): Promise<void> {
  const expected = { ...source };
  if (typeof expected.source_id !== "string" || !/^[a-z0-9-]{1,80}$/.test(expected.source_id) ||
      typeof expected.source_version !== "string" ||
      !/^[0-9]+\.[0-9]+\.[0-9]+$/.test(expected.source_version) || expected.source_version.length > 32) {
    throw new Error("Invalid ambient source identity");
  }
  signal.throwIfAborted();
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  signal.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(() => controller.abort(new Error("Ambient catalogue request timed out")), API_REQUEST_TIMEOUT_MS);
  try {
    const response = await authenticatedFetch(
      `/api/v1/audio/soundscape-library/${expected.source_id}/versions/${expected.source_version}`,
      { method: "GET", cache: "no-store", signal: controller.signal },
    );
    controller.signal.throwIfAborted();
    if (!response.ok) {
      await response.body?.cancel();
      throw new AmbientHttpError(response.status);
    }
    if (response.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json" ||
        Number(response.headers.get("Content-Length")) > 65536 || !response.body) {
      await response.body?.cancel();
      throw new Error("Invalid ambient catalogue response");
    }
    const reader = response.body.getReader();
    const cancel = () => { void reader.cancel().catch(() => undefined); };
    controller.signal.addEventListener("abort", cancel, { once: true });
    const bytes = new Uint8Array(65536);
    let length = 0;
    try {
      for (;;) {
        controller.signal.throwIfAborted();
        const { done, value } = await reader.read();
        controller.signal.throwIfAborted();
        if (done) break;
        if (length + value.byteLength > bytes.length) throw new Error("Ambient catalogue response too large");
        bytes.set(value, length);
        length += value.byteLength;
      }
    } finally {
      controller.signal.removeEventListener("abort", cancel);
      await reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
    let record: unknown;
    try { record = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))); }
    catch { throw new Error("Invalid ambient catalogue JSON"); }
    if (typeof record !== "object" || record === null || Array.isArray(record)) {
      throw new Error("Invalid ambient catalogue record");
    }
    const entry = record as Record<string, unknown>;
    if (entry.schema_version !== "fluctara.soundscape-library.v1" || entry.lifecycle !== "active" ||
        entry.source_class !== "procedural_synthetic" || entry.source_id !== expected.source_id ||
        entry.version !== expected.source_version || entry.kind !== expected.kind ||
        !Number.isSafeInteger(entry.seed) || String(entry.seed) !== expected.seed ||
        entry.generator_algorithm !== expected.generator_version ||
        entry.approved_use_window_seconds !== expected.approved_use_window_seconds) {
      throw new Error("Ambient source changed or is no longer active. Select the source again.");
    }
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
