// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — AcousticSpaceSelector Tests

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  AcousticSpaceSelector,
  MICROTONAL_LATTICE_OPTIONS,
  SYNTHETIC_ACOUSTIC_SPACES,
} from "./AcousticSpaceSelector";

describe("AcousticSpaceSelector", () => {
  it("discloses synthetic modal provenance and cultural/mathematical evidence badges", () => {
    const onSpaceChange = vi.fn();
    const onLatticeChange = vi.fn();
    const onWetMixChange = vi.fn();

    render(
      <AcousticSpaceSelector
        selectedSpaceId="hypogeum_modal"
        selectedLatticeId="shruti_22"
        wetMix={0.5}
        onSpaceChange={onSpaceChange}
        onLatticeChange={onLatticeChange}
        onWetMixChange={onWetMixChange}
      />,
    );

    expect(SYNTHETIC_ACOUSTIC_SPACES.every((s) => s.fieldRecording === false)).toBe(true);
    expect(MICROTONAL_LATTICE_OPTIONS).toHaveLength(9);
    expect(screen.getByTestId("space-evidence-badge").textContent).toContain("Synthetic modal");
    expect(screen.getByTestId("lattice-evidence-badge").textContent).toContain("Cultural tradition");

    fireEvent.change(screen.getByLabelText("Synthetic Acoustic Chamber"), {
      target: { value: "intimate_chamber_modal" },
    });
    expect(onSpaceChange).toHaveBeenCalledWith("intimate_chamber_modal");

    fireEvent.change(screen.getByLabelText("Tuning Lattice"), {
      target: { value: "bohlen_pierce" },
    });
    expect(onLatticeChange).toHaveBeenCalledWith("bohlen_pierce");
  });
});
