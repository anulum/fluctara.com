// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Instrument-measured display profiles the calibration passport can link
import { authenticatedJson } from "./api";
import type { DisplayComponent } from "./calibration-passport-contracts";

const PATH = "/api/v1/capabilities/visual-calibrations";
const IDENTIFIER = /^[a-z0-9][a-z0-9._:/+-]{0,95}$/;
const DIGEST = /^[0-9a-f]{64}$/;

/** One display profile the account owns, reduced to what the passport link needs. */
export interface DisplayProfileOption {
  /** Profile identifier, as the passport stores it. */ profileId: string;
  /** Content digest of the profile revision. */ profileSha256: string;
  /** Display the profile was measured on. */ displayId: string;
  /** Instrument that measured it. */ instrumentId: string;
  /** Measurement instant (ISO 8601 with offset). */ measuredAt: string;
  /** Expiry instant (ISO 8601 with offset). */ expiresAt: string;
}

function object(value: unknown, what: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`Invalid ${what}`);
  return value as Record<string, unknown>;
}

function label(value: unknown, what: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 200) throw new Error(`Invalid ${what}`);
  return value;
}

function instant(value: unknown, what: string): string {
  if (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/.test(value) || !Number.isFinite(Date.parse(value))) {
    throw new Error(`Invalid ${what} time`);
  }
  return value;
}

/** Validate the caller's display profiles; one malformed entry refuses the whole answer. */
export function parseDisplayProfiles(value: unknown): DisplayProfileOption[] {
  if (!Array.isArray(value)) throw new Error("Invalid display profile list");
  return value.map((entry) => {
    const row = object(entry, "display profile");
    const input = object(row.input, "display profile input");
    const profileId = input.profile_id;
    if (typeof profileId !== "string" || !IDENTIFIER.test(profileId)) throw new Error("Invalid display profile id");
    const digest = row.profile_sha256;
    if (typeof digest !== "string" || !DIGEST.test(digest)) throw new Error("Invalid display profile digest");
    return {
      profileId,
      profileSha256: digest,
      displayId: label(input.display_id, "display"),
      instrumentId: label(input.instrument_id, "instrument"),
      measuredAt: instant(input.measured_at, "measurement"),
      expiresAt: instant(input.expires_at, "expiry"),
    };
  });
}

/** Whether a profile has expired at ``now`` (milliseconds since the epoch). */
export function profileExpired(option: DisplayProfileOption, now: number): boolean {
  return Date.parse(option.expiresAt) <= now;
}

/** The passport component linking ``option``; the source names the exact profile revision. */
export function displayLink(option: DisplayProfileOption): DisplayComponent {
  return {
    measured_at: option.measuredAt,
    source_record_id: `visual.sha256:${option.profileSha256}`,
    visual_calibration_profile_id: option.profileId,
    provenance: "instrument_measured",
  };
}

/** Read access to the caller's display profiles. */
export const calibrationDisplaysApi = {
  /** List the caller's display profiles, validated. */
  async list(signal: AbortSignal): Promise<DisplayProfileOption[]> {
    return parseDisplayProfiles(await authenticatedJson<unknown>(PATH, { signal }));
  },
};
