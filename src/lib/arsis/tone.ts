// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Exact declared-frequency tonal interpretation
import { scene, type SessionPlan } from "../session-plans";
import { numeric } from "./admission";
import type { Protocol } from "./contracts";

/** Freeze a raw tone interpretation for the existing procedural session player. */
export function tonePlan(protocol: Protocol, minutes: number, method: "binaural" | "isochronic"): SessionPlan {
  if (!/^[a-zA-Z0-9._-]{1,128}$/.test(protocol.protocol_name)) throw new Error("Unsupported ARSIS listening identity");
  const frequency = numeric(protocol.frequency_hz, 0.1, 100);
  const duration = numeric(minutes, 1, 60, true);
  const body = method === "binaural"
    ? { type: "binaural" as const, carrierHz: 200, beatHz: frequency, amplitude: 0.3 }
    : { type: "isochronic" as const, carrierHz: 200, pulseHz: frequency, amplitude: 0.3, dutyCycle: 0.5 };
  return { id: `arsis.${protocol.protocol_name}.${method}.${frequency}.${duration}`, name: protocol.protocol_name,
    description: "Explicit raw tone interpretation of declared ARSIS controls", targetLayer: 0,
    scenes: [scene("arsis-tone", protocol.protocol_name, body, { durationMs: duration * 60000, transitionInMs: 2000 })],
    loop: false, masterVolume: 0.25 };
}
