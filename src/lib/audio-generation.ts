// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio generation intent lifetime
import type { RenderedAudio } from "./audio-resources";
import { AudioGenerationError, generateAudio, generateQueuedAudio, type AudioRenderProgress } from "./generators";
import { audioIntentEpoch, audioIntentFingerprint, retainAudioIntent, releaseAudioIntent } from "./audio-intents";

interface Attempt {
  intent: string;
  active: AbortController | null;
}

/** Stable JSON transport order, including nested carrier settings. */
function requestJSON(endpoint: string, body: Record<string, unknown>): string {
  return JSON.stringify({ endpoint, body }, (_key, value: unknown) => {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("Audio parameters must be finite.");
    if (value && typeof value === "object" && !Array.isArray(value)) {
      return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)));
    }
    return value;
  });
}

/** Own one mounted account's unresolved requests; cancellation only stops local waiting. */
export class AudioGeneration {
  private readonly attempts = new Map<string, Attempt>();
  private epoch = audioIntentEpoch();

  /** Bind authenticated callers to the account that opened the editor. */
  constructor(private readonly owner?: string) {}

  /** Abort local callers without forgetting identities whose server outcome is unknown. */
  cancel(): void {
    for (const attempt of this.attempts.values()) attempt.active?.abort();
  }

  /**
   * Reuse an unresolved operation, clearing it only after bytes or confirmed release.
   *
   * `onProgress` receives queued and running states of a render the server accepted
   * but has not finished; stopping keeps the identity so a later Generate reconnects.
   *
   * @param endpoint A generator under `/api/v1/audio/` such as `mix`, or the absolute path of
   *   another queued generator such as `/api/v1/protocols/vagus/generate`.
   */
  async generate(
    endpoint: string,
    body: Record<string, unknown>,
    signal?: AbortSignal,
    onProgress?: (progress: AudioRenderProgress) => void,
  ): Promise<RenderedAudio> {
    signal?.throwIfAborted();
    if (this.epoch !== audioIntentEpoch()) {
      this.cancel();
      this.attempts.clear();
      this.epoch = audioIntentEpoch();
    }
    const epoch = this.epoch;
    const key = requestJSON(endpoint, body);
    let attempt = this.attempts.get(key);
    if (attempt?.active && !attempt.active.signal.aborted) throw new Error("This render is already in progress.");
    if (!attempt) {
      if (this.attempts.size >= 32) throw new Error("Resolve pending renders before starting more.");
      attempt = { intent: crypto.randomUUID(), active: null };
      this.attempts.set(key, attempt);
    }
    const controller = new AbortController();
    attempt.active = controller;
    const abort = () => controller.abort();
    signal?.addEventListener("abort", abort, { once: true });
    let fingerprint: string | null = null;
    try {
      if (this.owner && typeof window !== "undefined") {
        fingerprint = await audioIntentFingerprint(this.owner, key);
        controller.signal.throwIfAborted();
        attempt.intent = retainAudioIntent(fingerprint, attempt.intent, epoch);
      }
      // Snapshot exactly what formed the identity, so later editor mutations cannot change it.
      const snapshot: { body: Record<string, unknown> } = JSON.parse(key);
      const blob = endpoint.startsWith("/")
        ? await generateQueuedAudio(endpoint, snapshot.body, controller.signal, attempt.intent, this.owner, onProgress)
        : await generateAudio(endpoint, snapshot.body, controller.signal, attempt.intent, this.owner, onProgress);
      controller.signal.throwIfAborted();
      if (fingerprint) releaseAudioIntent(fingerprint, attempt.intent);
      this.attempts.delete(key);
      return blob;
    } catch (failure) {
      if (failure instanceof AudioGenerationError && failure.released && attempt.active === controller) {
        if (fingerprint) releaseAudioIntent(fingerprint, attempt.intent);
        this.attempts.delete(key);
      }
      throw failure;
    } finally {
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("fluctara-audio-operations-changed", {detail:{owner:this.owner}}));
      signal?.removeEventListener("abort", abort);
      if (attempt.active === controller) attempt.active = null;
    }
  }
}
