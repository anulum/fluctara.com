// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native fullscreen refusal without replacing browser success
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { page } from "vitest/browser";
import { SignalVisuals } from "../src/components/visuals/SignalVisuals";

it("retains the embedded workspace when native fullscreen refuses missing user activation", async () => {
  render(<SignalVisuals source={() => null}/>);
  try {
    expect(navigator.userActivation.isActive).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Show signal visuals" }));
    fireEvent.click(screen.getByRole("button", { name: "Visual fullscreen" }));
    await expect.element(page.getByRole("alert")).toHaveTextContent("Fullscreen is unavailable");
    expect(document.fullscreenElement).toBeNull();
    await expect.element(page.getByRole("button", { name: "Static snapshot", exact: true })).toBeEnabled();
  } finally { cleanup(); }
});
