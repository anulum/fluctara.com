// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Visual discovery contract tests
import { describe, expect, it } from "vitest";
import { parseVisualCatalogue } from "./visual-catalogue";

const response = {
  schema: "fluctara.visual-gallery.v1",
  implementation_version: "0.2.0",
  figures: [
    { id: "lissajous", title: "Lissajous", category: "signal", implementation: "lissajous", render_path: "server", sale_state: "deliverable", export_allowed: true, note: "Left channel on X, right on Y." },
    { id: "chladni", title: "Chladni", category: "artistic", implementation: "chladni", render_path: "server", sale_state: "consent_gated", export_allowed: false, note: "Not delivered in a file." },
  ],
  schemes: [{ id: "brand", title: "Cyan", rgb: null, selectable: true }],
  modulations: [{ id: "sine_pulse", title: "Sine Pulse", published: true, note: "Raised sine." }],
  proposed_figures: [{ id: "spectrogram", title: "Spectrogram", category: "signal", unavailable_reason: "No verified renderer." }],
  qualified_output_available: false,
  qualified_output_reason: "Display qualification is absent.",
};

describe("visual catalogue wire contract", () => {
  it("accepts the versioned server shape and preserves distinct sale states", () => {
    expect(parseVisualCatalogue(response).figures.map((item) => item.sale_state)).toEqual(["deliverable", "consent_gated"]);
  });

  it("rejects stale schema and a claimed qualified output", () => {
    expect(() => parseVisualCatalogue({ ...response, schema: "v2" })).toThrow(/contract/);
    expect(() => parseVisualCatalogue({ ...response, qualified_output_available: true })).toThrow(/contract/);
  });

  it("refuses any client-visible export escalation or duplicate identifier", () => {
    const escalated = { ...response.figures[1], export_allowed: true };
    expect(() => parseVisualCatalogue({ ...response, figures: [response.figures[0], escalated] })).toThrow(/sale state/);
    expect(() => parseVisualCatalogue({ ...response, figures: [response.figures[0], response.figures[0]] })).toThrow(/sale state/);
  });

  it("refuses unsafe preview identifiers and invalid colour definitions", () => {
    const unsafe = { ...response.figures[0], id: "../../checkout" };
    expect(() => parseVisualCatalogue({ ...response, figures: [unsafe] })).toThrow(/sale state/);
    expect(() => parseVisualCatalogue({ ...response, schemes: [{ ...response.schemes[0], rgb: [300, 0, 0] }] })).toThrow(/colour/);
  });

  it("keeps proposed views separate from previewable figures", () => {
    expect(() => parseVisualCatalogue({ ...response, proposed_figures: [{ ...response.proposed_figures[0], id: "lissajous" }] })).toThrow(/proposal/);
  });

  it("refuses a malformed modulation", () => {
    expect(() => parseVisualCatalogue({ ...response, modulations: [{ ...response.modulations[0], published: "yes" }] })).toThrow(/modulation/);
  });
});
