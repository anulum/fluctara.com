// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li

import type {
  AudioRouteAssessment,
  ClosedLoopWorkletMode,
  ClosedLoopWorkletTelemetry,
  WorkletTrustFault,
} from "@/lib/closedloop-worklet-engine";
import type { PreflightAssessment } from "@/lib/session-projection";

/** Supported closed-loop execution engines displayed in the cockpit summary. */
export type ClosedLoopEngineChoice = "server_macro" | ClosedLoopWorkletMode;

/** Derive the authoritative session readiness label purely from the preflight verdict. */
export function sessionReadinessLabel(
  preflight: PreflightAssessment,
  loading: boolean,
): string {
  if (loading) return "Checking setup…";
  switch (preflight.kind) {
    case "healthy":
      return "Approved";
    case "degraded":
      return "Approved (limited)";
    case "unsafe":
      return "Blocked";
    case "disconnected":
      return "Disconnected";
    case "unqualified":
      return "Not qualified";
    case "unavailable":
      return "Stale or unavailable";
    case "no_device":
      return "No device";
  }
}

/** Derive authoritative closed-loop route eligibility separately from raw sensor trust. */
export function closedLoopRouteEligibilityLabel(params: {
  running: boolean;
  engineChoice: ClosedLoopEngineChoice;
  error: string | null;
  workletTelemetry: ClosedLoopWorkletTelemetry | null;
  routeAssessment: AudioRouteAssessment | null;
}): string {
  const { running, engineChoice, error, workletTelemetry, routeAssessment } = params;
  if (!running) return "Standby";
  if (engineChoice === "server_macro") {
    return error ? "Transport interrupted" : "Server macro active";
  }
  if (!workletTelemetry) return "Starting…";
  if (workletTelemetry.routeRefusal !== "none") {
    return `Refused (${workletTelemetry.routeRefusal.replaceAll("_", " ")})`;
  }
  if (
    engineChoice !== "rsa_baroreflex" &&
    routeAssessment !== null &&
    !routeAssessment.tier1Admissible
  ) {
    return "Refused (route ineligible)";
  }
  return "Admitted";
}

/** Derive authoritative closed-loop sensor trust-gate status without masking hold/off states. */
export function closedLoopTrustGateLabel(params: {
  running: boolean;
  engineChoice: ClosedLoopEngineChoice;
  error: string | null;
  trustFault: WorkletTrustFault | null;
  workletTelemetry: ClosedLoopWorkletTelemetry | null;
}): string {
  const { running, engineChoice, error, trustFault, workletTelemetry } = params;
  if (!running) return "Not running";
  if (trustFault) return "Latched off (overflow)";
  if (engineChoice === "server_macro") {
    return error ? "Transport interrupted" : "Macro rules only";
  }
  if (!workletTelemetry) return "Starting…";
  if (workletTelemetry.trustState === "admit") return "Admit";
  if (workletTelemetry.trustState === "hold") return "Hold (safety gate)";
  return "Latched off";
}
