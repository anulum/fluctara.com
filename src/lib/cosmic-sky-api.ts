// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed client for the COSMIC sky, natal, transit and lunation routes.
import { authenticatedJson } from "./api";
import type { CosmicRecord } from "./api";

/** House division offered by the chart routes. */
export type HouseSystem = "whole_sign" | "equal" | "placidus";

/** House division a chart used: Placidus within the polar circles becomes Porphyry. */
export type ChartHouseSystem = HouseSystem | "porphyry";

/** Chart bodies in the order the backend returns them. */
export const CHART_BODIES = [
  "sun",
  "moon",
  "mercury",
  "venus",
  "mars",
  "jupiter",
  "saturn",
  "uranus",
  "neptune",
  "pluto",
  "north_node",
  "chiron",
] as const;

/** One chart body name. */
export type ChartBody = (typeof CHART_BODIES)[number];

/** Which ephemeris produced a set of positions, and which bodies it had to extrapolate. */
export interface EphemerisRecord {
  /** `jpl_spk` for a JPL SPK file, `approximate` for the built-in analytical model. */
  source: "jpl_spk" | "approximate";
  /** SPK file name when `source` is `jpl_spk`; empty otherwise. */
  kernel: string;
  /** Bodies served outside the span their model is validated for. */
  extrapolated_bodies: string[];
}

/** One body: apparent longitude of date, sign, daily motion, house and dignity. */
export interface SkyBody {
  /** Body name. */
  body: ChartBody;
  /** Apparent ecliptic longitude of date, in degrees. */
  longitude: number;
  /** Zodiac sign containing the longitude. */
  sign: string;
  /** Degrees from the start of the sign, 0 to under 30. */
  degree_in_sign: number;
  /** Longitude rate in degrees per day; negative while retrograde. */
  speed: number;
  /** Whether the longitude is decreasing. */
  retrograde: boolean;
  /** House number 1–12 when a place is known; `null` otherwise. */
  house: number | null;
  /** Domicile, exaltation, detriment, fall or peregrine; `null` for the node and Chiron. */
  dignity: string | null;
  /** Source-bound position receipt; absent only while reading an older deployed API. */
  record?: CosmicRecord;
}

/** An aspect within orb; applying means the orb is shrinking. */
export interface SkyAspect {
  /** First body of the pair. */
  body1: ChartBody;
  /** Second body of the pair. */
  body2: ChartBody;
  /** Aspect name, such as `trine`. */
  aspect: string;
  /** Distance from exact, in degrees. */
  orb: number;
  /** Whether the orb is shrinking. */
  applying: boolean;
  /** 1 at exact, falling linearly to 0 at the edge of the orb. */
  strength: number;
}

/** Lunar phase from the Moon's elongation east of the Sun. */
export interface MoonPhase {
  /** Moon longitude minus Sun longitude, 0 to under 360 degrees. */
  elongation: number;
  /** Lit fraction of the disc, `(1 - cos elongation) / 2`. */
  illumination: number;
  /** One of eight phase names, such as `waxing_crescent`. */
  phase_name: string;
  /** Whether the lit fraction is growing. */
  waxing: boolean;
}

/** A house cusp. */
export interface HouseCusp {
  /** House number 1–12. */
  number: number;
  /** Ecliptic longitude of the cusp, in degrees. */
  cusp: number;
  /** Zodiac sign containing the cusp. */
  sign: string;
}

/** A traditional Lot and its position. */
export interface ArabicPart {
  /** Stable identifier of the Lot. */
  key: string;
  /** Display name, such as "Lot of Fortune". */
  name: string;
  /** Arithmetic used, in traditional notation. */
  formula: string;
  /** Ecliptic longitude of the Lot, in degrees. */
  longitude: number;
  /** Zodiac sign containing the Lot. */
  sign: string;
  /** Degrees from the start of the sign, 0 to under 30. */
  degree_in_sign: number;
  /** Traditional interpretation; not an evidence-based claim. */
  meaning: string;
}

/** Angles, houses and Lots of a chart cast for a place. */
export interface ChartPlace {
  /** Geographic latitude in degrees, north positive. */
  latitude: number;
  /** Geographic longitude in degrees, east positive. */
  longitude: number;
  /** The division used; differs from `requested_house_system` only for polar Placidus. */
  house_system: ChartHouseSystem;
  /** The division asked for. */
  requested_house_system: ChartHouseSystem;
  /** Ecliptic longitude of the Ascendant, in degrees. */
  ascendant: number;
  /** Ecliptic longitude of the Midheaven, in degrees. */
  midheaven: number;
  /** The twelve house cusps in order. */
  houses: HouseCusp[];
  /** Traditional Lots cast for the chart. */
  arabic_parts: ArabicPart[];
}

/** A body within 1.5° of a fixed star. */
export interface FixedStarContact {
  /** Star name. */
  star: string;
  /** Body within orb of the star. */
  body: ChartBody;
  /** Distance between body and star, in degrees. */
  orb: number;
  /** Ecliptic longitude of the star of date, in degrees. */
  star_longitude: number;
  /** Traditional planetary nature of the star. */
  nature: string;
  /** Traditional interpretation; not an evidence-based claim. */
  meaning: string;
}

/** A sky or chart snapshot. */
export interface SkySnapshot {
  /** ISO 8601 moment of the snapshot, with offset. */
  moment: string;
  /** Positions of every chart body. */
  bodies: SkyBody[];
  /** Aspects within orb. */
  aspects: SkyAspect[];
  /** Grand Trines, T-Squares and Yods found among the aspects. */
  patterns: string[];
  /** Lunar phase at the moment. */
  moon: MoonPhase;
  /** Bodies within 1.5° of a fixed star. */
  fixed_stars: FixedStarContact[];
  /** Angles, houses and Lots when a place was given; `null` otherwise. */
  place: ChartPlace | null;
  /** Source of the positions. */
  ephemeris: EphemerisRecord;
  /** Experimental notice: positions are astronomy, the astrological layer is cultural tradition. */
  disclaimer: string;
}

/** Query of the sky route. `at` must carry a UTC offset; a place needs both coordinates. */
export interface SkyQuery {
  /** ISO 8601 moment with offset; the current moment when omitted. */
  at?: string;
  /** Latitude in degrees; sent only together with `longitude`. */
  latitude?: number;
  /** Longitude in degrees; sent only together with `latitude`. */
  longitude?: number;
  /** House division; `whole_sign` when omitted. */
  houseSystem?: HouseSystem;
  /** `false` leaves out minor aspects. */
  includeMinor?: boolean;
}

/** Birth moment (with offset) and birthplace. */
export interface NatalRequest {
  /** ISO 8601 birth moment with offset. */
  moment: string;
  /** Birthplace latitude in degrees, north positive. */
  latitude: number;
  /** Birthplace longitude in degrees, east positive. */
  longitude: number;
  /** House division. */
  house_system: HouseSystem;
  /** Whether minor aspects are included. */
  include_minor: boolean;
}

/** A transiting body in aspect to a natal body. */
export interface TransitContact {
  /** The moving body. */
  transiting: ChartBody;
  /** The natal body it aspects. */
  natal: ChartBody;
  /** Aspect name, such as `trine`. */
  aspect: string;
  /** Distance from exact, in degrees. */
  orb: number;
  /** Whether the contact is tightening. */
  applying: boolean;
  /** Rough days until exact from the transiting body's daily motion; 0 when stationary. */
  days_to_exact: number;
  /** `1 - orb / maximum orb`, 1 at exact. */
  strength: number;
  /** Longitude of the transiting body at the transit moment, in degrees. */
  transit_longitude: number;
  /** Longitude of the natal body, in degrees. */
  natal_longitude: number;
}

/** Transit contacts with the ephemeris records of both moments. */
export interface TransitsResult {
  /** ISO 8601 natal moment. */
  natal_moment: string;
  /** ISO 8601 transit moment. */
  transit_moment: string;
  /** Contacts within the scaled orbs. */
  transits: TransitContact[];
  /** Source of the natal positions. */
  natal_ephemeris: EphemerisRecord;
  /** Source of the transit positions. */
  transit_ephemeris: EphemerisRecord;
  /** Per-body natal position receipts; absent only on an older deployed API. */
  natal_records?: CosmicRecord[];
  /** Per-body transit position receipts; absent only on an older deployed API. */
  transit_records?: CosmicRecord[];
  /** Experimental notice: positions are astronomy, the astrological layer is cultural tradition. */
  disclaimer: string;
}

/** Principal lunar phase kinds. */
export type LunationKind = "new_moon" | "first_quarter" | "full_moon" | "last_quarter";

/** A principal lunar phase and its exact UTC moment. */
export interface Lunation {
  /** Which principal phase. */
  kind: LunationKind;
  /** ISO 8601 UTC moment the phase is exact. */
  moment: string;
}

/** Lunations within a window. */
export interface LunationCalendar {
  /** ISO 8601 start of the window. */
  start: string;
  /** ISO 8601 end of the window. */
  end: string;
  /** Lunations in time order. */
  lunations: Lunation[];
  /** Source of the positions that located them. */
  ephemeris: EphemerisRecord;
  /** Experimental notice: positions are astronomy, the astrological layer is cultural tradition. */
  disclaimer: string;
}

/** Build the sky route path; latitude and longitude are sent only together. */
export function skyPath(query: SkyQuery = {}): string {
  const params = new URLSearchParams();
  if (query.at) params.set("at", query.at);
  if (query.latitude !== undefined && query.longitude !== undefined) {
    params.set("latitude", String(query.latitude));
    params.set("longitude", String(query.longitude));
  }
  if (query.houseSystem) params.set("house_system", query.houseSystem);
  if (query.includeMinor === false) params.set("include_minor", "false");
  const text = params.toString();
  return `/api/v1/cosmic/sky${text ? `?${text}` : ""}`;
}

/** Typed calls to the COSMIC observatory routes. */
export const cosmicSkyApi = {
  /** Read the sky, or a chart when the query carries a place. */
  sky: (query: SkyQuery = {}) => authenticatedJson<SkySnapshot>(skyPath(query)),
  /** Cast a natal chart. */
  natal: (request: NatalRequest) =>
    authenticatedJson<SkySnapshot>("/api/v1/cosmic/natal", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  /** Find transit contacts to a natal moment; `orbFactor` scales the standard orbs. */
  transits: (natalMoment: string, transitMoment: string, orbFactor = 1) =>
    authenticatedJson<TransitsResult>("/api/v1/cosmic/natal/transits", {
      method: "POST",
      body: JSON.stringify({
        natal_moment: natalMoment,
        transit_moment: transitMoment,
        orb_factor: orbFactor,
      }),
    }),
  /** List the principal lunations in `days` days from `start`. */
  lunations: (start: string, days: number) =>
    authenticatedJson<LunationCalendar>(
      `/api/v1/cosmic/lunations?${new URLSearchParams({ start, days: String(days) })}`,
    ),
};
