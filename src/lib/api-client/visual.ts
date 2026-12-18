// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the read-only visual vocabulary

/**
 * The client method for `/api/v1/visual/catalogue`: the server-owned figures, colour schemes
 * and modulation definitions, parsed and validated by `parseVisualCatalogue`. Reading it
 * implies no playback or export.
 *
 * @module
 */
import { parseVisualCatalogue, type VisualCatalogue } from "../visual-catalogue";
import { request } from "./transport";

/** Client methods for the visual catalogue route, merged into the shared `api` object. */
export const visualApi = {
  /** Read-only visual vocabulary; no playback or export operation is implied. */
  visualCatalogue: async (): Promise<VisualCatalogue> =>
    parseVisualCatalogue(await request<unknown>("/api/v1/visual/catalogue", {}, true)),
};
