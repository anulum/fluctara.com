// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Versioned visual discovery contract

/** One actual figure; its sale state is independent of static preview availability. */
export interface VisualFigure {
  id: string;
  title: string;
  category: "signal" | "artistic" | "stimulus";
  implementation: string;
  render_path: "server" | "browser";
  sale_state: "deliverable" | "render_gap" | "consent_gated" | "contract_conflict";
  export_allowed: boolean;
  note: string;
}

/** Server-owned colour choice, including profile-only entries. */
export interface VisualScheme {
  id: string;
  title: string;
  rgb: [number, number, number] | null;
  selectable: boolean;
}

/** Server-owned brightness curve, including implemented but unpublished entries. */
export interface VisualModulation {
  id: string;
  title: string;
  published: boolean;
  note: string;
}

export interface VisualProposal {
  id: string;
  title: string;
  category: "signal" | "artistic" | "stimulus";
  unavailable_reason: string;
}

/** Immutable projection of visual definitions; not authority to start a stimulus. */
export interface VisualCatalogue {
  schema: "fluctara.visual-gallery.v1";
  implementation_version: string;
  figures: VisualFigure[];
  schemes: VisualScheme[];
  modulations: VisualModulation[];
  proposed_figures: VisualProposal[];
  qualified_output_available: false;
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
