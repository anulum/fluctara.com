// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Display the full modulation index range and optional raw strength
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { CouplingReadout } from "./CouplingReadout";

afterEach(cleanup);

it.each([
  [0, "0.0000"],
  [0.000012, "0.000012"],
  [0.0001, "0.0001000"],
  [0.1, "0.1000"],
  [1, "1.0000"],
] as const)("formats index %s without converting it to a percentage when raw MVL is absent", (index, text) => {
  render(<CouplingReadout result={{
    modulation_index: index,
    coupling_strength: index,
    preferred_phase: 0,
    theta_power: 1,
    gamma_power: 0.5,
  }} />);
  for (const label of ["Tort MI (18-bin KL)", "Coupling strength"]) {
    expect(screen.getByText(label).previousElementSibling?.textContent).toBe(text);
  }
  expect(screen.queryByText("Raw MVL (Canolty)")).toBeNull();
});
