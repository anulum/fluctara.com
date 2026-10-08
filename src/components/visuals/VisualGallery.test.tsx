// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Static visual gallery interaction tests
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { VisualCatalogue } from "@/lib/visual-catalogue";
import { VisualGallery } from "./VisualGallery";

const catalogue: VisualCatalogue = {
  schema: "fluctara.visual-gallery.v1",
  implementation_version: "0.2.0",
  figures: [
    { id: "lissajous", title: "Lissajous", category: "signal", implementation: "lissajous", render_path: "server", sale_state: "deliverable", export_allowed: true, note: "Left channel on X, right on Y." },
    { id: "chladni", title: "Chladni", category: "artistic", implementation: "chladni", render_path: "server", sale_state: "consent_gated", export_allowed: false, note: "Screened nodal exchange." },
    { id: "entrainment", title: "Entrainment", category: "stimulus", implementation: "entrainment", render_path: "browser", sale_state: "contract_conflict", export_allowed: false, note: "Full field flicker is not delivered." },
  ],
  schemes: [],
  modulations: [],
  proposed_figures: [{ id: "spectrogram", title: "Spectrogram", category: "signal", unavailable_reason: "No verified renderer." }],
  qualified_output_available: false,
  qualified_output_reason: "No measured display qualification.",
};

afterEach(() => cleanup());

describe("VisualGallery", () => {
  it("shows every server identifier as a motionless image with honest sale labels", () => {
    render(<VisualGallery catalogue={catalogue} />);
    for (const figure of catalogue.figures) {
      const src = screen.getByRole("img", { name: `Static ${figure.title} sample` }).getAttribute("src");
      expect(new URL(src ?? "", "http://localhost").pathname).toBe(
        `/api/v1/visual/previews/${figure.id}.svg`,
      );
    }
    expect(screen.getByRole("link", { name: "Observe your audio in Studio" })).toHaveAttribute("href", "/studio");
    expect(screen.getByText("Live consent required · not exportable")).toBeInTheDocument();
    expect(screen.getByText("Live-only contract · not exportable")).toBeInTheDocument();
    expect(screen.getByText("Qualified visual output unavailable here")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /play|export|checkout/i })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Spectrogram" })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Spectrogram/ })).not.toBeInTheDocument();
  });

  it("filters by keyboard-accessible category and search without starting motion", async () => {
    const user = userEvent.setup();
    render(<VisualGallery catalogue={catalogue} />);
    await user.click(screen.getByRole("button", { name: "Artistic fields" }));
    expect(screen.getByRole("button", { name: "Artistic fields" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Chladni" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Lissajous" })).not.toBeInTheDocument();
    await user.type(screen.getByRole("searchbox", { name: "Search visual definitions" }), "spiral");
    expect(screen.getByRole("status")).toHaveTextContent("0 of 3 visual definitions shown");
    expect(screen.getByText(/No visual definitions match/)).toBeInTheDocument();
  });

  it("searches unavailable proposals without promising an image", async () => {
    const user = userEvent.setup();
    render(<VisualGallery catalogue={catalogue} />);
    await user.type(screen.getByRole("searchbox", { name: "Search visual definitions" }), "spectrogram");
    expect(screen.getByRole("heading", { name: "Spectrogram" })).toBeInTheDocument();
    expect(screen.queryByText(/No visual definitions match/)).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Spectrogram/ })).not.toBeInTheDocument();
  });

  it("labels a renderer gap without adding an action", () => {
    const gap: VisualCatalogue = {
      ...catalogue,
      figures: [{ id: "gap", title: "Unclosed renderer", category: "artistic", implementation: "gap", render_path: "browser", sale_state: "render_gap", export_allowed: false, note: "Server renderer absent." }],
      proposed_figures: [],
    };
    render(<VisualGallery catalogue={gap} />);
    expect(screen.getByText("Renderer unavailable · not exportable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /play|export|checkout/i })).not.toBeInTheDocument();
  });

  it("falls back to a motionless explanation if a preview resource fails", () => {
    render(<VisualGallery catalogue={catalogue} />);
    fireEvent.error(screen.getByRole("img", { name: "Static Lissajous sample" }));
    expect(screen.getByRole("img", { name: "Static Lissajous sample unavailable" })).toHaveTextContent(
      "Static sample unavailable; no playback is started.",
    );
  });
});
