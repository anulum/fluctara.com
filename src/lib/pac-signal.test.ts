// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the theta–gamma PAC signal source
import { describe, expect, it } from "vitest";
import { pacSignal } from "./pac-signal";

const base = {
  thetaHz: 6,
  gammaHz: 40,
  coupling: 1,
  sampleRate: 256,
  count: 1024,
};

/** Range of the gamma-band envelope, a proxy for how modulated the amplitude is. */
function gammaEnvelopeRange(signal: number[]): number {
  const env = signal.map(Math.abs);
  return Math.max(...env) - Math.min(...env);
}

describe("pacSignal", () => {
  it("returns exactly `count` finite samples", () => {
    const s = pacSignal(base);
    expect(s).toHaveLength(1024);
    expect(s.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("is deterministic", () => {
    expect(pacSignal(base)).toEqual(pacSignal(base));
  });

  it("stronger coupling modulates the gamma amplitude more", () => {
    const uncoupled = gammaEnvelopeRange(pacSignal({ ...base, coupling: 0 }));
    const coupled = gammaEnvelopeRange(pacSignal({ ...base, coupling: 1 }));
    expect(coupled).toBeGreaterThan(uncoupled);
  });

  it("clamps coupling to [0,1]", () => {
    expect(pacSignal({ ...base, coupling: 5 })).toEqual(pacSignal({ ...base, coupling: 1 }));
    expect(pacSignal({ ...base, coupling: -3 })).toEqual(pacSignal({ ...base, coupling: 0 }));
  });

  it("different theta/gamma frequencies give different waveforms", () => {
    expect(pacSignal({ ...base, gammaHz: 40 })).not.toEqual(
      pacSignal({ ...base, gammaHz: 30 }),
    );
  });
});
