// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Respiratory effort and quality gates in the Devices map
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import type { ProjectedChannelSummary } from "@/lib/sensor-bus";
import { deriveSensorySiteStates, type SensoryBodyMapRuntimeInput } from "@/lib/sensory-body-map";
import { SensoryBodyMap } from "./SensoryBodyMap";

const stream = "serial.biosignal";
const belt: ProjectedChannelSummary = {
  stream_id: stream, channel_id: "effort", channel_index: 0,
  measure_id: "respiration.belt", unit_ucum: "au",
  tier: "tier1_sub_cycle_phase_lock", resolved_mode: "causal_quadrature_pll",
  phase_rad: 0, amplitude: 1, omega_rad_s: 0.63, quality: 0.95,
  sigma_tau_s: 0.002, delta_phi_rad: 0.00126, latency_s: 0.01,
};
const effort: ProjectedChannelSummary = {
  ...belt, channel_id: "other-belt", channel_index: 1,
  measure_id: "respiration.effort", unit_ucum: "1", tier: "tier2_macro_control",
};
const blocked: ProjectedChannelSummary = { ...belt, tier: "inactive", quality: 0 };
const rr: ProjectedChannelSummary = {
  ...effort, channel_id: "interval", measure_id: "cardiac.rr", unit_ucum: "ms",
  resolved_mode: "interval_beat_to_phase",
};

function input(channels: ProjectedChannelSummary[], id = stream): SensoryBodyMapRuntimeInput {
  return {
    catalogState: "loaded",
    catalog: [{
      device_type: "spire", display_name: "Spire", category: "biofeedback", sample_rate: 0,
      eeg_channels: [], integration: "not_integrated", server_connectable: false,
    }],
    connections: {}, deviceData: null, audioPlaying: false, audioArmed: false,
    busSnapshot: {
      sessions: [{
        pluginId: "serial.ndjson_frame_v1", streamId: id, label: "USB Serial Sensor",
        disconnect: async () => undefined,
      }],
      projections: { [id]: channels }, busError: null,
    },
  };
}

function states(channels: ProjectedChannelSummary[], id = stream) {
  return deriveSensorySiteStates(input(channels, id))
    .filter(site => site.liveState !== "idle" || site.activeStreamNotes.length)
    .map(site => [site.spec.id, site.liveState]);
}

afterEach(cleanup);

it("requires a measured effort channel on the selected serial stream", () => {
  for (const channel of [
    rr, { ...rr, tier: "inactive" as const },
    { ...belt, measure_id: "respiration.edr" },
    { ...belt, measure_id: "respiration.phase", unit_ucum: "rad" },
    { ...belt, measure_id: "respiration.rate", unit_ucum: "/min" },
    { ...belt, measure_id: "skin.response" },
    { ...belt, stream_id: "another" }, { ...belt, unit_ucum: " " },
    { ...belt, unit_ucum: "/min" },
  ]) {
    expect(states([channel]), channel.measure_id).toEqual([]);
  }
  const packet = JSON.stringify(belt);
  for (const field of ["measure_id", "unit_ucum"]) {
    const missing = JSON.parse(packet);
    delete missing[field];
    expect(states([missing]), field).toEqual([]);
  }
  const other = stream + "-other";
  expect(states([{ ...belt, stream_id: other }], other)).toEqual([]);
  const child = stream + ".strap";
  expect(states([{ ...effort, stream_id: child }], child)).toEqual([["thorax-breath", "live"]]);
  expect(states([belt, { ...rr, tier: "inactive" }])).toEqual([["thorax-breath", "live"]]);
  expect(states([blocked, effort])).toEqual([["thorax-breath", "refused"]]);
  expect(states([effort, blocked])).toEqual([["thorax-breath", "refused"]]);
  expect(states([])).toEqual([]);
});

it("preserves a local belt while the separate Spire device is planned", () => {
  const site = deriveSensorySiteStates(input([belt])).find(s => s.spec.id === "thorax-breath")!;
  expect(site.status).toBe("browser_surface_unqualified");
  expect(site.matchedCatalogEntries).toMatchObject([{
    device_type: "spire", integration: "not_integrated", server_connectable: false,
  }]);
});

it("shows a belt refusal through the whole route even alongside an active interval", () => {
  const { rerender } = render(<SensoryBodyMap {...input([rr])} />);
  fireEvent.click(screen.getByRole("button", { name: /Breath Pacer/ }));
  const marker = () => screen.getByRole("button", { name: /^Respiration Belt — Measures — Browser surface/ });
  expect(marker()).toHaveAttribute("data-live-state", "idle");
  fireEvent.click(marker());
  expect(screen.getByText(/Web Serial reads belt effort/)).toBeVisible();
  rerender(<SensoryBodyMap {...input([belt, rr])} />);
  expect(marker()).toHaveAttribute("data-live-state", "live");
  expect(screen.getByText("USB Serial Sensor (serial.biosignal)")).toBeVisible();
  rerender(<SensoryBodyMap {...input([rr, blocked])} />);
  expect(marker()).toHaveAttribute("data-live-state", "refused");
  expect(screen.getByText("USB Serial Sensor: quality gated")).toBeVisible();
  expect(screen.getByRole("button", { name: "Act" })).toBeDisabled();
  expect(screen.getByText(/Gated interface/)).toBeVisible();
  rerender(<SensoryBodyMap {...input([rr])} />);
  expect(marker()).toHaveAttribute("data-live-state", "idle");
  expect(screen.queryByText(/USB Serial Sensor/)).toBeNull();
  expect(screen.queryByText(/Gated interface/)).toBeNull();
});
