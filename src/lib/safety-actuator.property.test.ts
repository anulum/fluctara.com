// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Generated-input properties of the browser safety dose and flight hash
import { createHash } from "node:crypto";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  canonicalFlightEntryHash,
  safetyDoseDecision,
  safetyPeakSample,
  safetySha256,
  scaleHapticAmplitude,
} from "./safety-actuator";

/** Any double, NaN and the infinities included, or a missing sample. */
const sample = fc.option(fc.double(), { nil: null });

/** SHA-256 of `bytes` from Node's OpenSSL, an implementation independent of the browser one. */
function opensslSha256(bytes: Uint8Array): Uint8Array {
  return new Uint8Array(createHash("sha256").update(bytes).digest());
}

describe("safety dose properties", () => {
  it("never leaves 0..1 and never exceeds the supervisor's scale while a run is engaged", () => {
    return fc.assert(fc.property(sample, sample, sample, (optical, firstDecisionMs, nowMs) => {
      const dose = safetyDoseDecision({ engaged: true, optical, firstDecisionMs, nowMs });
      const permitted = optical !== null && Number.isFinite(optical) ? Math.min(1, Math.max(0, optical)) : 0;
      expect(dose.opticalScale).toBeGreaterThanOrEqual(0);
      expect(dose.opticalScale).toBeLessThanOrEqual(permitted);
      expect(dose.state).toBe(optical !== null && Number.isFinite(optical) ? "decided" : "pending");
    }));
  });

  it("only rises with time after the first decision", () => {
    const clock = fc.double({ min: 0, max: 1e9, noNaN: true });
    return fc.assert(fc.property(fc.double({ min: 0, max: 1, noNaN: true }), clock, clock, clock, (optical, start, a, b) => {
      const at = (nowMs: number) => safetyDoseDecision({ engaged: true, optical, firstDecisionMs: start, nowMs }).opticalScale;
      expect(at(Math.min(a, b))).toBeLessThanOrEqual(at(Math.max(a, b)));
    }));
  });

  it("never raises a haptic amplitude, whatever the scale", () => {
    return fc.assert(fc.property(fc.double(), fc.double(), (amplitude, scale) => {
      const scaled = scaleHapticAmplitude(amplitude, scale);
      expect(scaled).toBeGreaterThanOrEqual(0);
      expect(scaled).toBeLessThanOrEqual(Number.isFinite(amplitude) ? Math.max(0, amplitude) : 0);
    }));
  });

  it("reports the largest magnitude of a finite block and never hides a non-finite sample", () => {
    return fc.assert(fc.property(fc.array(fc.double(), { minLength: 1, maxLength: 64 }), (values) => {
      const peak = safetyPeakSample(values)!;
      if (values.every(Number.isFinite)) expect(peak).toBe(Math.max(...values.map(Math.abs)));
      else expect(Number.isFinite(peak)).toBe(false);
    }));
  });
});

describe("flight hash properties", () => {
  it("matches OpenSSL for any message, padding boundaries included", () => {
    return fc.assert(
      fc.property(fc.uint8Array({ maxLength: 200 }), (message) => {
        expect(safetySha256(message)).toEqual(opensslSha256(message));
      }),
      { examples: [0, 55, 56, 63, 64, 119, 120, 128].map((length) => [new Uint8Array(length).fill(0xa5)] as [Uint8Array]) },
    );
  });

  it("covers every field of the entry and the previous hash", () => {
    const byte = fc.integer({ min: 0, max: 255 });
    const prev = fc.uint8Array({ minLength: 32, maxLength: 32 });
    return fc.assert(fc.property(fc.double(), byte, byte, fc.double(), fc.double(), fc.double(), prev, (ts, state, reason, optical, audio, haptic, previous) => {
      const layout = Buffer.alloc(66);
      layout.writeDoubleLE(ts, 0);
      layout[8] = state;
      layout[9] = reason;
      layout.writeDoubleLE(optical, 10);
      layout.writeDoubleLE(audio, 18);
      layout.writeDoubleLE(haptic, 26);
      layout.set(previous, 34);
      expect(canonicalFlightEntryHash(ts, state, reason, optical, audio, haptic, previous)).toEqual(opensslSha256(layout));
    }));
  });
});
