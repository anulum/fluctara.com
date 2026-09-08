// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authoritative Studio field controls
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GENERATORS, defaultParams } from "@/lib/generators";
import { GeneratorParameters } from "./GeneratorParameters";
afterEach(cleanup);

/** Server bounds govern the form; clearing remains a distinguishable empty draft. */
it("uses server bounds and preserves blank input distinctly from zero", () => {
  const onChange = vi.fn();
  render(<GeneratorParameters generator={GENERATORS[0]} values={defaultParams(GENERATORS[0])}
    constraints={{ carrier_hz: { type: "number", minimum: 30, maximum: 18000 } }} onChange={onChange} />);
  const carrier = screen.getByLabelText("Carrier (Hz)");
  expect(carrier).toHaveAttribute("min", "30"); expect(carrier).toHaveAttribute("max", "18000");
  fireEvent.change(carrier, { target: { value: "" } });
  expect(onChange).toHaveBeenCalledWith("carrier_hz", "");
});

/** Existing noise controls retain selection values and the server's integer stepping. */
it("edits catalogue selections and respects integer server types", () => {
  const onChange = vi.fn();
  render(<GeneratorParameters generator={GENERATORS[2]} values={defaultParams(GENERATORS[2])}
    constraints={{ seed: { type: "integer", minimum: 0 } }} onChange={onChange} />);
  expect(screen.getByLabelText("Seed")).toHaveAttribute("step", "1");
  fireEvent.change(screen.getByLabelText("Colour"), { target: { value: "brown" } });
  expect(onChange).toHaveBeenCalledWith("color", "brown");
});
