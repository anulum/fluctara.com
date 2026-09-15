// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure coordinate and URL-state helpers for the COSMIC observatory.

import type { CosmicDataLayer } from "@/lib/api";

/** Maximum interactive sky points rendered before users must narrow the view. */
export const COSMIC_BODY_RENDER_BUDGET = 256;
/** J2000 catalogue date used when a share link carries no valid exploration date. */
export const DEFAULT_COSMIC_DATE = "2000-01-01";
/** Evidence layers enabled in a new COSMIC view. */
export const DEFAULT_LAYERS: CosmicDataLayer[] = ["astronomical_catalogue"];

/** Observatory views, each a tab of the COSMIC page. */
export const COSMIC_VIEWS = ["sky", "natal", "moon", "learn", "deep-sky"] as const;
/** One observatory view. */
export type CosmicView = (typeof COSMIC_VIEWS)[number];

/** Validated state persisted in a shareable COSMIC URL. */
export interface CosmicViewState {
  /** Active observatory tab; `sky` when the link names none. */
  view: CosmicView;
  /** Learn entry id such as `sign:leo`, shown in the Learn view. */
  entry: string | null;
  /** Selected catalogue body name, or `null` for none. */
  body: string | null;
  /** Catalogue body-type filter; `all` for no filter. */
  bodyType: string;
  /** Exploration date `YYYY-MM-DD`; the J2000 date when the link has no valid one. */
  date: string;
  /** Observer latitude in degrees, −90 to 90. */
  latitude: number;
  /** Observer longitude in degrees, −180 to 180. */
  longitude: number;
  /** Wheel rotation in whole degrees, 0 to 359. */
  rotation: number;
  /** Evidence layers shown, without duplicates. */
  layers: CosmicDataLayer[];
}

/** Cartesian point inside the 640 by 640 ecliptic-wheel view box. */
export interface ProjectedPoint {
  /** Horizontal coordinate in the view box. */
  x: number;
  /** Vertical coordinate in the view box, downward. */
  y: number;
}

const KNOWN_LAYERS = new Set<CosmicDataLayer>([
  "measured_astronomy",
  "space_weather_measurement",
  "astronomical_catalogue",
  "computed_ephemeris",
  "user_annotation",
  "synthetic",
  "cultural_interpretation",
  "speculative_hypothesis",
  "speculative_mapping",
]);

function finiteBounded(value: string | null, fallback: number, min: number, max: number): number {
  const parsed = value === null ? Number.NaN : Number(value);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : fallback;
}

/** Project ecliptic longitude/latitude onto a north-polar equal-angle wheel. */
export function projectEcliptic(
  longitudeDegrees: number,
  latitudeDegrees: number,
  rotationDegrees = 0,
  radius = 272,
): ProjectedPoint {
  if (
    !Number.isFinite(longitudeDegrees) ||
    !Number.isFinite(latitudeDegrees) ||
    !Number.isFinite(rotationDegrees) ||
    latitudeDegrees < -90 ||
    latitudeDegrees > 90 ||
    radius <= 0
  ) {
    throw new RangeError("Cosmic projection requires finite canonical coordinates");
  }
  const longitude = ((longitudeDegrees + rotationDegrees) % 360 + 360) % 360;
  const angle = ((longitude - 90) * Math.PI) / 180;
  const radialDistance = ((90 - latitudeDegrees) / 180) * radius;
  return {
    x: 320 + Math.cos(angle) * radialDistance,
    y: 320 + Math.sin(angle) * radialDistance,
  };
}

/** Parse a bounded, forward-compatible COSMIC view state from URL parameters. */
export function parseCosmicViewState(params: URLSearchParams): CosmicViewState {
  const layers = (params.get("layers") ?? "")
    .split(",")
    .filter((layer): layer is CosmicDataLayer => KNOWN_LAYERS.has(layer as CosmicDataLayer));
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get("at") ?? "")
    ? (params.get("at") as string)
    : DEFAULT_COSMIC_DATE;
  const view = COSMIC_VIEWS.find((candidate) => candidate === params.get("view")) ?? "sky";
  const entry = params.get("entry") ?? "";
  return {
    view,
    entry: /^[a-z_]+:[a-z0-9_]+$/.test(entry) ? entry : null,
    body: params.get("body") || null,
    bodyType: params.get("type") || "all",
    date,
    latitude: finiteBounded(params.get("lat"), 0, -90, 90),
    longitude: finiteBounded(params.get("lon"), 0, -180, 180),
    rotation: finiteBounded(params.get("rotation"), 0, 0, 359),
    layers: layers.length > 0 ? [...new Set(layers)] : [...DEFAULT_LAYERS],
  };
}

/** Serialise COSMIC controls into a stable, shareable query string. */
export function serializeCosmicViewState(state: CosmicViewState): string {
  const params = new URLSearchParams();
  if (state.view !== "sky") params.set("view", state.view);
  if (state.entry) params.set("entry", state.entry);
  if (state.body) params.set("body", state.body);
  if (state.bodyType !== "all") params.set("type", state.bodyType);
  if (state.date !== DEFAULT_COSMIC_DATE) params.set("at", state.date);
  if (state.latitude !== 0) params.set("lat", String(state.latitude));
  if (state.longitude !== 0) params.set("lon", String(state.longitude));
  if (state.rotation !== 0) params.set("rotation", String(state.rotation));
  if (state.layers.join(",") !== DEFAULT_LAYERS.join(",")) {
    params.set("layers", state.layers.join(","));
  }
  return params.toString();
}

/**
 * Property keys that carry cultural or astrological annotation. They mirror the backend's
 * `_CULTURAL_PROPERTY_KEYS` and are shown only through the cultural interpretation layer.
 */
export const CULTURAL_PROPERTY_KEYS = new Set([
  "nature",
  "royal_star",
  "watcher",
  "zodiac_tradition",
  "name_meaning",
]);

const PROPERTY_LABELS: Record<string, { label: string; unit?: string }> = {
  mass_solar: { label: "Mass", unit: "solar masses" },
  approach_velocity_kms: { label: "Approach velocity", unit: "km/s" },
  velocity_towards_kms: { label: "Velocity towards it", unit: "km/s" },
  age_my: { label: "Age", unit: "million years" },
  period_ms: { label: "Rotation period", unit: "ms" },
  eclipse_period_days: { label: "Eclipse period", unit: "days" },
  dominant_galaxy: { label: "Dominant galaxy" },
  status: { label: "Status" },
  binary: { label: "Binary system" },
};

/** Catalogue distance in light years, e.g. `8.6 ly`, `26,000 ly`, `2.54 million ly`. */
export function formatDistance(lightYears: number | null): string {
  if (lightYears === null) return "Unknown";
  if (lightYears >= 1e9) return `${(lightYears / 1e9).toLocaleString("en", { maximumFractionDigits: 2 })} billion ly`;
  if (lightYears >= 1e6) return `${(lightYears / 1e6).toLocaleString("en", { maximumFractionDigits: 2 })} million ly`;
  return `${lightYears.toLocaleString("en", { maximumFractionDigits: 1 })} ly`;
}

/** Physical catalogue properties as labelled values, cultural annotations excluded. */
export function physicalFacts(properties: Record<string, unknown>): Array<{
  /** Property name, from the known labels or derived from the key. */
  label: string;
  /** Formatted value with its unit when known. */
  value: string;
}> {
  return Object.entries(properties)
    .filter(([key]) => !CULTURAL_PROPERTY_KEYS.has(key))
    .map(([key, value]) => {
      const known = PROPERTY_LABELS[key];
      const label = known?.label ?? key.replace(/_/g, " ").replace(/^./, (first) => first.toUpperCase());
      if (typeof value === "boolean") return { label, value: value ? "Yes" : "No" };
      if (typeof value === "number") {
        const number = value.toLocaleString("en", { maximumFractionDigits: 3 });
        return { label, value: known?.unit ? `${number} ${known.unit}` : number };
      }
      return { label, value: String(value) };
    });
}

