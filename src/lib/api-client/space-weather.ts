// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: measured space weather

/**
 * Types and the client method for `/api/v1/spaceweather`: the latest planetary Kp and solar
 * wind measured by NOAA SWPC, or the reason no measurement is available. The server keeps no
 * space-weather history and computes no correlation with account data.
 *
 * @module
 */
import { request } from "./transport";

/** Estimated planetary Kp measured by NOAA SWPC. */
export interface SpaceWeatherKp {
  /** Estimated Kp, 0–9. */
  value: number;
  /** UTC epoch seconds of the observation. */
  timestamp: number;
  /** NOAA geomagnetic storm level G1–G5, or `null` below Kp 5. */
  storm_level: string | null;
  /** NOAA product and field the value comes from. */
  product: string;
}

/** Solar wind from the spacecraft NOAA marks as operational. */
export interface SpaceWeatherSolarWind {
  /** Proton speed in km/s. */
  speed_km_s: number;
  /** Proton density per cm³. */
  density_cm3: number;
  /** Proton temperature in kelvin. */
  temperature_k: number;
  /** UTC epoch seconds of the observation. */
  timestamp: number;
  /** Spacecraft that measured it. */
  spacecraft: string;
}

/** Measured space weather, or the reason no measurement is available. */
export interface SpaceWeather {
  /** `noaa_swpc` for a measurement, `unavailable` otherwise. */
  data_source: "noaa_swpc" | "unavailable";
  /** The Kp measurement, or `null` without one. */
  kp: SpaceWeatherKp | null;
  /** The solar-wind measurement, or `null` without one. */
  solar_wind: SpaceWeatherSolarWind | null;
  /** `quiet`, `unsettled`, `active` or `storm`, or `null` without a measurement. */
  geomagnetic_activity: string | null;
  /** Why there is no measurement, or `null` when there is one. */
  unavailable_reason: string | null;
  /** Quantities the server does not measure, with the reason. */
  not_measured: Record<string, string>;
  /** What the values are and what they are not evidence of. */
  basis: string;
}

/** Client methods for the space-weather route, merged into the shared `api` object. */
export const spaceWeatherApi = {
  /** The latest measured Kp and solar wind from NOAA SWPC, or why there is no measurement. */
  spaceWeatherCurrent: () =>
    request<SpaceWeather>("/api/v1/spaceweather/current", {}, true),
};
