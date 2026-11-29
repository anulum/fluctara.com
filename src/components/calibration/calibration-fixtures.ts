// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Test fixtures for the calibration passport workflow
import { vi, type Mock } from "vitest";
import type { ToneProbe } from "@/lib/calibration-audio";

const AT = "2026-11-19T08:00:00Z";

/** A complete, valid server passport with every component present. */
export function fullPassport(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: "fluctara.calibration-passport.v1",
    revision: 3,
    passport_sha256: "a".repeat(64),
    recorded_at: AT,
    calibrated_anchors: true,
    components: {
      iaf: { iaf_hz: 10.2, confidence: null, provenance: "measured_eeg", measured_at: AT, source_record_id: `eeg.sha256:${"b".repeat(64)}` },
      breath_resonance: { frequency_hz: 0.1, provenance: "measured_hrv_sweep", measured_at: AT, source_record_id: "breath.resonance-test:abcd1234" },
      hearing: {
        output_device_label: "studio headphones",
        thresholds: [
          { ear: "left", frequency_hz: 1000, threshold_dbfs: -62.5 },
          { ear: "right", frequency_hz: 1000, threshold_dbfs: -60 },
        ],
        provenance: "behavioral_psychophysics",
        measured_at: AT,
        source_record_id: null,
      },
      headphones: {
        left_channel_heard: true, right_channel_heard: true, phase_check_passed: true, mono_downmix_detected: false,
        provenance: "behavioral_check", measured_at: AT, source_record_id: null,
      },
      tinnitus: { matched_frequency_hz: 6000, loudness_dbfs: -50, provenance: "behavioral_match", measured_at: AT, source_record_id: null },
      display: { visual_calibration_profile_id: "visual.profile.display-1", provenance: "instrument_measured", measured_at: AT, source_record_id: null },
    },
    ...overrides,
  };
}

/** A recording probe and the spies behind it. */
export interface FakeProbe {
  /** Probe handed to the component under test. */ probe: ToneProbe;
  /** Records every tone the probe plays. */ play: Mock;
  /** Records the release of the audio context. */ dispose: Mock;
}

/** A probe that records every tone and finishes immediately. */
export function fakeProbe(): FakeProbe {
  const play = vi.fn().mockResolvedValue(undefined);
  const dispose = vi.fn().mockResolvedValue(undefined);
  return { probe: { play, dispose } as unknown as ToneProbe, play, dispose };
}

/** One server display profile as the visual calibration list returns it (only the fields the link reads vary). */
export function displayProfileJson(overrides: Record<string, unknown> = {}, input: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: "fluctara.visual-calibration-profile.v1",
    revision: 1,
    profile_sha256: "c".repeat(64),
    input: {
      profile_id: "visual.profile.display-1",
      display_id: "studio-monitor",
      instrument_id: "colorimeter-7",
      measured_at: "2026-11-01T10:00:00Z",
      expires_at: "2099-01-01T00:00:00Z",
      ...input,
    },
    ...overrides,
  };
}

/** A valid user-attested acoustic loopback component matching the canonical wire contract. */
export function audioLoopbackFixture(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const stageNames = [
    "sensor_to_frame",
    "clock_correction",
    "controller",
    "protocol_compile",
    "scheduler",
    "actuator",
    "physical_output",
    "delivery_receipt",
  ];
  return {
    measured_at: AT,
    source_record_id: "timing-report.loopback.0123456789abcdef01234567",
    output_device_label: "Wired Studio Headphones",
    output_sink_id: "usb-dac-wired-1",
    sample_rate_hz: 48_000,
    probe_kind: "golay_pair_2048",
    qualification_kind: "loopback_round_trip_upper_bound",
    round_trip_latency_ms: 14.5,
    max_round_trip_latency_ms: 14.6,
    jitter_ms: 0.08,
    peak_to_sidelobe_db: 32.4,
    repeats: 3,
    upper_bound_admitted: true,
    refusal_reason: "none",
    provenance: "user_attested_loopback",
    timing_report: {
      schema: "fluctara.timing-qualification.v1",
      report_id: "timing-report.loopback.0123456789abcdef01234567",
      measure_qualification_id: "audio.loopback.round-trip-upper-bound",
      base_revision: 1,
      base_revision_sha256: "a".repeat(64),
      exact_setup_ref: "audio.loopback:golay2048:48000hz:0123456789abcdef",
      phase: "loopback",
      budget: {
        budget_id: "loopback-round-trip-upper-bound.v1",
        maximum_total_latency_ns: 39_999_999,
        maximum_total_uncertainty_ns: 5_000_000,
        thresholds: stageNames.map((stage) => ({
          stage,
          maximum_latency_ns: 39_999_999,
          maximum_uncertainty_ns: 5_000_000,
          maximum_absolute_drift_ppb: 0,
          maximum_stall_ns: 0,
          maximum_buffering_ns: 0,
          maximum_loss_fraction: stage === "actuator" ? 0 : 1,
          minimum_observations: 1,
        })),
      },
      stages: stageNames.map((stage) =>
        stage === "actuator"
          ? {
              stage,
              state: "within_budget",
              observation_count: 3,
              measured_count: 3,
              inferred_count: 0,
              unavailable_count: 0,
              maximum_latency_ns: 14_600_000,
              p95_latency_ns: 14_600_000,
              maximum_uncertainty_ns: 80_000,
              maximum_absolute_drift_ppb: null,
              maximum_stall_ns: 0,
              maximum_buffering_ns: 0,
              loss_fraction: 0,
              detected_faults: 0,
              undetected_faults: 0,
              limitations: [],
            }
          : {
              stage,
              state: "insufficient_evidence",
              observation_count: 3,
              measured_count: 0,
              inferred_count: 0,
              unavailable_count: 3,
              maximum_latency_ns: null,
              p95_latency_ns: null,
              maximum_uncertainty_ns: null,
              maximum_absolute_drift_ppb: null,
              maximum_stall_ns: 0,
              maximum_buffering_ns: 0,
              loss_fraction: 1,
              detected_faults: 0,
              undetected_faults: 0,
              limitations: ["one or more traces lack an available stage interval"],
            },
      ),
      total: {
        state: "insufficient_evidence",
        maximum_latency_ns: null,
        p95_latency_ns: null,
        maximum_uncertainty_ns: null,
        limitations: ["loopback evidence cannot qualify physical end-to-end delivery"],
      },
      trace_count: 3,
      analysis_code_sha256: "b".repeat(64),
      environment_sha256: "c".repeat(64),
      observed_at: AT,
      expires_at: "2026-12-19T08:00:00Z",
      report_sha256: "d".repeat(64),
    },
    ...overrides,
  };
}
