// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Every observed native field and metric history
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { ssgfApi } from "@/lib/ssgf/client";
import { defaultPreferences, type Observation } from "@/lib/ssgf/contracts";
import { ssgfMessages } from "@/lib/ssgf/messages";
import { Results } from "./Results";

const m = ssgfMessages("en"), signal = () => new AbortController().signal;
let observed: Observation;
beforeAll(async () => {
  await startRuntime();
  const controls = { ...defaultPreferences(), n_micro: 1, seed_decimal: "18446744073709551615" };
  await ssgfApi.initialise(controls, signal());
  const run = await ssgfApi.step(2, signal());
  observed = { scope: "account-rest", initialisation: controls, logs: run.logs,
    state: await ssgfApi.state(signal()), audio: run.audio_mapping };
}, 120_000);
afterAll(stopRuntime, 120_000);
afterEach(cleanup);

it("shows all twelve native log fields, seventeen audio fields and each actual history", () => {
  render(<Results observation={observed} messages={m} />);
  expect(screen.getByText(m.known)).toBeVisible();
  expect(screen.getAllByRole("columnheader")).toHaveLength(12);
  expect(screen.getAllByRole("row")).toHaveLength(3);
  expect(screen.getByText("coherence_boost_factor")).toBeVisible();
  expect(screen.getByText("beat_hz (Hz)")).toBeVisible();
  expect(screen.getByText("spatial_angle_deg (°)")).toBeVisible();
  expect(screen.getAllByText(m.yes).length).toBeGreaterThan(0);
  expect(screen.getAllByText(m.no).length).toBeGreaterThan(0);
  for (const key of ["r_global", "fiedler_value", "spectral_gap", "u_total", "c_micro"] as const) {
    fireEvent.change(screen.getByLabelText(m.metric), { target: { value: key } });
    const chart = screen.getByRole("img", { name: m.chart + ": " + key });
    expect(chart.querySelector("polyline")!.getAttribute("points")).not.toMatch(/NaN|Infinity/);
  }
});

it("handles one actual native log, constant observed values and unknown initialisation", () => {
  render(<Results observation={{ ...observed, initialisation: null, logs: [observed.logs[0]], audio: null }} messages={m} />);
  expect(screen.getByText(m.unknown)).toBeVisible();
  expect(screen.getByRole("img").querySelector("polyline")).toHaveAttribute("points", "160,60");
  expect(screen.queryByRole("heading", { name: m.nativeIntent })).toBeNull();
});

it("reports genuine absence with no synthetic chart, table or native intent", () => {
  render(<Results observation={{ scope: "connection-stream", initialisation: null, logs: [], state: null, audio: null }} messages={m} />);
  expect(screen.getByText(m.empty)).toBeVisible();
  expect(screen.queryByRole("img")).toBeNull();
  expect(screen.queryByRole("table")).toBeNull();
});
