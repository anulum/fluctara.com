// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Test fixtures shaped like the COSMIC sky route responses.

import type { ChartPlace, SkyBody, SkySnapshot } from "@/lib/cosmic-sky-api";

/** Build one body row with defaults for the fields a test does not care about. */
export function skyBody(over: Partial<SkyBody> & Pick<SkyBody, "body" | "longitude">): SkyBody {
  return {
    sign: "aries",
    degree_in_sign: over.longitude % 30,
    speed: 1,
    retrograde: false,
    house: null,
    dignity: null,
    ...over,
  };
}

/** A chart place with equal houses from a 100° Ascendant. */
export const PLACE: ChartPlace = {
  latitude: 48.15,
  longitude: 17.11,
  house_system: "equal",
  requested_house_system: "equal",
  ascendant: 100,
  midheaven: 10,
  houses: Array.from({ length: 12 }, (_, index) => ({
    number: index + 1,
    cusp: (100 + index * 30) % 360,
    sign: "cancer",
  })),
  arabic_parts: [
    {
      key: "fortune",
      name: "Part of Fortune",
      formula: "asc + moon - sun",
      longitude: 220,
      sign: "scorpio",
      degree_in_sign: 10,
      meaning: "prosperity",
    },
  ],
};

/** A promise with its resolve and reject exposed, for answers that arrive out of order. */
export function deferred<T>(): {
  /** The pending promise. */
  promise: Promise<T>;
  /** Fulfil the promise with a value. */
  resolve: (value: T) => void;
  /** Reject the promise with a reason. */
  reject: (reason: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** A small but complete snapshot: three bodies, two aspects, a waxing Moon. */
export const SNAPSHOT: SkySnapshot = {
  moment: "2026-03-21T12:00:00Z",
  bodies: [
    skyBody({ body: "sun", longitude: 0.88, dignity: "exaltation" }),
    skyBody({ body: "moon", longitude: 33.26, speed: 13.1, sign: "taurus" }),
    skyBody({ body: "mars", longitude: 120.5, speed: -0.2, retrograde: true, sign: "leo" }),
  ],
  aspects: [
    { body1: "sun", body2: "mars", aspect: "trine", orb: 0.38, applying: true, strength: 0.95 },
    { body1: "sun", body2: "moon", aspect: "sextile", orb: 2.38, applying: false, strength: 0.6 },
  ],
  patterns: ["Grand Trine: sun, mars, jupiter"],
  moon: { elongation: 32.38, illumination: 0.0777, phase_name: "waxing_crescent", waxing: true },
  fixed_stars: [
    {
      star: "Regulus",
      body: "mars",
      orb: 0.4,
      star_longitude: 150.2,
      nature: "Mars/Jupiter",
      meaning: "success, fame",
    },
  ],
  place: null,
  ephemeris: { source: "approximate", kernel: "", extrapolated_bodies: [] },
  disclaimer: "Experimental. Positions are astronomy; readings are cultural tradition.",
};
