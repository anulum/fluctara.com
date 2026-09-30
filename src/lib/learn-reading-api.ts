// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Chart placement and aspect reading client.
import { authenticatedJson } from "./api";
import type { SkyAspect, SkyBody } from "./cosmic-sky-api";

const BODIES = ["sun", "moon", "mercury", "venus", "mars", "jupiter", "saturn", "uranus", "neptune", "pluto"];
const SIGNS = ["aries", "taurus", "gemini", "cancer", "leo", "virgo", "libra", "scorpio", "sagittarius", "capricorn", "aquarius", "pisces"];
const ASPECTS = ["conjunction", "opposition", "trine", "square", "sextile", "quincunx"];

/** Traditional prose composed from the related, source-bearing Learn entries. */
export interface ChartReading {
  /** Display title, naming the placement or pair. */
  title: string;
  /** Authored paragraphs, including the limit on personal interpretation. */
  paragraphs: string[];
  /** These readings report cultural tradition exclusively. */
  evidence: "cultural_tradition";
  /** Entry ids where the reader can inspect evidence classes and citations. */
  related: string[];
  /** Library notice returned with every reading. */
  disclaimer: string;
}

/** Whether the current library covers this body's sign and optional house. */
export function canReadPlacement(body: SkyBody): boolean {
  return BODIES.includes(body.body) && SIGNS.includes(body.sign) &&
    (body.house === null || (Number.isInteger(body.house) && body.house >= 1 && body.house <= 12));
}

/** Whether the library covers this kind of contact between distinct bodies. */
export function canReadAspect(aspect: SkyAspect): boolean {
  return aspect.body1 !== aspect.body2 && BODIES.includes(aspect.body1) &&
    BODIES.includes(aspect.body2) && ASPECTS.includes(aspect.aspect);
}

function traditional(reading: ChartReading): ChartReading {
  if (reading.evidence !== "cultural_tradition") {
    throw new Error("The reading does not carry its required tradition label");
  }
  return reading;
}

/** Request only readings supported by the authored library, without birth data. */
export const learnReadingApi = {
  /** Read a computed placement; omit house when the chart has no observer place. */
  async placement(body: SkyBody, signal?: AbortSignal): Promise<ChartReading> {
    if (!canReadPlacement(body)) throw new RangeError("No reading for this placement");
    const params = new URLSearchParams({ body: body.body, sign: body.sign });
    if (body.house !== null) params.set("house", String(body.house));
    return traditional(await authenticatedJson<ChartReading>(`/api/v1/learn/readings/placement?${params}`, { method: "GET", signal }));
  },
  /** Read a supported aspect in the body order supplied by the chart. */
  async aspect(aspect: SkyAspect, signal?: AbortSignal): Promise<ChartReading> {
    if (!canReadAspect(aspect)) throw new RangeError("No reading for this aspect");
    const params = new URLSearchParams({ body1: aspect.body1, body2: aspect.body2, aspect: aspect.aspect });
    return traditional(await authenticatedJson<ChartReading>(`/api/v1/learn/readings/aspect?${params}`, { method: "GET", signal }));
  },
};
