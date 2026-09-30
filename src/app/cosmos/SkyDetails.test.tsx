// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the shared COSMIC snapshot panels.

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import {
  AspectList,
  BodyTable,
  EphemerisBadge,
  FixedStarList,
  HouseSystemNote,
  MoonCard,
  MoonDisc,
} from "./SkyDetails";
import { PLACE, SNAPSHOT, skyBody } from "./sky-fixtures";

describe("moon panels", () => {
  it("labels the disc and summarises the phase", () => {
    render(<MoonCard moon={SNAPSHOT.moon} />);
    expect(screen.getByRole("img", { name: "Waxing crescent, 8% illuminated" })).toBeInTheDocument();
    expect(screen.getByText("8% lit · 32.4° from the Sun · waxing")).toBeInTheDocument();
  });

  it("describes a waning moon and honours a custom size", () => {
    render(
      <MoonDisc
        moon={{ elongation: 250, illumination: 0.67, phase_name: "waning_gibbous", waxing: false }}
        size={40}
      />,
    );
    const disc = screen.getByRole("img", { name: "Waning gibbous, 67% illuminated" });
    expect(disc).toHaveAttribute("width", "40");
  });

  it("offers the Learn entry of the phase when a handler is given", async () => {
    const learn = vi.fn();
    render(<MoonCard moon={SNAPSHOT.moon} onLearn={learn} />);
    await userEvent.click(screen.getByRole("button", { name: "Learn about this phase" }));
    expect(learn).toHaveBeenCalledWith("lunar_phase:waxing_crescent");
  });

  it("says waning in the card", () => {
    render(
      <MoonCard
        moon={{ elongation: 250, illumination: 0.67, phase_name: "waning_gibbous", waxing: false }}
      />,
    );
    expect(screen.getByText(/· waning$/)).toBeInTheDocument();
  });
});

describe("HouseSystemNote", () => {
  it("speaks only when the chart could not use the requested system", () => {
    const { container, rerender } = render(<HouseSystemNote place={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<HouseSystemNote place={PLACE} />);
    expect(container).toBeEmptyDOMElement();
    rerender(
      <HouseSystemNote
        place={{ ...PLACE, house_system: "porphyry", requested_house_system: "placidus" }}
      />,
    );
    expect(screen.getByRole("note")).toHaveTextContent(
      "Placidus houses do not exist within the polar circles, where some degrees never rise or set. Porphyry houses are shown instead, as Swiss Ephemeris does.",
    );
  });
});

describe("EphemerisBadge", () => {
  it("names the approximate model", () => {
    render(<EphemerisBadge ephemeris={SNAPSHOT.ephemeris} />);
    expect(screen.getByText(/Approximate ephemeris · precision varies by body and date/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("names the JPL file and warns about extrapolated bodies", () => {
    render(
      <EphemerisBadge
        ephemeris={{ source: "jpl_spk", kernel: "de421.bsp", extrapolated_bodies: ["chiron", "vesta"] }}
      />,
    );
    expect(screen.getByText("JPL ephemeris de421.bsp · Chiron and lunar node use the approximate model")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Chiron, Vesta");
  });
});

describe("BodyTable", () => {
  it("lists positions, motion and dignity, and selects a body", async () => {
    const select = vi.fn();
    render(<BodyTable bodies={SNAPSHOT.bodies} selected="moon" onSelect={select} />);
    expect(screen.queryByRole("columnheader", { name: "House" })).toBeNull();
    const mars = screen.getByRole("row", { name: /Mars/ });
    expect(within(mars).getByText("0°30′ Leo")).toBeInTheDocument();
    expect(within(mars).getByText("℞ retrograde")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Sun/ })).getByText("exaltation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Moon/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /Mars/ }));
    expect(select).toHaveBeenCalledWith("mars");
  });

  it("adds a house column when houses are known and hides peregrine", () => {
    render(
      <BodyTable
        bodies={[
          skyBody({ body: "venus", longitude: 45, house: 11, dignity: "peregrine" }),
          skyBody({ body: "chiron", longitude: 10, house: null }),
        ]}
        selected={null}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("columnheader", { name: "House" })).toBeInTheDocument();
    const venus = screen.getByRole("row", { name: /Venus/ });
    expect(within(venus).getByText("11")).toBeInTheDocument();
    expect(within(venus).getAllByText("—")).toHaveLength(1);
    expect(within(screen.getByRole("row", { name: /Chiron/ })).getAllByText("—")).toHaveLength(2);
  });
});

describe("AspectList", () => {
  it("offers a reading only for supported contacts and passes the exact computed aspect", async () => {
    const read = vi.fn();
    render(<AspectList aspects={[
      ...SNAPSHOT.aspects,
      { body1: "sun", body2: "chiron", aspect: "conjunction", orb: 1, applying: true, strength: 0.5 },
    ]} selected={null} onRead={read} />);
    await userEvent.click(screen.getByRole("button", { name: "Read Sun trine Mars" }));
    expect(read).toHaveBeenCalledWith(SNAPSHOT.aspects.find((aspect) => aspect.body1 === "sun" && aspect.body2 === "mars"));
    expect(screen.getByText("Reading unavailable for this contact")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Read Sun conjunction Chiron" })).toBeNull();
  });

  it("orders by orb and states applying or separating", () => {
    render(<AspectList aspects={SNAPSHOT.aspects} selected={null} />);
    const items = screen.getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Sun trine Mars");
    expect(items[0]).toHaveTextContent("0.38° · applying");
    expect(items[1]).toHaveTextContent("2.38° · separating");
  });

  it("narrows to the selected body, including unknown aspect names and empty results", () => {
    const { rerender } = render(
      <AspectList
        aspects={[
          ...SNAPSHOT.aspects,
          { body1: "moon", body2: "mars", aspect: "novile", orb: 1, applying: true, strength: 0.5 },
        ]}
        selected="mars"
      />,
    );
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("novile")).toHaveClass("text-muted");
    rerender(<AspectList aspects={[]} selected="mars" />);
    expect(screen.getByText("No aspects within orb for this body.")).toBeInTheDocument();
    rerender(<AspectList aspects={[]} selected={null} />);
    expect(screen.getByText("No aspects within orb.")).toBeInTheDocument();
  });
});

describe("FixedStarList", () => {
  it("labels traditional meanings as tradition", () => {
    const { rerender } = render(<FixedStarList contacts={SNAPSHOT.fixed_stars} />);
    expect(screen.getByText("Regulus")).toBeInTheDocument();
    expect(screen.getByText("Tradition: Mars/Jupiter — success, fame")).toBeInTheDocument();
    rerender(<FixedStarList contacts={[]} />);
    expect(screen.getByText(/No body within 1.5°/)).toBeInTheDocument();
  });
});
