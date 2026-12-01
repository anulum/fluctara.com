// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests that no unapproved ambient source can be selected or played

import { afterEach, describe, expect, it, vi } from "vitest";
import { PINNED_AMBIENT_CATALOGUE, activeAmbientSources, fetchAmbientCatalogue } from "./catalogue";
import {
  AMBIENT_NOT_APPROVED_MESSAGE,
  LISTENING_APPROVED_SOURCE_KEYS,
  ambientSourceKey,
  isApprovedForListening,
} from "./listening-approval";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listening approval", () => {
  it("approves no source version until one has been accepted by ear", () => {
    expect(LISTENING_APPROVED_SOURCE_KEYS.size).toBe(0);
    expect(AMBIENT_NOT_APPROVED_MESSAGE).toBe("This background is not available for listening.");
    expect(ambientSourceKey({ source_id: "procedural-gentle-rain", source_version: "1.1.0" })).toBe(
      "procedural-gentle-rain@1.1.0",
    );
    for (const entry of PINNED_AMBIENT_CATALOGUE) {
      expect(isApprovedForListening(entry.source), entry.key).toBe(false);
    }
  });

  it("lists every procedural version as unavailable, so nothing can be selected or restored", () => {
    const procedural = PINNED_AMBIENT_CATALOGUE.filter((entry) =>
      ["1.0.0", "1.1.0"].includes(entry.source.source_version),
    );
    expect(procedural).toHaveLength(14);
    expect(PINNED_AMBIENT_CATALOGUE.every((entry) => entry.lifecycle === "withdrawn")).toBe(true);
    expect(activeAmbientSources()).toEqual([]);
  });

  it("never lets the server catalogue re-activate a version the application withdraws", async () => {
    // The backend still reports the procedural versions as active; the application keeps
    // them unavailable whatever the server says.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          sources: PINNED_AMBIENT_CATALOGUE.map((entry) => ({
            source_id: entry.source.source_id,
            version: entry.source.source_version,
            lifecycle: "active",
          })),
        }),
      ),
    );
    const refreshed = await fetchAmbientCatalogue();
    expect(refreshed).toHaveLength(PINNED_AMBIENT_CATALOGUE.length);
    expect(refreshed.every((entry) => entry.lifecycle === "withdrawn")).toBe(true);
    expect(activeAmbientSources(refreshed)).toEqual([]);
  });
});
