// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Coordinate and shareable-state regression fixtures.

import { describe, expect, it } from "vitest";
import {
  CULTURAL_PROPERTY_KEYS,
  DEFAULT_COSMIC_DATE,
  formatDistance,
  parseCosmicViewState,
  physicalFacts,
  projectEcliptic,
  serializeCosmicViewState,
} from "./cosmic-map";

describe("projectEcliptic", () => {
  it("pins cardinal ecliptic coordinates and rotation", () => {
    expect(projectEcliptic(0, 0)).toEqual({ x: 320, y: 184 });
    expect(projectEcliptic(90, 0)).toEqual({ x: 456, y: 320 });
    const rotated = projectEcliptic(0, 0, 90);
    expect(rotated.x).toBeCloseTo(456, 10);
    expect(rotated.y).toBeCloseTo(320, 10);
  });

  it("rejects nonfinite and out-of-frame inputs", () => {
    expect(() => projectEcliptic(Number.NaN, 0)).toThrow(RangeError);
    expect(() => projectEcliptic(0, 91)).toThrow(RangeError);
    expect(() => projectEcliptic(0, 0, 0, 0)).toThrow(RangeError);
  });
});

describe("shareable COSMIC view state", () => {
  it("round-trips typed layers, observer, time, selection, and rotation", () => {
    const state = parseCosmicViewState(
      new URLSearchParams(
        "view=deep-sky&body=sirius&type=star&at=2026-07-30&lat=47.37&lon=8.54&rotation=45&layers=astronomical_catalogue,cultural_interpretation",
      ),
    );
    expect(state).toEqual({
      view: "deep-sky",
      entry: null,
      body: "sirius",
      bodyType: "star",
      date: "2026-07-30",
      latitude: 47.37,
      longitude: 8.54,
      rotation: 45,
      layers: ["astronomical_catalogue", "cultural_interpretation"],
    });
    expect(parseCosmicViewState(new URLSearchParams(serializeCosmicViewState(state)))).toEqual(
      state,
    );
  });

  it("round-trips the Learn view and its entry", () => {
    const state = parseCosmicViewState(new URLSearchParams("view=learn&entry=lunar_phase:full_moon"));
    expect(state.view).toBe("learn");
    expect(state.entry).toBe("lunar_phase:full_moon");
    expect(serializeCosmicViewState(state)).toBe("view=learn&entry=lunar_phase%3Afull_moon");
    expect(parseCosmicViewState(new URLSearchParams("view=learn&entry=<script>")).entry).toBeNull();
  });

  it("fails closed to canonical defaults for hostile or unknown parameters", () => {
    const state = parseCosmicViewState(
      new URLSearchParams(
        "view=horoscope&at=yesterday&lat=NaN&lon=999&rotation=-1&layers=astrology_as_fact,synthetic,synthetic",
      ),
    );
    expect(state.view).toBe("sky");
    expect(serializeCosmicViewState(state)).not.toContain("view=");
    expect(state.date).toBe(DEFAULT_COSMIC_DATE);
    expect(state.latitude).toBe(0);
    expect(state.longitude).toBe(0);
    expect(state.rotation).toBe(0);
    expect(state.layers).toEqual(["synthetic"]);
  });
});

describe("catalogue presentation helpers", () => {
  it("formats distances across scales", () => {
    expect(formatDistance(null)).toBe("Unknown");
    expect(formatDistance(8.6)).toBe("8.6 ly");
    expect(formatDistance(26000)).toBe("26,000 ly");
    expect(formatDistance(2537000)).toBe("2.54 million ly");
    expect(formatDistance(250_000_000)).toBe("250 million ly");
    expect(formatDistance(1.2e9)).toBe("1.2 billion ly");
  });

  it("labels physical properties and leaves cultural annotations out", () => {
    expect(CULTURAL_PROPERTY_KEYS.has("zodiac_tradition")).toBe(true);
    expect(
      physicalFacts({
        period_ms: 89.328,
        binary: true,
        status: "variable",
        zodiac_tradition: "4° Virgo",
        nature: ["Mars"],
        spin_flag: false,
        new_measure: 12.5,
      }),
    ).toEqual([
      { label: "Rotation period", value: "89.328 ms" },
      { label: "Binary system", value: "Yes" },
      { label: "Status", value: "variable" },
      { label: "Spin flag", value: "No" },
      { label: "New measure", value: "12.5" },
    ]);
  });
});

