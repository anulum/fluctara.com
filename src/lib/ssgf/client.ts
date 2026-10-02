// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated account geometry operations

import { authenticatedJson } from "../api";
import { encodePreferences, initQuery, outerCycles, parseAudio, parseRun, parseState, responseRecord, validatePreferences,
  type AudioMapping, type GeometryRun, type GeometryState, type Preferences } from "./contracts";

function savedControls(value: unknown): Preferences | null {
  const root = responseRecord(value);
  if (root.basis !== "synthetic_geometry_model" || root.implementation !== "compiled-rust" || root.physiological_measurement !== false ||
      root.emitted_audio !== false || root.geometry_persisted !== false) throw new Error("Unsupported SSGF provenance.");
  return root.preferences === null ? null : validatePreferences(root.preferences);
}

/** Real account REST lifecycle and saved controls; the socket has a separate owner. */
export const ssgfApi = {
  /** Explicitly replace the caller's transient geometry using exact admitted controls. */
  async initialise(controls: Preferences, signal: AbortSignal): Promise<void> {
    const reply = responseRecord(await authenticatedJson<unknown>(`/api/v1/ssgf/init?${initQuery(controls)}`, { method: "POST", signal }));
    if (reply.status !== "initialized" || reply.has_rust !== true) throw new Error("SSGF native initialisation was not confirmed.");
  },
  /** Observe the account's native snapshot; the backend lazily initialises if absent. */
  async state(signal: AbortSignal): Promise<GeometryState> {
    return parseState(await authenticatedJson<unknown>("/api/v1/ssgf/state", { signal }));
  },
  /** Advance the account's current geometry and admit only a complete native batch. */
  async step(count: number, signal: AbortSignal): Promise<GeometryRun> {
    const admitted = outerCycles(count);
    return parseRun(await authenticatedJson<unknown>(`/api/v1/ssgf/step?n_outer=${admitted}`, { method: "POST", signal }), admitted);
  },
  /** Observe native audio intent; reading never emits audio. */
  async audio(signal: AbortSignal): Promise<AudioMapping> {
    return parseAudio(await authenticatedJson<unknown>("/api/v1/ssgf/audio", { signal }));
  },
  /** Discard only the account's geometry; the next native read lazily starts defaults. */
  async reset(signal: AbortSignal): Promise<void> {
    const reply = responseRecord(await authenticatedJson<unknown>("/api/v1/ssgf/reset", { method: "POST", signal }));
    if (reply.status !== "reset") throw new Error("SSGF reset was not confirmed.");
  },
  /** Read actual saved controls, preserving a genuine unsaved null. */
  async load(signal: AbortSignal): Promise<Preferences | null> {
    return savedControls(await authenticatedJson<unknown>("/api/v1/ssgf/workspace", { signal }));
  },
  /** Commit complete controls and require the exact admitted echo before success. */
  async save(controls: Preferences, signal: AbortSignal): Promise<Preferences> {
    const body = encodePreferences(controls);
    const saved = savedControls(await authenticatedJson<unknown>("/api/v1/ssgf/workspace", { method: "PUT", body, signal }));
    if (!saved || encodePreferences(saved) !== body) throw new Error("Saved SSGF controls do not match.");
    return saved;
  },
  /** Remove the caller's saved controls without resetting either native transport. */
  async remove(signal: AbortSignal): Promise<boolean> {
    const reply = responseRecord(await authenticatedJson<unknown>("/api/v1/ssgf/workspace", { method: "DELETE", signal }));
    if (typeof reply.deleted !== "boolean") throw new Error("SSGF deletion was not confirmed.");
    return reply.deleted;
  },
};
