// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the links from chart bodies to Learn entries.

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { SkyAspect } from "@/lib/cosmic-sky-api";
import { LearnLinks, learnLinksFor } from "./LearnLinks";
import { SNAPSHOT, skyBody } from "./sky-fixtures";

const ASPECTS: SkyAspect[] = [
  ...SNAPSHOT.aspects,
  { body1: "moon", body2: "sun", aspect: "trine", orb: 1, applying: true, strength: 0.5 },
  { body1: "mars", body2: "moon", aspect: "square", orb: 1, applying: true, strength: 0.5 },
];

describe("learnLinksFor", () => {
  it("names the body, sign, house and each aspect kind once, in order", () => {
    const sun = skyBody({ body: "sun", longitude: 0.88, house: 10 });
    expect(learnLinksFor(sun, ASPECTS)).toEqual([
      { id: "planet:sun", label: "Sun" },
      { id: "sign:aries", label: "Aries" },
      { id: "house:10", label: "House 10" },
      { id: "aspect:sextile", label: "Sextile" },
      { id: "aspect:trine", label: "Trine" },
    ]);
  });

  it("omits the house when none is known", () => {
    const node = skyBody({ body: "north_node", longitude: 340, sign: "pisces" });
    expect(learnLinksFor(node, ASPECTS)).toEqual([
      { id: "planet:north_node", label: "North Node" },
      { id: "sign:pisces", label: "Pisces" },
    ]);
  });
});

describe("LearnLinks", () => {
  it("opens the chosen entry", async () => {
    const learn = vi.fn();
    render(<LearnLinks body={SNAPSHOT.bodies[2]} aspects={ASPECTS} onLearn={learn} />);
    expect(screen.getByRole("navigation", { name: "Learn about Mars" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Square" }));
    expect(learn).toHaveBeenCalledWith("aspect:square");
  });
});
