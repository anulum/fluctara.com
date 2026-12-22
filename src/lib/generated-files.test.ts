// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The files that the browser writes, compared with approved copies
import { afterEach, describe, expect, it, vi } from "vitest";
import { weeklyCalendar } from "./audio-schedule";
import { imageExport } from "./cymatics/client";
import { defaultControls } from "./cymatics/contracts";
import {
  defaultPreferences, MODEL_VERSION, modelExport, type FrequencyPoint, type ModelResults, type SyntheticContext,
} from "./neuron-model-contracts";
import { defaultPreferences as defaultGeometry, geometryExport } from "./ssgf/contracts";

/**
 * Compare a whole file with its approved copy in `tests/fixtures/approved`. A deliberate change of
 * a format is reviewed as a change of that copy: `pnpm vitest run <this file> --update`.
 */
async function matchesApproved(text: string, name: string): Promise<void> {
  const complete = text.endsWith("\n") ? text : `${text}\n`;
  await expect(complete).toMatchFileSnapshot(`../../tests/fixtures/approved/${name}`);
}

const NOW = new Date("2026-12-20T18:30:00Z");

afterEach(() => vi.useRealTimers());

describe("files written by the browser", () => {
  it("the weekly calendar", async () => {
    const calendar = weeklyCalendar(
      {
        week_start: "2026-12-21",
        time_zone: "Europe/Zurich",
        slots: [
          {
            id: "2026-12-21:focus", goal: "focus", basis: "usual wake time", shortened: false,
            start: "2026-12-21T09:00:00+01:00", end: "2026-12-21T09:25:00+01:00", remind_at: "2026-12-21T08:50:00+01:00",
          },
          {
            id: "2026-12-21:wind-down, second; part", goal: "wind_down", basis: "usual bed time", shortened: true,
            start: "2026-12-21T22:00:00+01:00", end: "2026-12-21T22:15:00+01:00", remind_at: "2026-12-21T22:00:00+01:00",
          },
        ],
        rules: [],
        signals: { hrv_declining: null, rhr_rising: null, high_activity: null },
        disclaimer: "Personal planning only",
        reminder_delivery: "Import the calendar file",
        evaluation_route: "/experiments",
      },
      NOW,
    );
    // The repository stores text with LF, and the calendar format requires CRLF.
    const lines = calendar.split("\r\n");
    expect(lines.join("")).not.toMatch(/[\r\n]/);
    await matchesApproved(lines.join("\n"), "weekly-calendar.ics");
  });

  it("the neuron model results", async () => {
    vi.useFakeTimers({ now: NOW });
    const context: SyntheticContext = {
      basis: "synthetic_single_neuron_model", model_version: MODEL_VERSION,
      implementation: "python-standard-library", physiological_measurement: false,
    };
    const point: FrequencyPoint = {
      frequency_hz: 10, phase_locking_value: 0.75, firing_rate_hz: 20, entrainment_quality: "strong", plv_status: "available",
    };
    const model_info = { tau_mem_ms: 20, stimulus_amplitude: 0.5, duration_s: 2, dt_ms: 0.1, seed: "18446744073709551615" };
    const { min_freq, max_freq, steps } = defaultPreferences();
    const results: ModelResults = {
      sweep: {
        controls: { min_freq, max_freq, steps },
        response: {
          ...context, frequency_response: [point], optimal_frequency_hz: 10, peak_plv: 0.75, model_info,
          timestamp: "2026-12-20T18:29:58Z",
        },
      },
      bands: {
        ...context, bands: [{ ...point, band: "alpha" }], ranking: [{ band: "alpha", plv: 0.75 }], model_info,
        timestamp: "2026-12-20T18:29:59Z",
      },
    };
    await matchesApproved(modelExport(results), "neuron-model.json");
  });

  it("the cymatics image controls", async () => {
    const output = { controls: defaultControls(), implementation: "rust" as const, bytes: new Uint8Array() };
    await matchesApproved(imageExport(output), "cymatics-image.json");
  });

  it("the geometry observations", async () => {
    const shared = {
      r_global: 0.5, spectral_gap: 0.25, tcbo_p_h1: 0.125, tcbo_gate_open: false, pgbo_u_norm: 1.5, pgbo_h_frob: 2.5,
    };
    const observation = {
      scope: "account-rest" as const,
      initialisation: { ...defaultGeometry(), seed_decimal: "18446744073709551615" },
      logs: [{ ...shared, step: 0, fiedler_value: 0.75, u_total: -1.25, c_micro: 0.0625, gate_open: true, refusal: false }],
      state: { r_global: 0.5, step_count: 1 },
      audio: {
        ...shared, entrainment_intensity: 0.5, beat_hz: 10, pulse_hz: 2, spatial_angle_deg: -45, brainwave_band: "alpha",
        fiedler_stability: 0.75, geometry_density: 0.5, l16_gate_open: true, l16_refusal: false,
        high_coherence_mode: false, coherence_boost_factor: 1,
      },
    };
    await matchesApproved(geometryExport(observation), "geometry-observations.json");
  });
});
