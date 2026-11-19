// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Accessible views of actual HTTP numerical results

import { cleanup, render, screen, within } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, expect, it } from "vitest";
import { startRuntime, stopRuntime } from "../../../tests/neuron-model-runtime";
import { neuronModelApi } from "@/lib/neuron-model-api";
import { defaultPreferences } from "@/lib/neuron-model-contracts";
import { modelMessages } from "@/lib/neuron-model-messages";
import { Results } from "./Results";

beforeAll(() => startRuntime(), 120_000); afterAll(stopRuntime, 120_000); afterEach(cleanup);
const signal = () => new AbortController().signal;

it("explains an empty result without fabricated chart or table", () => {
  const messages = modelMessages("en"); render(<Results results={{}} messages={messages} language="en" />);
  expect(screen.getByText(messages.empty)).toBeVisible(); expect(screen.queryByRole("table")).toBeNull();
});

it("shows the real available statistic, lossless seed, all grid points and fixed band order", async () => {
  const controls = defaultPreferences(); controls.simulation.seed = "18446744073709551615";
  controls.min_freq = 2; controls.max_freq = 20; controls.steps = 5;
  const simulation = await neuronModelApi.simulate(controls.simulation, signal());
  expect(simulation.simulation.plv_status).toBe("available");
  const sweep = await neuronModelApi.sweep(controls, signal()), bands = await neuronModelApi.bands(signal());
  const messages = modelMessages("en");
  render(<Results results={{ simulation: { controls: controls.simulation, response: simulation }, sweep: { controls, response: sweep }, bands }} messages={messages} language="en" />);
  expect(screen.getByText("18446744073709551615", { exact: true })).toBeVisible();
  expect(screen.getByText(simulation.timestamp, { exact: false })).toBeVisible();
  expect(within(screen.getByRole("table", { name: messages.table })).getAllByRole("row")).toHaveLength(6);
  expect(screen.getByRole("img", { name: messages.chart }).querySelector("polyline")!.getAttribute("points")!.split(" ")).toHaveLength(5);
  expect(screen.getByText(`${messages.ranking}: ${bands.ranking.map((row) => row.band).join(" → ")}`)).toBeVisible();
});

it("retains unavailable PLV and equal endpoint coordinates in the Slovak view", async () => {
  const controls = defaultPreferences(); controls.simulation.amplitude = 0; controls.simulation.duration_s = 0.1;
  controls.min_freq = 1; controls.max_freq = 1; controls.steps = 5;
  const simulation = await neuronModelApi.simulate(controls.simulation, signal());
  const sweep = await neuronModelApi.sweep(controls, signal()); const messages = modelMessages("sk");
  render(<Results results={{ simulation: { controls: controls.simulation, response: simulation }, sweep: { controls, response: sweep } }} messages={messages} language="sk" />);
  expect(screen.getByText(messages.unavailablePlv)).toBeVisible();
  const points = screen.getByRole("img", { name: messages.chart }).querySelector("polyline")!.getAttribute("points")!.split(" ");
  expect(points.every((point) => point.startsWith("180,"))).toBe(true);
  expect(within(screen.getByRole("table", { name: messages.table })).getAllByRole("row")).toHaveLength(6);
});

it("names why a PLV is unavailable and leaves those points out of the chart", async () => {
  const controls = defaultPreferences(); controls.simulation.entrainment_freq_hz = 0.5;
  controls.min_freq = 0.1; controls.max_freq = 10; controls.steps = 5;
  const simulation = await neuronModelApi.simulate(controls.simulation, signal());
  const sweep = await neuronModelApi.sweep(controls, signal()); const messages = modelMessages("en");
  render(<Results results={{ simulation: { controls: controls.simulation, response: simulation }, sweep: { controls, response: sweep } }} messages={messages} language="en" />);
  const unavailable = sweep.frequency_response.filter((point) => point.plv_status !== "available");
  expect(unavailable.length).toBeGreaterThan(0);
  expect(screen.getAllByText(messages.unavailablePlvCycles)).toHaveLength(1 + unavailable.length);
  const points = screen.getByRole("img", { name: messages.chart }).querySelector("polyline")!.getAttribute("points")!.split(" ");
  expect(points).toHaveLength(5 - unavailable.length);
});
