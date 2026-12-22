// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — labels of the session cockpit
import { describe, expect, it } from "vitest";
import { assessAudioRouteLatency, decodeClosedLoopTelemetry, type WorkletTrustFault } from "./closedloop-worklet-engine";
import { closedLoopRouteEligibilityLabel, closedLoopTrustGateLabel, sessionReadinessLabel } from "./cockpit-readiness";
import type { PreflightKind } from "./session-projection";

/** One worklet report as the audio engine writes it: mode, trust, tier and refusal are numbers. */
function report(trust: number, refusal = 0) {
  return decodeClosedLoopTelemetry([0, trust, 1, refusal, 0, 0, 0.9, 0.1, 0.8, 20, 2.67, 0, 0, 0.85, 128, 10]);
}
const [ADMIT, HOLD, OFF] = [0, 1, 2];
const measured = assessAudioRouteLatency({ sampleRateHz: 48_000, baseLatencyS: 0.005, outputLatencyS: 0.01, maxChannelCount: 2 });
const bluetooth = assessAudioRouteLatency({
  sampleRateHz: 48_000, baseLatencyS: 0.005, outputLatencyS: 0.01, maxChannelCount: 2, transportKind: "bluetooth_a2dp",
});
const overflow: WorkletTrustFault = { reason: "ring_overflow", droppedSlots: 1, totalDroppedSlots: 1 };

describe("session readiness", () => {
  const labels: Record<PreflightKind, string> = {
    healthy: "Approved", degraded: "Approved (limited)", unsafe: "Blocked", disconnected: "Disconnected",
    unqualified: "Not qualified", unavailable: "Stale or unavailable", no_device: "No device",
  };

  it.each(Object.entries(labels) as [PreflightKind, string][])("names the verdict %s", (kind, label) => {
    const verdict = { kind, title: "", detail: "", canCompile: false };
    expect(sessionReadinessLabel(verdict, false)).toBe(label);
    // A verdict that is still being read is never shown as an approval.
    expect(sessionReadinessLabel(verdict, true)).toBe("Checking setup…");
  });
});

describe("route of the closed loop", () => {
  const base = { running: true, engineChoice: "sws_plas", error: null, workletTelemetry: report(ADMIT), routeAssessment: measured } as const;

  it("waits, starts and admits a measured route", () => {
    expect(closedLoopRouteEligibilityLabel({ ...base, running: false })).toBe("Standby");
    expect(closedLoopRouteEligibilityLabel({ ...base, workletTelemetry: null })).toBe("Starting…");
    expect(closedLoopRouteEligibilityLabel(base)).toBe("Admitted");
    expect(closedLoopRouteEligibilityLabel({ ...base, routeAssessment: null })).toBe("Admitted");
  });

  it("names the refusal of the engine before that of the route", () => {
    expect(closedLoopRouteEligibilityLabel({ ...base, workletTelemetry: report(ADMIT, 2), routeAssessment: bluetooth }))
      .toBe("Refused (total latency exceeded 40ms)");
    expect(closedLoopRouteEligibilityLabel({ ...base, routeAssessment: bluetooth })).toBe("Refused (route ineligible)");
    // Slow breathing needs no exact phase, so the same route is good enough for it.
    expect(closedLoopRouteEligibilityLabel({ ...base, engineChoice: "rsa_baroreflex", routeAssessment: bluetooth })).toBe("Admitted");
  });

  it("speaks of the transport while the server steers", () => {
    const server = { ...base, engineChoice: "server_macro", workletTelemetry: null } as const;
    expect(closedLoopRouteEligibilityLabel(server)).toBe("Server macro active");
    expect(closedLoopRouteEligibilityLabel({ ...server, error: "socket closed" })).toBe("Transport interrupted");
  });
});

describe("trust in the sensor", () => {
  const base = { running: true, engineChoice: "sws_plas", error: null, trustFault: null, workletTelemetry: report(ADMIT) } as const;

  it("shows each state of the gate", () => {
    expect(closedLoopTrustGateLabel({ ...base, running: false })).toBe("Not running");
    expect(closedLoopTrustGateLabel({ ...base, workletTelemetry: null })).toBe("Starting…");
    expect(closedLoopTrustGateLabel(base)).toBe("Admit");
    expect(closedLoopTrustGateLabel({ ...base, workletTelemetry: report(HOLD) })).toBe("Hold (safety gate)");
    expect(closedLoopTrustGateLabel({ ...base, workletTelemetry: report(OFF) })).toBe("Latched off");
  });

  it("puts lost samples before every other state of a running loop", () => {
    expect(closedLoopTrustGateLabel({ ...base, trustFault: overflow })).toBe("Latched off (overflow)");
    expect(closedLoopTrustGateLabel({ ...base, engineChoice: "server_macro", trustFault: overflow })).toBe("Latched off (overflow)");
    expect(closedLoopTrustGateLabel({ ...base, running: false, trustFault: overflow })).toBe("Not running");
  });

  it("claims no sensor gate while the server steers", () => {
    const server = { ...base, engineChoice: "server_macro", workletTelemetry: null } as const;
    expect(closedLoopTrustGateLabel(server)).toBe("Macro rules only");
    expect(closedLoopTrustGateLabel({ ...server, error: "socket closed" })).toBe("Transport interrupted");
  });
});
