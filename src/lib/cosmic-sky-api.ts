// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Typed client for the COSMIC sky, natal, transit and lunation routes.
import { authenticatedJson } from "./api";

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
  source: "jpl_spk" | "approximate";
  kernel: string;
  extrapolated_bodies: string[];
}

/** One body: apparent longitude of date, sign, daily motion, house and dignity. */
export interface SkyBody {
  body: ChartBody;
  longitude: number;
  sign: string;
  degree_in_sign: number;
  speed: number;
  retrograde: boolean;
  house: number | null;
  dignity: string | null;
}

/** An aspect within orb; applying means the orb is shrinking. */
export interface SkyAspect {
  body1: ChartBody;
  body2: ChartBody;
  aspect: string;
  orb: number;
  applying: boolean;
  strength: number;
}

/** Lunar phase from the Moon's elongation east of the Sun. */
export interface MoonPhase {
  elongation: number;
  illumination: number;
  phase_name: string;
  waxing: boolean;
}

/** A house cusp. */
export interface HouseCusp {
  number: number;
  cusp: number;
  sign: string;
}

/** A traditional Lot and its position. */
export interface ArabicPart {
  key: string;
  name: string;
  formula: string;
  longitude: number;
  sign: string;
  degree_in_sign: number;
  meaning: string;
}

/** Angles, houses and Lots of a chart cast for a place. */
export interface ChartPlace {
  latitude: number;
  longitude: number;
  /** The division used; differs from `requested_house_system` only for polar Placidus. */
  house_system: ChartHouseSystem;
  requested_house_system: ChartHouseSystem;
  ascendant: number;
  midheaven: number;
  houses: HouseCusp[];
  arabic_parts: ArabicPart[];
}

/** A body within 1.5° of a fixed star. */
export interface FixedStarContact {
  star: string;
  body: ChartBody;
  orb: number;
  star_longitude: number;
  nature: string;
  meaning: string;
}

/** A sky or chart snapshot. */
export interface SkySnapshot {
  moment: string;
  bodies: SkyBody[];
  aspects: SkyAspect[];
  patterns: string[];
  moon: MoonPhase;
  fixed_stars: FixedStarContact[];
  place: ChartPlace | null;
  ephemeris: EphemerisRecord;
  disclaimer: string;
}

/** Query of the sky route. `at` must carry a UTC offset; a place needs both coordinates. */
export interface SkyQuery {
  at?: string;
  latitude?: number;
  longitude?: number;
  houseSystem?: HouseSystem;
  includeMinor?: boolean;
}

/** Birth moment (with offset) and birthplace. */
export interface NatalRequest {
  moment: string;
  latitude: number;
  longitude: number;
  house_system: HouseSystem;
  include_minor: boolean;
}

/** A transiting body in aspect to a natal body. */
export interface TransitContact {
  transiting: ChartBody;
  natal: ChartBody;
  aspect: string;
  orb: number;
  applying: boolean;
  days_to_exact: number;
  strength: number;
  transit_longitude: number;
  natal_longitude: number;
}

/** Transit contacts with the ephemeris records of both moments. */
export interface TransitsResult {
  natal_moment: string;
  transit_moment: string;
  transits: TransitContact[];
  natal_ephemeris: EphemerisRecord;
  transit_ephemeris: EphemerisRecord;
  disclaimer: string;
}

/** Principal lunar phase kinds. */
export type LunationKind = "new_moon" | "first_quarter" | "full_moon" | "last_quarter";

/** A principal lunar phase and its exact UTC moment. */
export interface Lunation {
  kind: LunationKind;
  moment: string;
}

/** Lunations within a window. */
export interface LunationCalendar {
  start: string;
  end: string;
  lunations: Lunation[];
  ephemeris: EphemerisRecord;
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
  sky: (query: SkyQuery = {}) => authenticatedJson<SkySnapshot>(skyPath(query)),
  natal: (request: NatalRequest) =>
    authenticatedJson<SkySnapshot>("/api/v1/cosmic/natal", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  transits: (natalMoment: string, transitMoment: string, orbFactor = 1) =>
    authenticatedJson<TransitsResult>("/api/v1/cosmic/natal/transits", {
      method: "POST",
      body: JSON.stringify({
        natal_moment: natalMoment,
        transit_moment: transitMoment,
        orb_factor: orbFactor,
      }),
    }),
  lunations: (start: string, days: number) =>
    authenticatedJson<LunationCalendar>(
      `/api/v1/cosmic/lunations?${new URLSearchParams({ start, days: String(days) })}`,
    ),
};
