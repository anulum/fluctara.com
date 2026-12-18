// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: setup qualification claims

/**
 * Types and the client method for `/api/v1/qualification`: the latest version of one
 * owner-scoped qualification claim for an exact hardware, software, site, protocol and
 * signal or output tuple.
 *
 * @module
 */
import { request } from "./transport";

/** The exact setup tuple a qualification covers. */
export interface QualificationTarget {
  /** The qualified device. */
  device_id: string;
  /** Sites covered, unique and in ascending order. */
  site_ids: string[];
  /** The protocol qualified. */
  protocol_id: string;
  /** Version of that protocol. */
  protocol_version: string;
  /** Measures qualified, unique and in ascending order; with the actuators, at least one in all. */
  measure_ids: string[];
  /** Actuators qualified, unique and in ascending order. */
  actuator_ids: string[];
}

/** Latest evidence-backed qualification for one exact setup tuple. */
export interface QualificationClaim {
  /** Qualification identifier. */
  qualification_id: string;
  /** Version of the claim, from 1; each version is immutable. */
  version: number;
  /** Lifecycle status of the claim. */
  status:
    | "draft"
    | "under_review"
    | "qualified"
    | "limited"
    | "suspended"
    | "rejected"
    | "revoked"
    | "expired";
  /** Stated limits of the qualification. */
  limitations: string[];
  /** When the claim expires, as an ISO 8601 timestamp, or `null`. */
  expires_at: string | null;
  /** The setup tuple the claim covers. */
  target: QualificationTarget;
}

/** Client methods for the qualification route, merged into the shared `api` object. */
export const qualificationApi = {
  /** The latest version of one of the caller's qualification claims. */
  qualification: (qualificationId: string) =>
    request<QualificationClaim>(
      `/api/v1/qualification/claims/${encodeURIComponent(qualificationId)}`,
      {},
      true,
    ),
};
