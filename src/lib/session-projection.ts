// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure session preflight and playback projections.
import type { CapabilityDescriptor, ConstraintCandidateSummary, QualificationClaim, PersonalConstraintResult, SovereigntySnapshot, ReadinessInputs, Protocol, ProtocolPhase } from "./api";

/** Two display labels from the request. Raw observations stay outside the delivery record. */
export interface RequestEvidence {
  /** Quality of the sensor reading, or `Unavailable` or `Expired`. */
  readonly sensorConfidence: string;
  /** Status of the device qualification, or `Unavailable`. */
  readonly qualification: string;
}

function sensorConfidence(readiness: ReadinessInputs | null): string {
  const field = readiness?.fields.find((item) => item.field_id === "CTX-SENSOR-QUALITY");
  if (!readiness || !field) return "Unavailable";
  if (readiness.expired_field_ids.includes(field.field_id)) return "Expired";
  if (field.state !== "value") return "Unavailable";
  return field.quality.replaceAll("_", " ");
}

/** Describe the local preflight at request time, independently of later catalogue changes. */
export function summariseRequestEvidence(
  readiness: ReadinessInputs | null,
  qualification: QualificationClaim | null,
): RequestEvidence {
  return {
    sensorConfidence: sensorConfidence(readiness),
    qualification: qualification?.status.replaceAll("_", " ") ?? "Unavailable",
  };
}

/** Authorities that still belong to a compiled setup. */
export interface CompiledAuthorities {
  /** Whether the selected candidate is the one that compiled. */
  hasCandidate: boolean;
  /** Descriptor of its device, or `null` for another candidate. */
  capability: CapabilityDescriptor | null;
  /** Qualification of its device, or `null` for another candidate. */
  qualification: QualificationClaim | null;
}

/**
 * Restore a recorded setup only when the selected candidate is still the one that compiled.
 * The visual runtime separately checks the exact descriptor, claim versions and calibration.
 */
export function compiledAuthorities(
  compiled: Pick<PersonalConstraintResult, "selected_candidate_id">,
  candidate: ConstraintCandidateSummary | null,
  capability: CapabilityDescriptor | null,
  qualification: QualificationClaim | null,
): CompiledAuthorities {
  const hasCandidate = candidate?.candidate_id === compiled.selected_candidate_id;
  return {
    hasCandidate,
    capability: hasCandidate ? capability : null,
    qualification: hasCandidate ? qualification : null,
  };
}

/** Conservative user-facing state derived from all live preflight authorities. */
export type PreflightKind =
  | "healthy"
  | "degraded"
  | "disconnected"
  | "unsafe"
  | "unqualified"
  | "unavailable"
  | "no_device";

/** Display text and compile authority for one exact preflight projection. */
export interface PreflightAssessment {
  kind: PreflightKind;
  title: string;
  detail: string;
  canCompile: boolean;
}

interface PreflightEvidence {
  candidate: ConstraintCandidateSummary | null;
  capability: CapabilityDescriptor | null;
  qualification: QualificationClaim | null;
  sovereignty: SovereigntySnapshot | null;
  readiness: ReadinessInputs | null;
  now?: number;
}

/** Match the live context and its revision before using any of its observations. */
function currentReadiness(
  readiness: ReadinessInputs,
  context: NonNullable<SovereigntySnapshot["context_profile"]>,
  now: number,
): boolean {
  // Missing and expired lists include optional observations that have already left
  // the snapshot. Only a field still offered as live can contradict those lists.
  return (
    readiness.context_id === context.context_id &&
    readiness.revision === context.current_revision &&
    readiness.state !== "insufficient" &&
    readiness.fields.every(
      (field) =>
        !readiness.missing_field_ids.includes(field.field_id) &&
        !readiness.expired_field_ids.includes(field.field_id) &&
        Date.parse(field.expires_at) > now,
    )
  );
}

/** Keep explicit stop signals authoritative if the summary and its inputs disagree. */
function stopRequested(readiness: ReadinessInputs): boolean {
  return (
    readiness.state === "blocked" ||
    readiness.user_stop_active ||
    readiness.contraindication_refs.length > 0 ||
    readiness.fields.some(
      ({ field_id, value }) =>
        field_id === "CTX-SELF-REPORT" && (value === "not_ready" || value === "prefer_rest"),
    )
  );
}

/** Collapse live authorities into one conservative, user-facing preflight state. */
export function assessPreflight({
  candidate,
  capability,
  qualification,
  sovereignty,
  readiness,
  now = Date.now(),
}: PreflightEvidence): PreflightAssessment {
  if (!candidate) {
    return {
      kind: "no_device",
      title: "No compiled setup available",
      detail: "Use no-device mode below while an approved setup is registered.",
      canCompile: false,
    };
  }
  if (!sovereignty?.body_and_sensory_profile || !sovereignty.context_profile || !readiness) {
    return {
      kind: "unavailable",
      title: "Live setup data unavailable",
      detail: "A current profile and short-lived context check are required before compiling.",
      canCompile: false,
    };
  }
  if (!currentReadiness(readiness, sovereignty.context_profile, now)) {
    return {
      kind: "unavailable",
      title: "Live setup data is stale or incomplete",
      detail: "Refresh the context check. Stale readings are never shown as live.",
      canCompile: false,
    };
  }
  if (stopRequested(readiness)) {
    return {
      kind: "unsafe",
      title: "Do not start this setup",
      detail: "A stop, contraindication, or not-ready response is active.",
      canCompile: false,
    };
  }
  if (!capability) {
    return {
      kind: "no_device",
      title: "Device not found",
      detail: "The registered setup is not connected. No-device mode remains available.",
      canCompile: false,
    };
  }
  if (
    !qualification ||
    (qualification.expires_at !== null && !(Date.parse(qualification.expires_at) > now))
  ) {
    return {
      kind: "unqualified",
      title: "Setup is not qualified",
      detail: "This exact device and programme combination cannot be used.",
      canCompile: false,
    };
  }
  if (!new Set(["qualified", "limited"]).has(qualification.status)) {
    return {
      kind: "unqualified",
      title: "Setup is not qualified",
      detail: `Qualification is ${qualification.status.replaceAll("_", " ")}.`,
      canCompile: false,
    };
  }
  if (
    capability.state === "disconnected" ||
    capability.state === "permission_lost" ||
    capability.state === "firmware_drift" ||
    capability.state === "unavailable"
  ) {
    return {
      kind: "disconnected",
      title: "Device is not ready",
      detail: `Device state is ${capability.state.replaceAll("_", " ")}.`,
      canCompile: false,
    };
  }
  if (
    capability.state === "degraded" ||
    readiness.state === "caution" ||
    qualification.status === "limited"
  ) {
    return {
      kind: "degraded",
      title: "Ready with limits",
      detail: "Compilation will stay inside the available route and declared limits.",
      canCompile: true,
    };
  }
  return {
    kind: "healthy",
    title: "Ready to compile",
    detail: "Profile, live context, device capability, and qualification are current.",
    canCompile: true,
  };
}

/** Per-phase length once the protocol is scaled into the chosen session length. */
export function scaledPhaseMinutes(
  phase: ProtocolPhase,
  protocol: Protocol,
  sessionMinutes: number,
): number {
  if (protocol.total_duration_minutes <= 0) return 0;
  return (phase.duration_minutes / protocol.total_duration_minutes) * sessionMinutes;
}

/** Format a number of seconds as m:ss for the playback clock. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Index of the phase playing at `elapsedSeconds` for a protocol scaled into
 * `sessionMinutes`. Phases run back to back; the result is clamped to the last
 * phase once playback passes the final boundary. Returns -1 for a protocol with
 * no phases.
 */
export function activePhaseIndex(
  protocol: Protocol,
  sessionMinutes: number,
  elapsedSeconds: number,
): number {
  if (protocol.phases.length === 0) return -1;
  let boundary = 0;
  for (let i = 0; i < protocol.phases.length; i += 1) {
    boundary += scaledPhaseMinutes(protocol.phases[i], protocol, sessionMinutes) * 60;
    if (elapsedSeconds < boundary) return i;
  }
  return protocol.phases.length - 1;
}

/** Fixed time-compressed session lengths offered beside the natural length, in minutes. */
export const SESSION_LENGTHS = [2, 5, 10] as const;

/** Length preselected when a session screen first opens, in minutes. */
export const DEFAULT_LENGTH = 5;

/** A chosen session length: compressed minutes, or the protocol's natural length. */
export type SessionLength = number | "full";

/**
 * Resolve a chosen length to the minutes a protocol will actually render.
 *
 * @param protocol Protocol whose natural length applies when nothing is compressed.
 * @param length Chosen length in minutes, or `"full"` for the natural length.
 * @returns Duration in minutes to request from the render engine.
 */
export function sessionMinutes(protocol: Protocol, length: SessionLength): number {
  return length === "full" ? protocol.total_duration_minutes : length;
}

/**
 * Pick the phase that best represents a protocol's intent: its longest phase.
 *
 * Ties resolve to the earlier phase, so the choice is stable across renders.
 *
 * @param protocol Protocol to summarise.
 * @returns The longest phase, or null when the protocol declares no phases.
 */
export function targetPhase(protocol: Protocol): ProtocolPhase | null {
  if (protocol.phases.length === 0) return null;
  return protocol.phases.reduce((a, b) => (b.duration_minutes > a.duration_minutes ? b : a));
}

/**
 * Format a duration in minutes for display beside a phase or protocol.
 *
 * Durations under a minute read in seconds; whole minutes carry no decimal.
 *
 * @param minutes Duration in minutes.
 * @returns A short human-readable duration such as `"45 s"`, `"5 min"` or `"2.5 min"`.
 */
export function fmtMinutes(minutes: number): string {
  if (minutes < 1) return `${Math.round(minutes * 60)} s`;
  return `${minutes % 1 === 0 ? minutes : minutes.toFixed(1)} min`;
}
