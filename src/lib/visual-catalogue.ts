// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Versioned visual discovery contract

/** One actual figure; its sale state is independent of static preview availability. */
export interface VisualFigure {
  /** Stable catalogue identifier. */
  id: string;
  /** Name displayed in the gallery. */
  title: string;
  /** Catalogue grouping, not a qualification class. */
  category: "signal" | "artistic" | "stimulus";
  /** Existing implementation that defines this figure. */
  implementation: string;
  /** Runtime where its current renderer executes. */
  render_path: "server" | "browser";
  /** Reason a figure can or cannot be sold as output. */
  sale_state: "deliverable" | "render_gap" | "consent_gated" | "contract_conflict";
  /** True only for the deliverable sale state. */
  export_allowed: boolean;
  /** Figure-specific availability explanation. */
  note: string;
}

/** Server-owned colour choice, including profile-only entries. */
export interface VisualScheme {
  /** Stable scheme identifier. */
  id: string;
  /** Name displayed for this colour scheme. */
  title: string;
  /** Integer red, green and blue channels, or no fixed colour. */
  rgb: [number, number, number] | null;
  /** Whether a caller may choose the scheme directly. */
  selectable: boolean;
}

/** Server-owned brightness curve, including implemented but unpublished entries. */
export interface VisualModulation {
  /** Stable modulation identifier. */
  id: string;
  /** Name displayed for this brightness curve. */
  title: string;
  /** Whether the modulation is offered in the public catalogue. */
  published: boolean;
  /** Availability explanation for this curve. */
  note: string;
}

/** A named figure proposal without an implemented gallery preview. */
export interface VisualProposal {
  /** Stable proposal identifier, distinct from implemented figures. */
  id: string;
  /** Proposed figure name. */
  title: string;
  /** Intended gallery grouping. */
  category: "signal" | "artistic" | "stimulus";
  /** Why this proposed figure is unavailable. */
  unavailable_reason: string;
}

/** Immutable projection of visual definitions; not authority to start a stimulus. */
export interface VisualCatalogue {
  /** Wire-contract version understood by this client. */
  schema: "fluctara.visual-gallery.v1";
  /** Version of the server's figure definitions. */
  implementation_version: string;
  /** Implemented figures and their independent sale states. */
  figures: VisualFigure[];
  /** Colour schemes, including non-selectable profile entries. */
  schemes: VisualScheme[];
  /** Brightness curves and their publication states. */
  modulations: VisualModulation[];
  /** Named ideas with no implemented output. */
  proposed_figures: VisualProposal[];
  /** This gallery does not authorise qualified output. */
  qualified_output_available: false;
  /** Server explanation for the qualified-output restriction. */
  qualified_output_reason: string;
}

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function string(value: unknown): value is string {
  return typeof value === "string" && value.length > 0;
}

/** Refuse an unknown/stale wire schema or a client-visible export escalation. */
export function parseVisualCatalogue(value: unknown): VisualCatalogue {
  if (!object(value) || value.schema !== "fluctara.visual-gallery.v1" ||
      !string(value.implementation_version) || !Array.isArray(value.figures) ||
      !Array.isArray(value.schemes) || !Array.isArray(value.modulations) ||
      !Array.isArray(value.proposed_figures) ||
      value.qualified_output_available !== false ||
      !string(value.qualified_output_reason)) {
    throw new Error("Visual catalogue contract is unavailable or out of date");
  }
  const ids = new Set<string>();
  for (const item of value.figures) {
    if (!object(item) || !string(item.id) || !/^[a-z0-9-]+$/.test(item.id) ||
        ids.has(item.id) || !string(item.title) || !string(item.implementation) ||
        !string(item.note) || !["signal", "artistic", "stimulus"].includes(String(item.category)) ||
        !["server", "browser"].includes(String(item.render_path)) ||
        !["deliverable", "render_gap", "consent_gated", "contract_conflict"].includes(String(item.sale_state)) ||
        typeof item.export_allowed !== "boolean" ||
        item.export_allowed !== (item.sale_state === "deliverable")) {
      throw new Error("Visual catalogue contains an unsupported figure or sale state");
    }
    ids.add(item.id);
  }
  for (const item of value.schemes) {
    if (!object(item) || !string(item.id) || !string(item.title) ||
        typeof item.selectable !== "boolean" ||
        !(item.rgb === null ||
          (Array.isArray(item.rgb) && item.rgb.length === 3 &&
            item.rgb.every((channel) => Number.isInteger(channel) && channel >= 0 && channel <= 255)))) {
      throw new Error("Visual catalogue contains an unsupported colour scheme");
    }
  }
  for (const item of value.modulations) {
    if (!object(item) || !string(item.id) || !string(item.title) ||
        !string(item.note) || typeof item.published !== "boolean") {
      throw new Error("Visual catalogue contains an unsupported modulation");
    }
  }
  for (const item of value.proposed_figures) {
    if (!object(item) || !string(item.id) || !/^[a-z0-9-]+$/.test(item.id) ||
        ids.has(item.id) || !string(item.title) || !string(item.unavailable_reason) ||
        !["signal", "artistic", "stimulus"].includes(String(item.category))) {
      throw new Error("Visual catalogue contains an unsupported proposal");
    }
    ids.add(item.id);
  }
  return value as unknown as VisualCatalogue;
}
