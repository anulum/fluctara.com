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
  /** Stable identifier in the catalogue. */
  id: string;
  /** English name of the entry. */
  name: string;
  /** Element that the tradition assigns to it. */
  element: string;
}

/** A chakra and the layer numbers assigned by the catalogue. */
interface Chakra extends Symbolic {
  /** Sanskrit name in Latin letters. */
  sanskrit: string;
  /** Place on the body that the tradition names. */
  location: string;
  /** Numbers of the model layers, 1 to 16, that the catalogue links to it. */
  scpn_layers: number[];
  /** The entry is a tradition, not a finding of physiology. */
  evidence_class: "esoteric_tradition";
}

/** A traditional two-hour local window, including the one spanning midnight. */
export interface Meridian extends Symbolic {
  /** Usual short name, for example LU. */
  abbreviation: string;
  /** Local hour, 0 to 23, at which the window opens. */
  peak_hour_start: number;
  /** Local hour at which the window closes, two hours later. */
  peak_hour_end: number;
  /** The entry is a tradition, not a finding of physiology. */
  evidence_class: "cultural_tradition";
}

/** The public reference is independent of the caller's body and sensor history. */
export interface Catalogue {
  /** The seven chakras; together they name every layer once. */
  chakras: Chakra[];
  /** The twelve meridians; their windows cover the day once. */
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
