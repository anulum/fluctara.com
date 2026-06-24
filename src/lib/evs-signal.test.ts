// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the synthetic EEG source
import { describe, expect, it } from "vitest";
import { energy, evsSamples } from "./evs-signal";

const base = { actualHz: 10, sampleRate: 256, count: 256, startSample: 0 };

describe("evsSamples", () => {
  it("returns exactly `count` finite samples", () => {
    const s = evsSamples(base);
    expect(s).toHaveLength(256);
    expect(s.every((v) => Number.isFinite(v))).toBe(true);
  });

  it("is deterministic — identical options give identical output", () => {
    expect(evsSamples(base)).toEqual(evsSamples(base));
  });

  it("stitches into one continuous waveform via startSample", () => {
    const whole = evsSamples({ ...base, count: 512 });
    const first = evsSamples({ ...base, count: 256, startSample: 0 });
    const second = evsSamples({ ...base, count: 256, startSample: 256 });
    expect(first.concat(second)).toEqual(whole);
  });

  it("carries the target oscillation — it is not a constant", () => {
    const s = evsSamples(base);
    expect(Math.max(...s) - Math.min(...s)).toBeGreaterThan(1);
  });

  it("scales with target amplitude", () => {
    const quiet = energy(evsSamples({ ...base, amplitude: 0.2 }));
    const loud = energy(evsSamples({ ...base, amplitude: 3 }));
    expect(loud).toBeGreaterThan(quiet);
  });

  it("different target frequencies produce different waveforms", () => {
    const alpha = evsSamples({ ...base, actualHz: 10 });
    const gamma = evsSamples({ ...base, actualHz: 40 });
    expect(alpha).not.toEqual(gamma);
  });
});

describe("energy", () => {
  it("is zero for an all-zero buffer and positive otherwise", () => {
    expect(energy([0, 0, 0])).toBe(0);
    expect(energy([1, -2, 0.5])).toBeCloseTo(5.25, 6);
  });
});
