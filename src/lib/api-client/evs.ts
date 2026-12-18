// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: Entrainment Verification Score readings and demonstration

/**
 * Types and client methods for `/api/v1/evs`: the caller's latest Entrainment Verification
 * Score snapshot and recent history, and the synthetic demonstration session, which runs on a
 * scorer of its own and leaves the caller's scorer, baseline and history untouched. The score
 * describes spectral agreement with a target; it is not evidence that entrainment occurred.
 *
 * @module
 */
import { request } from "./transport";

/**
 * Power in the five EEG bands. In a snapshot each value is a fraction of the window's
 * five-band total, so the five sum to one and cannot all rise together; in a baseline the
 * values are absolute powers in the square of the input's units.
 */
export interface EVSBandPowers {
  /** Delta, 0.5 to below 4 Hz. */
  delta: number;
  /** Theta, 4 to below 8 Hz. */
  theta: number;
  /** Alpha, 8 to below 13 Hz. */
  alpha: number;
  /** Beta, 13 to below 30 Hz. */
  beta: number;
  /** Gamma, 30 to 100 Hz. */
  gamma: number;
  /** Sensorimotor rhythm, 12 to 15 Hz; it overlaps alpha and beta and is not part of the total. */
  smr?: number;
}

/**
 * One Entrainment Verification Score reading: a composite of target-band power against the
 * baseline, peak alignment, band dominance and score stability. `evs_score` is 0–100 and
 * `is_verified` means a score of at least 50 with confidence of at least 0.6; neither is
 * evidence that the brain tracks the target frequency.
 */
export interface EVSSnapshot {
  /** The frequency the session targets, in hertz, as set by the caller. */
  target_hz: number;
  /** Lower-case name of the band the target falls in. */
  target_band: string;
  /** Absolute power in the target band over this window, in the square of the input's units. */
  target_band_power: number;
  /** Power in the same band during the baseline, or 0 when no baseline was taken. */
  baseline_band_power: number;
  /** (target − baseline) / baseline, floored at 0, and 0 without a baseline. */
  relative_increase: number;
  /** Strongest frequency inside the target band in hertz; the target itself when no peak was found. */
  spectral_peak_hz: number;
  /**
   * 1 minus the peak's distance from the target in band widths, floored at 0. It reads 1 both
   * for a peak on target and for a window without a peak.
   */
  peak_alignment: number;
  /** Target-band power as a fraction of the five-band total; its reachable maximum depends on the band. */
  band_dominance: number;
  /**
   * Stability of the score, not of the signal: 1 minus the standard deviation of recent scores
   * divided by 30, clamped to 0–1, and 0.5 until two scores exist.
   */
  temporal_consistency: number;
  /**
   * Weighted total, 0–100: 40 points of relative increase (saturating at a doubling), 30 of
   * peak alignment, 20 of band dominance and 10 of temporal consistency. The weights are design
   * choices, not fitted coefficients.
   */
  evs_score: number;
  /** How far to trust the score, 0–1: accumulated scores against the minimum, times signal quality. */
  confidence: number;
  /** Whether the score reached 50 and the confidence 0.6; not evidence that entrainment occurred. */
  is_verified: boolean;
  /** Heuristic quality of the window's samples, 0–1; it gates confidence, not the score. */
  signal_quality: number;
  /** The window's band powers as fractions of its five-band total. */
  band_powers_relative: EVSBandPowers;
}

/** The end-of-session EVS roll-up, including the A–F verification grade. */
export interface EVSSessionSummary {
  /** Session length in seconds as the caller reported it; not derived from the snapshots. */
  total_duration_s: number;
  /** Mean score across the snapshots, or 0 without snapshots. */
  avg_evs_score: number;
  /** Highest single-window score; one window is about eight seconds by default. */
  peak_evs_score: number;
  /**
   * Verified snapshots as a percentage of snapshots, not of elapsed time. Artifact-rejected
   * windows produce no snapshot, so read this against `artifact_count` and `total_snapshots`.
   */
  time_verified_pct: number;
  /** Mean confidence across the snapshots. */
  avg_confidence: number;
  /** Number of snapshots produced; artifact-rejected windows are not counted. */
  total_snapshots: number;
  /** Number of snapshots with `is_verified` set. */
  verified_snapshots: number;
  /** Number of windows discarded as artifacts. */
  artifact_count: number;
  /**
   * `A` to `F` from `time_verified_pct` in twenty-point steps; it grades the windows that
   * survived artifact rejection, not the session.
   */
  verification_grade: string;
}

/** A started demonstration session. */
export interface EVSDemoStart {
  /** Always `synthetic`: the demonstration uses generated EEG. */
  source: "synthetic";
  /** The target frequency in hertz. */
  target_hz: number;
  /** Absolute band powers of the synthetic resting baseline, or `null` when it was refused. */
  baseline: EVSBandPowers | null;
  /** `running`. */
  status: string;
}

/** One scored demonstration step. */
export interface EVSDemoStep {
  /** Always `synthetic`. */
  source: "synthetic";
  /** The window's snapshot, or `null` when the second completed no window. */
  snapshot: EVSSnapshot | null;
}

/** The caller's latest snapshot. */
export interface EVSSnapshotReading {
  /** The most recent snapshot, or `null` before any window was scored. */
  snapshot: EVSSnapshot | null;
}

/** The caller's recent snapshots. */
export interface EVSHistory {
  /** Up to the requested number of recent snapshots. */
  history: EVSSnapshot[];
  /** How many snapshots the session has produced in all. */
  count: number;
}

/** The end of a demonstration session. */
export interface EVSDemoSummary {
  /** Always `synthetic`. */
  source: "synthetic";
  /** The demonstration session's roll-up. */
  summary: EVSSessionSummary;
}

/** Client methods for the EVS routes, merged into the shared `api` object. */
export const evsApi = {
  /**
   * Start an EVS demonstration session; the server makes the synthetic resting baseline.
   *
   * The demonstration has a scorer of its own, so the account's scorer and history are untouched.
   */
  evsDemoStart: (target_hz: number) =>
    request<EVSDemoStart>(
      "/api/v1/evs/demo/start",
      { method: "POST", body: JSON.stringify({ target_hz }) },
      true,
    ),

  /** Score one synthetic second at `actual_hz`; step `n` continues the server's waveform. */
  evsDemoStep: (actual_hz: number, step: number) =>
    request<EVSDemoStep>(
      "/api/v1/evs/demo/step",
      { method: "POST", body: JSON.stringify({ actual_hz, step }) },
      true,
    ),

  /** The most recent EVS snapshot (null before enough samples). */
  evsSnapshot: () =>
    request<EVSSnapshotReading>("/api/v1/evs/snapshot", {}, true),

  /** The recent snapshot history for the live trace. */
  evsHistory: (n = 60) =>
    request<EVSHistory>(
      `/api/v1/evs/history?n=${n}`,
      {},
      true,
    ),

  /** Stop the demonstration session and return its graded summary. */
  evsDemoStop: () =>
    request<EVSDemoSummary>(
      "/api/v1/evs/demo/stop",
      { method: "POST" },
      true,
    ),
};
