// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deliberate complete geometry input
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { defaultPreferences, validatePreferences } from "@/lib/ssgf/contracts";
import { ssgfMessages } from "@/lib/ssgf/messages";
import { Controls } from "./Controls";

afterEach(cleanup);
const m = ssgfMessages("en");
function Draft({ disabled = false }: { disabled?: boolean }) {
  const [preferences, change] = useState(defaultPreferences);
  return <><Controls preferences={preferences} messages={m} disabled={disabled} onChange={change} />
    <output>{JSON.stringify(preferences)}</output></>;
}

it("labels and edits every complete control without rounding the native seed", () => {
  render(<Draft />);
  for (const [label, value] of [[m.learning, "0.2"], [m.micro, "100"], [m.noise, "0.4"], [m.outer, "100"]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.change(screen.getByLabelText(m.seed), { target: { value: "18446744073709551615" } });
  fireEvent.click(screen.getByLabelText(m.pgbo));
  const admitted = validatePreferences(JSON.parse(screen.getByRole("status").textContent!));
  expect(admitted).toMatchObject({ n: 16, lr_z: 0.2, n_micro: 100, noise_amp: 0.4, n_outer: 100,
    pgbo_enabled: false, seed_decimal: "18446744073709551615" });
  expect(screen.getByLabelText(m.seed)).toHaveAccessibleDescription(m.seedHint);
  expect(screen.getByLabelText(m.seed)).toHaveAttribute("maxlength", "20");
});

it("keeps a blank numeric draft invalid, and exposes the busy fieldset", () => {
  const view = render(<Draft />);
  fireEvent.change(screen.getByLabelText(m.learning), { target: { value: "" } });
  expect(screen.getByLabelText(m.learning)).toHaveValue(null);
  expect(() => validatePreferences(JSON.parse(screen.getByRole("status").textContent!))).toThrow();
  view.rerender(<Draft disabled />);
  expect(screen.getByLabelText(m.seed)).toBeDisabled();
  expect(screen.getByLabelText(m.micro)).toBeDisabled();
});
