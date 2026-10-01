// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Human input through the real model form

import { useState } from "react";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { defaultPreferences } from "@/lib/neuron-model-contracts";
import { modelMessages } from "@/lib/neuron-model-messages";
import { SimulationForm } from "./SimulationForm";

afterEach(cleanup);

function EditableForm({ submit, disabled = false }: { submit: () => void; disabled?: boolean }) {
  const [preferences, setPreferences] = useState(defaultPreferences);
  return <><SimulationForm preferences={preferences} messages={modelMessages("en")} disabled={disabled} onChange={setPreferences} onSimulate={submit} />
    <output data-testid="controls">{JSON.stringify(preferences)}</output></>;
}

it("retains empty and decimal keyboard edits, zero controls, and the exact maximum seed", async () => {
  const submit = vi.fn(); const user = userEvent.setup(); render(<EditableForm submit={submit} />);
  const noise = screen.getByLabelText("Noise scale", { exact: true });
  await user.clear(noise); expect(noise).toHaveValue(null);
  await user.type(noise, "0.25"); expect(noise).toHaveValue(0.25);
  for (const [label, value] of [
    ["Drive frequency (Hz)", "12.5"], ["Duration (s)", "0.25"], ["Peak drive (model units/ms)", "0"],
    ["Time constant (ms)", "25"], ["Step interval (ms)", "0.5"], ["Minimum (Hz)", "2"], ["Maximum (Hz)", "20"], ["Samples", "5"],
  ]) fireEvent.change(screen.getByLabelText(label, { exact: true }), { target: { value } });
  fireEvent.change(screen.getByLabelText("Replay seed", { exact: true }), { target: { value: "18446744073709551615" } });
  expect(JSON.parse(screen.getByTestId("controls").textContent!).simulation).toEqual({ entrainment_freq_hz: 12.5, duration_s: 0.25, amplitude: 0, tau_mem: 25, noise_std: 0.25, dt_ms: 0.5, seed: "18446744073709551615" });
  await user.click(screen.getByRole("button", { name: "Run simulation" })); expect(submit).toHaveBeenCalledOnce();
});

it("disables every actual control and submission while a request owns the form", () => {
  render(<EditableForm submit={vi.fn()} disabled />);
  for (const input of screen.getAllByRole("spinbutton")) expect(input).toBeDisabled();
  expect(screen.getByLabelText("Replay seed", { exact: true })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Run simulation" })).toBeDisabled();
});

it("displays an externally replaced invalid number as empty and accepts a corrected edit", () => {
  const initial = defaultPreferences(), changed = defaultPreferences(); changed.simulation.noise_std = NaN;
  const onChange = vi.fn();
  const view = render(<SimulationForm preferences={initial} messages={modelMessages("en")} disabled={false} onChange={onChange} onSimulate={vi.fn()} />);
  view.rerender(<SimulationForm preferences={changed} messages={modelMessages("en")} disabled={false} onChange={onChange} onSimulate={vi.fn()} />);
  const noise = screen.getByLabelText("Noise scale", { exact: true }); expect(noise).toHaveValue(null);
  fireEvent.change(noise, { target: { value: "0.25" } });
  expect(onChange.mock.calls[0][0].simulation.noise_std).toBe(0.25);
});
