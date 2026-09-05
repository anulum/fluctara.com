// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure session preflight and playback projections.
import type { CapabilityDescriptor, ConstraintCandidateSummary, QualificationClaim, SovereigntySnapshot, ReadinessInputs, Protocol, ProtocolPhase } from "./api";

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
  const context = sovereignty.context_profile;
  const expired = readiness.fields.some((field) => Date.parse(field.expires_at) <= now);
  if (
    readiness.revision !== context.current_revision ||
    expired ||
    readiness.state === "insufficient"
  ) {
    return {
      kind: "unavailable",
      title: "Live setup data is stale or incomplete",
      detail: "Refresh the context check. Stale readings are never shown as live.",
      canCompile: false,
    };
  }
  if (readiness.state === "blocked") {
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
    (qualification.expires_at && Date.parse(qualification.expires_at) <= now)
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

