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
