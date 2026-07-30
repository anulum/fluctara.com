// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the accessible COSMIC wheel.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { CosmicBody } from "@/lib/api";
import { CosmicWheel } from "./CosmicWheel";
import { COSMIC_BODY_RENDER_BUDGET } from "./cosmic-map";

const SIRIUS: CosmicBody = {
  key: "sirius",
  name: "Sirius",
  type: "star",
  scale: "stellar",
  equatorial: { ra_hours: 6.752, ra_degrees: 101.28, dec_degrees: -16.716 },
  ecliptic_longitude: 104.07,
  ecliptic_latitude: -39.6,
  zodiac_sign: "Cancer",
  degree_in_sign: 14.07,
  distance_ly: 8.6,
  magnitude: -1.46,
  frequency_hz: 50,
  description: "The Dog Star",
  properties: {},
};

describe("CosmicWheel", () => {
  it("exposes a keyboard-reachable body and selects it", async () => {
    const select = vi.fn();
    render(
      <CosmicWheel
        bodies={[SIRIUS]}
        selectedKey={null}
        rotation={0}
        showCulturalLabels
        showMappings
        onSelect={select}
      />,
    );
    const button = screen.getByRole("button", { name: /Sirius, 14.1 degrees Cancer/ });
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(select).toHaveBeenCalledWith("sirius");
    expect(screen.getByText("1 plotted")).toBeInTheDocument();
  });

  it("uses degree labels when the cultural layer is hidden", () => {
    render(
      <CosmicWheel
        bodies={[SIRIUS]}
        selectedKey="sirius"
        rotation={0}
        showCulturalLabels={false}
        showMappings={false}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText("0°")).toBeInTheDocument();
    expect(screen.queryByText("Ari")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Sirius/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("bounds plotted controls and asks the user to narrow oversized data", () => {
    const bodies = Array.from({ length: COSMIC_BODY_RENDER_BUDGET + 1 }, (_, index) => ({
      ...SIRIUS,
      key: `star-${index}`,
      name: `Star ${index}`,
    }));
    render(
      <CosmicWheel
        bodies={bodies}
        selectedKey={null}
        rotation={0}
        showCulturalLabels={false}
        showMappings={false}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getAllByRole("button")).toHaveLength(COSMIC_BODY_RENDER_BUDGET);
    expect(screen.getByText(/Rendering budget reached/)).toBeInTheDocument();
  });
});
