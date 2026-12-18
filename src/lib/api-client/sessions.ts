// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: past entrainment sessions and their recordings

/**
 * Types and client methods for `/api/v1/sessions`: the caller's own past sessions, newest
 * first, each session's recorded telemetry timeline for replay, and deletion. Other accounts'
 * and unattributed sessions never appear.
 *
 * @module
 */
import { request } from "./transport";

/** One past entrainment session as stored in the durable session store. */
export interface SessionSummary {
  /** Session identifier. */
  id: string;
  /** When the session was created, as an ISO 8601 timestamp. */
  created_at: string;
  /** When the session was last updated, as an ISO 8601 timestamp. */
  updated_at: string;
  /** Protocol the session followed, or `null`. */
  protocol_id: string | null;
  /** Session length in seconds. */
  duration_s: number;
  /** A–F EVS verification grade, or `null` when the session was not scored. */
  evs_grade: string | null;
  /** Mean EVS score, 0–100, or `null` when the session was not scored. */
  evs_avg: number | null;
  /** Highest EVS score, 0–100, or `null` when the session was not scored. */
  evs_peak: number | null;
  /** Session state the client saved with the session. */
  state: Record<string, unknown>;
}

/** One telemetry frame from a recorded session (biometrics + entrainment state). */
export interface RecordingSample {
  /** Seconds since the session started. */
  t_s: number;
  /** EVS score at this moment, 0–100, or `null`. */
  evs_score: number | null;
  /** Whether the EVS reading at this moment was verified. */
  evs_verified: boolean;
  /** Name of the protocol phase playing, or `null`. */
  phase_name: string | null;
  /** Entrainment target frequency in hertz, or `null`. */
  target_hz: number | null;
  /** Audio carrier frequency in hertz, or `null`. */
  carrier_hz: number | null;
  /** Stimulus intensity, 0–1, or `null`. */
  intensity: number | null;
  /** RMSSD heart-rate variability in milliseconds, or `null`. */
  hrv_rmssd: number | null;
  /** HRV coherence score, or `null`. */
  hrv_coherence: number | null;
  /** Heart rate in beats per minute, or `null`. */
  heart_rate: number | null;
  /** Delta-band EEG power as recorded, or `null`. */
  eeg_delta: number | null;
  /** Theta-band EEG power as recorded, or `null`. */
  eeg_theta: number | null;
  /** Alpha-band EEG power as recorded, or `null`. */
  eeg_alpha: number | null;
  /** Beta-band EEG power as recorded, or `null`. */
  eeg_beta: number | null;
  /** Gamma-band EEG power as recorded, or `null`. */
  eeg_gamma: number | null;
  /** Further values the recording client attached. */
  extra: Record<string, unknown>;
}

/** A session's full recorded timeline for replay. */
export interface SessionRecording {
  /** The session the recording belongs to. */
  session_id: string;
  /** Number of samples in the recording. */
  sample_count: number;
  /** Time of the last sample in seconds, or 0 without samples. */
  duration_s: number;
  /** The samples in time order. */
  samples: RecordingSample[];
}

/** The outcome of deleting a session. */
export interface SessionDeletion {
  /** `deleted`; an unknown or foreign session answers 404 instead. */
  status: string;
}

/** Client methods for the session routes, merged into the shared `api` object. */
export const sessionsApi = {
  /** The caller's own past sessions, newest first (owner-scoped server-side). */
  listSessions: (limit = 50) =>
    request<SessionSummary[]>(`/api/v1/sessions?limit=${limit}`, {}, true),

  /** The full recorded timeline for one of the caller's sessions, for replay. */
  sessionRecording: (sessionId: string) =>
    request<SessionRecording>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}/recording`,
      {},
      true,
    ),

  /** Permanently delete one of the caller's sessions and its recording. */
  deleteSession: (sessionId: string) =>
    request<SessionDeletion>(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}`,
      { method: "DELETE" },
      true,
    ),
};
