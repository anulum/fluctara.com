// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for EEG band classification
import { describe, expect, it } from "vitest";
import { bandForBeat } from "./bands";

describe("bandForBeat", () => {
  it("classifies each band by its standard boundary", () => {
    expect(bandForBeat(1)).toBe("Delta");
    expect(bandForBeat(2.5)).toBe("Delta");
    expect(bandForBeat(4)).toBe("Theta");
    expect(bandForBeat(6)).toBe("Theta");
    expect(bandForBeat(8)).toBe("Alpha");
    expect(bandForBeat(10)).toBe("Alpha");
    expect(bandForBeat(13)).toBe("Beta");
    expect(bandForBeat(18)).toBe("Beta");
    expect(bandForBeat(30)).toBe("Gamma");
    expect(bandForBeat(40)).toBe("Gamma");
  });

  it("treats the boundary values as the start of the higher band", () => {
    expect(bandForBeat(3.999)).toBe("Delta");
    expect(bandForBeat(7.999)).toBe("Theta");
    expect(bandForBeat(12.999)).toBe("Alpha");
    expect(bandForBeat(29.999)).toBe("Beta");
  });

  it("falls back to Delta for non-finite or non-positive input", () => {
    expect(bandForBeat(0)).toBe("Delta");
    expect(bandForBeat(-5)).toBe("Delta");
    expect(bandForBeat(Number.NaN)).toBe("Delta");
    expect(bandForBeat(Number.POSITIVE_INFINITY)).toBe("Delta");
  });
});
