// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC chart wheel.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ChartWheel, bodyDescription } from "./ChartWheel";
import { PLACE, SNAPSHOT, skyBody } from "./sky-fixtures";

describe("ChartWheel", () => {
  it("draws the zodiac ring, aspects and keyboard-reachable bodies without a place", async () => {
    const select = vi.fn();
    const { container } = render(
      <ChartWheel
        bodies={SNAPSHOT.bodies}
        aspects={SNAPSHOT.aspects}
        place={null}
        selected={null}
        onSelect={select}
        title="Sky now"
      />,
    );
    expect(screen.getByRole("img", { name: /Sky now/ })).toBeInTheDocument();
    expect(container.querySelectorAll("[data-sign]")).toHaveLength(12);
    expect(container.querySelectorAll("[data-house]")).toHaveLength(0);
    expect(screen.getByText(/no houses without a place/)).toBeInTheDocument();
    expect(container.querySelector('[data-aspect="trine"]')).not.toBeNull();
    const mars = screen.getByRole("button", { name: "Mars, 0°30′ Leo, retrograde" });
    expect(mars).toHaveTextContent("℞");
    await userEvent.click(mars);
    expect(select).toHaveBeenCalledWith("mars");
  });

  it("draws houses and angles with a place and emphasises the selected body's aspects", () => {
    const aspects = [
      ...SNAPSHOT.aspects,
      { body1: "sun" as const, body2: "moon" as const, aspect: "conjunction", orb: 1, applying: true, strength: 0.9 },
      { body1: "moon" as const, body2: "mars" as const, aspect: "quincunx", orb: 2, applying: false, strength: 0.3 },
      { body1: "sun" as const, body2: "pluto" as const, aspect: "square", orb: 2, applying: false, strength: 0.5 },
      { body1: "moon" as const, body2: "mars" as const, aspect: "biquintile", orb: 1, applying: false, strength: 0.5 },
    ];
    const { container } = render(
      <ChartWheel
        bodies={SNAPSHOT.bodies.map((body, index) => ({ ...body, house: index + 1 }))}
        aspects={aspects}
        place={PLACE}
        selected="sun"
        onSelect={vi.fn()}
        title="Natal chart"
      />,
    );
    expect(container.querySelectorAll("[data-house]")).toHaveLength(12);
    expect(screen.getByText("ASC")).toBeInTheDocument();
    expect(screen.getByText("MC")).toBeInTheDocument();
    expect(screen.getByText(/equal houses/)).toBeInTheDocument();
    // The conjunction and the aspect to a body not on the wheel draw no line.
    expect(container.querySelector('[data-aspect="conjunction"]')).toBeNull();
    expect(container.querySelector('[data-aspect="square"]')).toBeNull();
    const trine = container.querySelector('[data-aspect="trine"]');
    expect(trine?.getAttribute("stroke-width")).toBe("2.4");
    const minor = container.querySelector('[data-aspect="quincunx"]');
    expect(minor?.getAttribute("stroke-dasharray")).toBe("4 5");
    expect(minor?.getAttribute("stroke-opacity")).toBe("0.15");
    expect(container.querySelector('[data-aspect="biquintile"]')?.getAttribute("stroke-dasharray")).toBe(
      "4 5",
    );
    expect(screen.getByRole("button", { name: /^Sun/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("describes a body with its house when one is known", () => {
    expect(bodyDescription(skyBody({ body: "venus", longitude: 45, house: 11 }))).toBe(
      "Venus, 15°00′ Taurus, house 11",
    );
  });
});
