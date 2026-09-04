// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Native ambient packet fixture loading

import fixtures from "./native-packets.json";
import type { AmbientRequest, AmbientSource } from "../../src/lib/ambient/contracts";

/** Actual backend/native output; no procedural source substitute. */
export const nativePackets = fixtures.map((fixture) => ({
  request: fixture.request as AmbientRequest,
  source: fixture.source as AmbientSource,
  packet: Uint8Array.from(atob(fixture.packet), (character) => character.charCodeAt(0)).buffer,
}));
