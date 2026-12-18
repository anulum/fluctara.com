// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: biometric replay and the synthetic demonstration lab

/**
 * Types and client methods for `/api/v1/biometrics`: a fixed, non-human EDF replay read
 * through the server's acquisition adapter, and the synthetic demonstration lab, which makes
 * and analyses heart and brain signals in a buffer apart from the account's own and needs no
 * biometric choice.
 *
 * @module
 */
import { parseObservationReplay, type ObservationReplay } from "../inspection/observation";
import { request } from "./transport";

/** Time- and frequency-domain HRV metrics from the buffered R-R intervals. */
export interface HRVMetrics {
  /** Mean accepted RR interval in milliseconds. */
  mean_rr_ms: number;
  /** 60000 / mean RR, in beats per minute; not the mean instantaneous heart rate. */
  mean_hr_bpm: number;
  /** Sample standard deviation of the intervals in milliseconds. */
  sdnn_ms: number;
  /** Root mean square of successive interval differences in milliseconds. */
  rmssd_ms: number;
  /** Percentage, 0–100, of successive differences above 50 ms. */
  pnn50: number;
  /** Low-frequency power, 0.04 to below 0.15 Hz, in ms². */
  lf_power: number;
  /** High-frequency power, 0.15 to 0.40 Hz, in ms². */
  hf_power: number;
  /** LF/HF, or 0 when HF is too small to divide by. */
  lf_hf_ratio: number;
  /** Uncalibrated 0–100 composite: 50 % RMSSD, 30 % heart rate, 20 % LF/HF. */
  stress_index: number;
  /** Uncalibrated 0–100 composite: 60 % RMSSD, 40 % pNN50. */
  recovery_index: number;
  /** 0.7 × recovery + 0.3 × (100 − stress), 0–100; not a cross-signal coherence. */
  coherence_score: number;
  /**
   * Heuristic label from RMSSD, heart rate and LF/HF: `DeepRelaxation`, `Relaxed`, `Balanced`,
   * `MildStress`, `ModerateStress`, `HighStress`, `Recovery` or `Unknown`.
   */
  state: string;
}

/** Generator settings for one step of the synthetic demonstration lab. */
export interface BioDemoSettings {
  /** Demonstration coherence, 0–1. */ coherence: number;
  /** Step number, from 1. */ step: number;
  /** Dominant rhythm of the synthetic EEG, in Hz. */ brain_hz: number;
  /** Empty the demonstration buffer first. */ restart: boolean;
}

/** The server's analysis of one synthetic step; nothing in it was measured. */
export interface BioDemoStep {
  /** Always `synthetic`. */ source: "synthetic";
  /** The interval the server made, in ms. */ rr_ms: number;
  /** Intervals in the demonstration buffer. */ buffer_len: number;
  /** HRV metrics, or `null` while the buffer is too short. */ hrv: HRVMetrics | null;
  /** Band powers of the step's EEG window. */ band_powers: EEGBandPowers;
  /** Dominant frequency of the window, or `null`. */ peak_hz: number | null;
  /** Whether the window was flagged as an artifact. */ has_artifact: boolean;
}

/** Absolute EEG band powers plus the dominant band label. */
export interface EEGBandPowers {
  /** Delta power, 0.5 to below 4 Hz, in the square of the input's units. */
  delta: number;
  /** Theta power, 4 to below 8 Hz. */
  theta: number;
  /** Alpha power, 8 to below 13 Hz. */
  alpha: number;
  /** Beta power, 13 to below 30 Hz. */
  beta: number;
  /** Gamma power, 30 to 100 Hz. */
  gamma: number;
  /** The strongest band: `Delta`, `Theta`, `Alpha`, `Beta` or `Gamma`; ties go to the later band. */
  dominant: string;
}

/** Client methods for the biometrics routes, merged into the shared `api` object. */
export const biometricsApi = {
  /** Read a fixed, non-human EDF replay through the server acquisition adapter. */
  bioObservationReplay: async (): Promise<ObservationReplay> =>
    parseObservationReplay(await request<unknown>("/api/v1/biometrics/observation/replay", {}, true)),

  /**
   * Run one step of the synthetic demonstration lab.
   *
   * Only generator settings are sent; the server makes the R-R interval and the EEG window,
   * analyses them in a demonstration buffer apart from the account's own, and needs no choice.
   */
  bioDemoStep: (settings: BioDemoSettings) =>
    request<BioDemoStep>(
      "/api/v1/biometrics/demo/step",
      { method: "POST", body: JSON.stringify(settings) },
      true,
    ),
};
