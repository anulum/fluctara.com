// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the COSMIC catalogue and its provenance records

/**
 * Types and client methods for the extended cosmic catalogue under `/api/v1/cosmic/catalogue`:
 * catalogue bodies with computed ecliptic positions, zodiac binning, pulsar timing, catalogue
 * statistics, the Sun's galactic position, and the versioned provenance sources and records
 * that keep astronomical data apart from interpretive layers.
 *
 * @module
 */
import { request } from "./transport";

/** Equatorial (RA/dec) coordinates of a catalogued cosmic body at the J2000.0 epoch. */
export interface CosmicEquatorial {
  /** Right ascension in hours, 0 to below 24. */
  ra_hours: number;
  /** The same right ascension in degrees (hours × 15). */
  ra_degrees: number;
  /** Declination in degrees, −90 to 90. */
  dec_degrees: number;
}

/**
 * One body from the extended cosmic catalogue. The ecliptic longitude, zodiac
 * sign and degree-in-sign are computed by the backend from the J2000 equatorial
 * coordinates (the Rust-accelerated transform), not tabulated constants.
 */
export interface CosmicBody {
  /** Stable lower-case identifier used for catalogue lookup. */
  key: string;
  /** Human-readable name, typically with the catalogue designation. */
  name: string;
  /**
   * Physical classification: `star`, `star_cluster`, `galaxy`, `galactic_feature`,
   * `supercluster`, `pulsar`, `nebula` or `black_hole`.
   */
  type: string;
  /**
   * Structural scale: `stellar`, `cluster`, `galactic`, `local_group`, `supercluster` or
   * `cosmic`.
   */
  scale: string;
  /** Right ascension and declination at J2000.0. */
  equatorial: CosmicEquatorial;
  /** Ecliptic longitude in degrees, computed from the equatorial coordinates (4 decimals). */
  ecliptic_longitude: number;
  /** Ecliptic latitude in degrees, computed from the equatorial coordinates (4 decimals). */
  ecliptic_latitude: number;
  /** Zodiac sign containing the computed ecliptic longitude. */
  zodiac_sign: string;
  /** Degrees from the start of that sign, 0 to below 30 (4 decimals). */
  degree_in_sign: number;
  /** Distance in light years, or `null` when unknown. */
  distance_ly: number | null;
  /** Apparent visual magnitude, or `null` when unknown. */
  magnitude: number | null;
  /**
   * Legacy experimental audio-design value assigned to the body, in hertz; not a measured
   * emission or a validated effect. Deprecated: read the body's `speculative_mapping` record.
   */
  frequency_hz: number | null;
  /** Short prose description. */
  description: string;
  /**
   * Free-form attributes such as the zodiac tradition or royal-star flags. Deprecated mixed
   * field: read the typed provenance records.
   */
  properties: Record<string, unknown>;
  /** Identifier of this body's provenance record in each evidence layer that has one. */
  provenance_record_refs?: Partial<Record<CosmicDataLayer, string>>;
  /** Deprecation notes for the mixed fields above, keyed by field name. */
  legacy_mixed_fields?: Record<string, string>;
}

/** Bodies returned by a catalogue listing. */
export interface CosmicBodyList {
  /** Number of bodies after the type and scale filters. */
  count: number;
  /** The matching bodies. */
  bodies: CosmicBody[];
  /**
   * Experimental notice: positions are astronomy, while signs and their meanings are cultural
   * tradition and must not inform clinical decisions.
   */
  disclaimer: string;
}

/** Evidence classes that may be selected independently in the COSMIC observatory. */
export type CosmicDataLayer =
  | "measured_astronomy"
  | "space_weather_measurement"
  | "astronomical_catalogue"
  | "computed_ephemeris"
  | "user_annotation"
  | "synthetic"
  | "cultural_interpretation"
  | "speculative_hypothesis"
  | "speculative_mapping";

/** Custody metadata for a versioned COSMIC data source. */
export interface CosmicSource {
  /** Schema identifier of this source declaration. */
  schema_id: "fluctara.cosmic-source.v1";
  /** Stable source identifier (lower-case letters, digits and `._:-`). */
  source_id: string;
  /** Evidence layer the source feeds; each layer admits exactly one source kind. */
  layer: CosmicDataLayer;
  /**
   * How the data originates: `observatory`, `space_weather_provider`, `catalogue`,
   * `ephemeris`, `user`, `simulator`, `cultural_compilation` or `speculative_design`.
   */
  kind: string;
  /** Human-readable source name. */
  label: string;
  /** Version of the source data. */
  version: string;
  /** Where the data can be obtained, or `null` when there is no public location. */
  source_uri: string | null;
  /** Licence under which the data is used. */
  licence: string;
  /** Attribution the licence requires. */
  attribution: string;
  /**
   * How far the lineage has been resolved: `verified` independently, `declared` by the
   * source, or `unverified`.
   */
  provenance_status: "verified" | "declared" | "unverified";
  /** When the data was retrieved, as an ISO 8601 UTC timestamp, or `null`. */
  retrieved_at: string | null;
  /** Whether the data is served from a bundled offline snapshot. */
  offline_snapshot: boolean;
  /** Further custody notes, or `null`. */
  notes: string | null;
}

/** Geodetic location of the observer behind a topocentric coordinate. */
export interface CosmicObserver {
  /** Geodetic latitude in degrees, −90 to 90. */
  latitude_degrees: number;
  /** Geodetic longitude in degrees, −180 to 180. */
  longitude_degrees: number;
  /** Elevation above sea level in metres. */
  elevation_metres: number;
}

/** Frame-qualified angular value returned by a COSMIC provenance record. */
export interface CosmicCoordinate {
  /**
   * Reference frame, for example `fk5_j2000`, `icrs`, `mean_ecliptic_j2000`, `galactic_iau1958`
   * or `topocentric_apparent`.
   */
  frame: string;
  /**
   * Axes present: `equatorial` (right ascension and declination), `longitude_latitude`, or
   * `ecliptic_longitude` (longitude only, in an apparent geocentric frame).
   */
  kind: "equatorial" | "longitude_latitude" | "ecliptic_longitude";
  /** Epoch of the coordinate, for example `J2000.0`. */
  epoch: string;
  /** Right ascension in hours for equatorial coordinates, otherwise `null`. */
  right_ascension_hours: number | null;
  /** Declination in degrees for equatorial coordinates, otherwise `null`. */
  declination_degrees: number | null;
  /** Longitude in degrees, 0 to below 360, for the longitude kinds, otherwise `null`. */
  longitude_degrees: number | null;
  /** Latitude in degrees for `longitude_latitude` coordinates, otherwise `null`. */
  latitude_degrees: number | null;
  /** Observer location, present exactly for topocentric coordinates. */
  observer: CosmicObserver | null;
  /** Whether a numeric uncertainty is `known`, `unknown` or `not_applicable`. */
  uncertainty_status: "known" | "unknown" | "not_applicable";
  /** Uncertainty in arcseconds, present exactly when the status is `known`. */
  uncertainty_arcsec: number | null;
}

/** Freshness and fallback state attached to every COSMIC record. */
export interface CosmicFreshness {
  /** When the record was generated, as an ISO 8601 UTC timestamp. */
  generated_at: string;
  /** Until when the record may be used, or `null` when it does not expire. */
  valid_until: string | null;
  /**
   * Cache state declared by the source adapter: `immutable_snapshot`, `fresh` (then
   * `valid_until` is set) or `stale`.
   */
  cache_status: "immutable_snapshot" | "fresh" | "stale";
  /** Whether the record is live, cached for offline use, stale, unavailable or simulated. */
  availability: "available" | "cached_offline" | "stale" | "unavailable" | "simulated";
  /** Whether the record can be served without network access. */
  offline_available: boolean;
  /** Why the record has its availability; required when it is `unavailable`. */
  availability_reason: string | null;
  /** Whether a fallback source replaced the primary one. */
  fallback_used: boolean;
  /** Why the fallback was used, present exactly when `fallback_used` is true. */
  fallback_reason: string | null;
}

/** Time context of a COSMIC record. */
export interface CosmicTime {
  /** Epoch the record refers to, for example `J2000.0`. */
  epoch: string;
  /** Time scale of the timestamps: `utc`, `tt`, `tdb` or `not_applicable`. */
  time_scale: string;
  /** When the datum was observed, as an ISO 8601 UTC timestamp, or `null`. */
  observed_at: string | null;
  /** Start of the validity window, or `null`. */
  valid_from: string | null;
  /** End of the validity window, or `null`. */
  valid_until: string | null;
}

/** One reproducible coordinate transformation in a record's lineage. */
export interface CosmicTransformation {
  /** Name of the transformation algorithm. */
  algorithm: string;
  /** Version of the algorithm. */
  version: string;
  /** Reference frame of the input coordinates. */
  input_frame: string;
  /** Reference frame of the output coordinates; always different from the input frame. */
  output_frame: string;
  /** Parameters the algorithm was run with. */
  parameters: Record<string, unknown>;
}

/** One versioned COSMIC record; physical and interpretive payloads are exclusive. */
export interface CosmicRecord {
  /** Schema identifier of this record. */
  schema_id: "fluctara.cosmic-record.v1";
  /** Stable record identifier. */
  record_id: string;
  /** Identifier of the catalogue subject the record describes. */
  subject_id: string;
  /** Evidence layer; it must match the layer of the record's source. */
  layer: CosmicDataLayer;
  /** Identifier of the source the record comes from. */
  source_id: string;
  /** Epoch, time scale and validity window. */
  time: CosmicTime;
  /** Coordinates of the subject; empty for interpretive layers. */
  coordinates: CosmicCoordinate[];
  /** Transformations that produced the coordinates; empty for interpretive layers. */
  transformations: CosmicTransformation[];
  /** Physical payload, present exactly for the physical layers. */
  astronomical_data: Record<string, unknown> | null;
  /** Interpretive payload, present exactly for the annotation, cultural and speculative layers. */
  interpretive_data: Record<string, unknown> | null;
  /** Freshness and fallback state. */
  freshness: CosmicFreshness;
  /** Prose statement of where the datum comes from and what it does not claim. */
  provenance_note: string;
}

/** Source declarations returned by the provenance listing. */
export interface CosmicSourceList {
  /** Number of sources after the layer filter. */
  count: number;
  /** The matching sources. */
  sources: CosmicSource[];
}

/** Records returned by the provenance listing. */
export interface CosmicRecordList {
  /** Number of records after the layer and subject filters. */
  count: number;
  /** The matching records. */
  records: CosmicRecord[];
}

/** One body as it appears binned under a zodiac sign. */
export interface ZodiacBody {
  /** Catalogue key of the body. */
  key: string;
  /** Human-readable name. */
  name: string;
  /** Physical classification, as in {@link CosmicBody.type}. */
  type: string;
  /** Degrees from the start of the sign, from the computed longitude (4 decimals). */
  degree: number;
  /** Apparent visual magnitude, or `null` when unknown. */
  magnitude: number | null;
}

/** Catalogue bodies binned by zodiac sign. */
export interface CosmicZodiac {
  /** Bodies under each sign, sorted by degree within the sign; every sign is present. */
  positions: Record<string, ZodiacBody[]>;
  /**
   * Experimental notice: positions are astronomy, while signs and their meanings are cultural
   * tradition and must not inform clinical decisions.
   */
  disclaimer: string;
}

/** Pulsar timing references inside the 0.5–100 Hz band. */
export interface CosmicMetronome {
  /**
   * Pulsar rotation harmonics k · f for k = 1 to 12 (the fundamental included) that fall
   * within 0.5–100 Hz, in hertz to 3 decimals, sorted and de-duplicated. Physical timing
   * references; no biological effect is implied.
   */
  frequencies: number[];
}

/** Catalogue counts by body type and structural scale. */
export interface CosmicStatistics {
  /** Number of bodies in the catalogue. */
  total_bodies: number;
  /** Body count per physical classification. */
  by_type: Record<string, number>;
  /** Body count per structural scale. */
  by_scale: Record<string, number>;
  /** Number of pulsars with rotation timing. */
  pulsars: number;
  /** Number of bodies that carry a legacy audio-design frequency. */
  frequency_mappings: number;
  /** Number of royal stars (Aldebaran, Regulus, Antares and Fomalhaut). */
  royal_stars: number;
}

/** The Sun's approximate position within the galaxy, from fixed reference values. */
export interface GalacticPosition {
  /** Distance from the galactic centre in light years. */
  distance_from_center_ly: number;
  /** Galactic longitude of the Sun in degrees. */
  galactic_longitude: number;
  /** Galactic latitude of the Sun in degrees. */
  galactic_latitude: number;
  /** Spiral arm the Sun lies in. */
  spiral_arm: string;
  /** The interstellar environment around the Sun. */
  local_environment: string;
  /** Orbital speed around the galactic centre in km/s. */
  velocity_around_center_kms: number;
  /** Time for one orbit of the galactic centre in millions of years. */
  orbital_period_my: number;
  /** The Sun's place in the supercluster structure. */
  position_in_supercluster: string;
  /** The structure the local group is moving towards. */
  movement_toward: string;
}

/** Client methods for the cosmic catalogue routes, merged into the shared `api` object. */
export const cosmicApi = {
  /**
   * The extended cosmic catalogue, optionally filtered by body type and/or
   * scale. Ecliptic positions are computed from each body's J2000 coordinates.
   */
  cosmicBodies: (bodyType?: string, scale?: string) => {
    const params = new URLSearchParams();
    if (bodyType) params.set("body_type", bodyType);
    if (scale) params.set("scale", scale);
    const query = params.toString();
    return request<CosmicBodyList>(
      `/api/v1/cosmic/catalogue/bodies${query ? `?${query}` : ""}`,
      {},
      true,
    );
  },

  /** A single catalogue body by key, with its computed ecliptic position. */
  cosmicBody: (key: string) =>
    request<CosmicBody>(
      `/api/v1/cosmic/catalogue/body/${encodeURIComponent(key)}`,
      {},
      true,
    ),

  /** Catalogue bodies binned by zodiac sign from their computed longitudes. */
  cosmicZodiac: () =>
    request<CosmicZodiac>(
      "/api/v1/cosmic/catalogue/zodiac",
      {},
      true,
    ),

  /** Pulsar rotation frequencies and harmonics inside the 0.5–100 Hz band. */
  cosmicMetronome: () =>
    request<CosmicMetronome>(
      "/api/v1/cosmic/catalogue/metronome",
      {},
      true,
    ),

  /** Catalogue counts by body type and structural scale. */
  cosmicStatistics: () =>
    request<CosmicStatistics>("/api/v1/cosmic/catalogue/statistics", {}, true),

  /** The Sun's approximate position within the galaxy. */
  cosmicGalacticPosition: () =>
    request<GalacticPosition>(
      "/api/v1/cosmic/catalogue/galactic-position",
      {},
      true,
    ),

  /** Versioned COSMIC source custody, licence, and availability declarations. */
  cosmicProvenanceSources: (layer?: CosmicDataLayer) => {
    const query = layer ? `?layer=${encodeURIComponent(layer)}` : "";
    return request<CosmicSourceList>(
      `/api/v1/cosmic/catalogue/provenance/sources${query}`,
      {},
      true,
    );
  },

  /** Typed COSMIC records, optionally filtered by evidence layer and subject. */
  cosmicProvenanceRecords: (layer?: CosmicDataLayer, subjectId?: string) => {
    const params = new URLSearchParams();
    if (layer) params.set("layer", layer);
    if (subjectId) params.set("subject_id", subjectId);
    const query = params.toString();
    return request<CosmicRecordList>(
      `/api/v1/cosmic/catalogue/provenance/records${query ? `?${query}` : ""}`,
      {},
      true,
    );
  },
};
