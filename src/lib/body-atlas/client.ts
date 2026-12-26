// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Public symbolic catalogue and local meridian clock
import { authenticatedJson } from "@/lib/api";

/** A symbolic correspondence with reviewed evidence attached at source. */
interface Symbolic {
  id: string;
  name: string;
  element: string;
}

/** A chakra and the layer numbers assigned by the catalogue. */
interface Chakra extends Symbolic {
  sanskrit: string;
  location: string;
  scpn_layers: number[];
  evidence_class: "esoteric_tradition";
}

/** A traditional two-hour local window, including the one spanning midnight. */
export interface Meridian extends Symbolic {
  abbreviation: string;
  peak_hour_start: number;
  peak_hour_end: number;
  evidence_class: "cultural_tradition";
}

/** The public reference is independent of the caller's body and sensor history. */
export interface Catalogue {
  chakras: Chakra[];
  meridians: Meridian[];
}

/** Resolve a half-open traditional window even when midnight lies inside it. */
export function inWindow(row: Meridian, hour: number) {
  return (hour - row.peak_hour_start + 24) % 24 < 2;
}

/** Reject incomplete mappings or substitutions from another evidence category. */
export async function loadAtlas(signal: AbortSignal): Promise<Catalogue> {
  const [{ chakras }, { meridians }] = await Promise.all([
    authenticatedJson<{ chakras: Chakra[] }>("/api/v1/atlas/chakras", { signal }),
    authenticatedJson<{ meridians: Meridian[] }>("/api/v1/atlas/meridians", { signal }),
  ]);
  return admitCatalogue({ chakras, meridians });
}

/** Check that each hour and layer has one disclosed correspondence. */
export function admitCatalogue({ chakras, meridians }: Catalogue): Catalogue {
  const layers = chakras.flatMap((c) => c.scpn_layers);
  if (
    chakras.length !== 7 ||
    meridians.length !== 12 ||
    layers.length !== 16 ||
    !Array.from({ length: 16 }, (_, i) => i + 1).every((n) => layers.includes(n)) ||
    !chakras.every((c) => c.evidence_class === "esoteric_tradition" && c.scpn_layers.length > 0) ||
    !meridians.every(
      (m) =>
        m.evidence_class === "cultural_tradition" &&
        Number.isInteger(m.peak_hour_start) &&
        m.peak_hour_start >= 0 &&
        m.peak_hour_start < 24 &&
        (m.peak_hour_start + 2) % 24 === m.peak_hour_end,
    ) ||
    !Array.from({ length: 24 }, (_, i) => i).every(
      (h) => meridians.filter((m) => inWindow(m, h)).length === 1,
    )
  )
    throw new Error("Incomplete atlas correspondence");
  return { chakras, meridians };
}

/** Read wall time with daylight savings and an unambiguous midnight. */
export function clockHour(zone: string, instant = new Date()) {
  return Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", hourCycle: "h23" }).format(
      instant,
    ),
  );
}
