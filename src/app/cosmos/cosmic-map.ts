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
export const COSMIC_VIEWS = ["sky", "natal", "moon", "deep-sky"] as const;
/** One observatory view. */
export type CosmicView = (typeof COSMIC_VIEWS)[number];

/** Validated state persisted in a shareable COSMIC URL. */
export interface CosmicViewState {
  view: CosmicView;
  body: string | null;
  bodyType: string;
  date: string;
  latitude: number;
  longitude: number;
  rotation: number;
  layers: CosmicDataLayer[];
}

/** Cartesian point inside the 640 by 640 ecliptic-wheel view box. */
export interface ProjectedPoint {
  x: number;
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
  return {
    view,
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
