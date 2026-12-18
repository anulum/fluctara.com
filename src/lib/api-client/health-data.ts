// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: the health tracker's observations, consents and trends

/**
 * Types and client methods for `/api/v1/health-data`: the observation type catalogue, the
 * caller's retained observations, self-reported entries, the local-day tracker view, per-type
 * trends, and the consents that permit imports from other sources. Recording refuses until the
 * caller has allowed the `PUR-BIOMETRIC` purpose.
 *
 * @module
 */
import { request } from "./transport";

/** One kind of thing the tracker records, with what a caller needs to send one. */
export interface ObservationType {
  /** Stable identifier accepted by observation routes. */
  type: string;
  /** Label shown when choosing a measurement. */
  name: string;
  /** Whether entries represent a scalar, interval or occurrence. */
  kind: "measure" | "interval" | "event";
  /** Unit displayed alongside a value; empty where no value applies. */
  unit: string;
  /** Lowest permitted value, or no lower bound. */
  minimum: number | null;
  /** Highest permitted value, or no upper bound. */
  maximum: number | null;
  /** How the trend reader interprets a change in this measurement. */
  direction: "higher_is_better" | "lower_is_better" | "neutral";
}

/** One recorded observation, with where it came from and what permits keeping it. */
export interface Observation {
  /** Identifier used for this entry's read and deletion operations. */
  id: string;
  /** Observation type from the server catalogue. */
  type: string;
  /** Shape of the recorded observation. */
  kind: "measure" | "interval" | "event";
  /** Unit associated with the recorded value. */
  unit: string;
  /** Measured or reported value, if this kind carries one. */
  value: number | null;
  /** Start instant supplied or recorded for the observation. */
  started_at: string;
  /** End instant of an interval, otherwise null. */
  ended_at: string | null;
  /** Instant at which the server retained this entry. */
  recorded_at: string;
  /** Origin class, not a claim that self-reported data was device-measured. */
  provenance: "self_report" | "device" | "connected_app" | "session";
  /** Source label supplied by the retaining service. */
  source: string;
  /** Consent authorising a source import, where applicable. */
  consent_id: string | null;
  /** Basis under which the entry is retained. */
  consent_basis: string;
  /** Account-supplied note or an empty string. */
  note: string;
  /** Present when the entry belongs to another record, such as the mood journal. */
  projected_from?: {
    /** Owning record family. */
    record: string;
    /** Identifier in that record family. */
    entry_id: string;
    /** Navigation path to the owning record. */
    route: string;
  };
}

/** The caller's observations of today, in the time zone they named. */
export interface TrackerDay {
  /** IANA zone used to determine the local-day boundaries. */
  time_zone: string;
  /** Inclusive start instant of the requested local day. */
  day_start: string;
  /** End instant bounding the requested local day. */
  day_end: string;
  /** Number of entries in this response. */
  count: number;
  /** Entries grouped by observation type. */
  by_type: Record<string, Observation[]>;
}

/** How one observation type has moved over the caller's own records. */
export interface ObservationTrend {
  /** Observation type used to produce this trend. */
  type: string;
  /** Unit used for displayed values of that type. */
  unit: string;
  /** Direction in which a change is considered favourable, if any. */
  direction: "higher_is_better" | "lower_is_better" | "neutral";
  /** Server-assigned movement category; not a causal inference. */
  trend: string;
  /** Relative change where the server has sufficient records. */
  change_pct: number | null;
  /** Number of account entries examined for this trend. */
  sample_size: number;
  /** How many of the sampled entries came from a record the tracker does not own. */
  projected_entries?: number;
  /** Server explanation of the trend calculation basis. */
  basis: string;
}

/** A consent to import observations from one source. */
export interface HealthDataConsent {
  /** Identifier used for withdrawal. */
  id: string;
  /** Source whose future imports this consent permits. */
  source: string;
  /** Observation classes covered by this consent. */
  scope: string[];
  /** Instant the account granted the consent. */
  granted_at: string;
  /** Withdrawal instant, or null while active. */
  revoked_at: string | null;
  /** Account-visible explanation attached to the consent. */
  note: string;
}

/** The observation type catalogue. */
export interface ObservationTypeCatalogue {
  /** Observation types available to this caller. */
  types: ObservationType[];
  /** Server limits for recording and reading observations. */
  limits: Record<string, number>;
}

/** The caller's retained observations. */
export interface ObservationList {
  /** Retained observations returned to the account. */
  observations: Observation[];
  /** Number of observations in this response. */
  count: number;
}

/** The caller's import consents. */
export interface HealthConsentList {
  /** Import-consent records visible to the account. */
  consents: HealthDataConsent[];
  /** Number of consent records in this response. */
  count: number;
}

/** The outcome of withdrawing an import consent. */
export interface HealthConsentWithdrawal {
  /** Consent after withdrawal. */
  consent: HealthDataConsent;
  /** Whether the service stopped future imports under this consent. */
  imports_stopped: boolean;
  /** Earlier retained observations not erased by withdrawal. */
  existing_observations_kept: number;
  /** Account route for requesting erasure of earlier observations. */
  erasure_route: string;
}

/** One observation the account holder enters themselves. */
export interface SelfReportBody {
  /** Observation type identifier from the catalogue. */
  type: string;
  /** ISO 8601 instant at which the observation started or occurred. */
  started_at: string;
  /** Measured or reported value for kinds that carry one, checked against the type's bounds. */
  value?: number | null;
  /** ISO 8601 end instant of an interval observation. */
  ended_at?: string | null;
  /** Optional free-text note. */
  note?: string;
}

/** The outcome of deleting an observation. */
export interface ObservationDeletion {
  /** Whether this observation was removed. */
  deleted: boolean;
  /** Identifier of the observation targeted by this operation. */
  observation_id: string;
}

/** Client methods for the health tracker routes, merged into the shared `api` object. */
export const healthDataApi = {
  /** Every observation type the tracker records, with its unit, bounds and direction. */
  observationTypes: () =>
    request<ObservationTypeCatalogue>(
      "/api/v1/health-data/types",
      {},
      true,
    ),

  /** Read only the signed-in account's retained health observations. */
  healthObservations: () =>
    request<ObservationList>(
      "/api/v1/health-data/observations?limit=100", {}, true,
    ),

  /** Read the signed-in account's explicit import-consent records. */
  healthConsents: () =>
    request<HealthConsentList>(
      "/api/v1/health-data/consents", {}, true,
    ),

  /** Stop future imports under one account-owned consent. */
  withdrawHealthConsent: (id: string) =>
    request<HealthConsentWithdrawal>(
      `/api/v1/health-data/consents/${encodeURIComponent(id)}`,
      { method: "DELETE" }, true,
    ),

  /** Record one observation the account holder entered themselves. */
  recordObservation: (body: SelfReportBody) =>
    request<Observation>(
      "/api/v1/health-data/observations",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** The caller's observations of today, in the IANA time zone they name. */
  trackerToday: (timeZone: string) =>
    request<TrackerDay>(
      `/api/v1/health-data/today?time_zone=${encodeURIComponent(timeZone)}`,
      {},
      true,
    ),

  /** How one observation type has moved over the caller's own records. */
  observationTrend: (type: string) =>
    request<ObservationTrend>(
      `/api/v1/health-data/trends/${encodeURIComponent(type)}`,
      {},
      true,
    ),

  /** Delete one of the caller's observations. */
  deleteObservation: (id: string) =>
    request<ObservationDeletion>(
      `/api/v1/health-data/observations/${encodeURIComponent(id)}`,
      { method: "DELETE" },
      true,
    ),
};
