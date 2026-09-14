// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for COSMIC chart geometry, notation and time zones.

import { describe, expect, it } from "vitest";
import {
  ASPECT_NATURE,
  BODY_INFO,
  SIGNS,
  chartPoint,
  formatDuration,
  formatMoment,
  formatSpeed,
  formatZodiacal,
  humanize,
  isoWithOffset,
  localInputValue,
  moonLitPath,
  normalizeDegrees,
  signPosition,
  spreadLongitudes,
  zoneOffsetMinutes,
  zonedMoment,
} from "./sky-chart";

function circularGap(a: number, b: number): number {
  const diff = Math.abs(normalizeDegrees(a) - normalizeDegrees(b));
  return Math.min(diff, 360 - diff);
}

describe("notation", () => {
  it("names bodies, signs and aspects", () => {
    expect(BODY_INFO.north_node.label).toBe("North Node");
    expect(BODY_INFO.sun.glyph.codePointAt(1)).toBe(0xfe0e);
    expect(SIGNS).toHaveLength(12);
    expect(SIGNS[3]).toMatchObject({ label: "Cancer", element: "water" });
    expect(ASPECT_NATURE.square).toBe("tense");
    expect(humanize("waxing_gibbous")).toBe("Waxing gibbous");
    expect(humanize("")).toBe("");
  });

  it("formats zodiacal positions with carried minutes", () => {
    expect(formatZodiacal(104.1167)).toBe("14°07′ Cancer");
    expect(formatZodiacal(-0.5)).toBe("29°30′ Pisces");
    expect(signPosition(29.9999)).toEqual({ sign: 1, degrees: 0, minutes: 0 });
    expect(signPosition(359.9999)).toEqual({ sign: 0, degrees: 0, minutes: 0 });
    expect(formatSpeed(0.98561)).toBe("+0.986°/d");
    expect(formatSpeed(-0.0521)).toBe("−0.052°/d");
  });
});

describe("chartPoint", () => {
  it("puts the left longitude at the left and runs counter-clockwise", () => {
    const left = chartPoint(120, 100, 120);
    expect(left.x).toBeCloseTo(220);
    expect(left.y).toBeCloseTo(320);
    const quarter = chartPoint(210, 100, 120); // 90° later: bottom of the wheel
    expect(quarter.x).toBeCloseTo(320);
    expect(quarter.y).toBeCloseTo(420);
    expect(chartPoint(0, 10, 0, 0).x).toBeCloseTo(-10);
  });
});

describe("spreadLongitudes", () => {
  it("leaves separated markers alone and handles trivial inputs", () => {
    expect(spreadLongitudes([10, 100, 200], 6)).toEqual([10, 100, 200]);
    expect(spreadLongitudes([370], 6)).toEqual([10]);
    expect(spreadLongitudes([1, 2, 3], 130)).toEqual([1, 2, 3]);
  });

  it("spreads a crowded run symmetrically and keeps the order", () => {
    const placed = spreadLongitudes([100, 101, 102], 6);
    expect(placed[0]).toBeCloseTo(95);
    expect(placed[1]).toBeCloseTo(101);
    expect(placed[2]).toBeCloseTo(107);
  });

  it("spreads a run that straddles 0° and merges runs that collide", () => {
    const straddle = spreadLongitudes([358, 1, 200], 8);
    expect(circularGap(straddle[0], straddle[1])).toBeCloseTo(8);
    expect(straddle[2]).toBe(200);
    const merged = spreadLongitudes([10, 12, 20, 22, 200], 6);
    for (let i = 0; i < 3; i += 1) {
      expect(merged[i + 1] - merged[i]).toBeGreaterThanOrEqual(6 - 1e-9);
    }
  });
});

describe("moonLitPath", () => {
  it("draws the lit limb on the waxing or waning side with the right terminator", () => {
    expect(moonLitPath(0.25, true, 50)).toBe("M 0 -50 A 50 50 0 0 1 0 50 A 25.000 50 0 0 0 0 -50 Z");
    expect(moonLitPath(0.75, true, 50)).toBe("M 0 -50 A 50 50 0 0 1 0 50 A 25.000 50 0 0 1 0 -50 Z");
    expect(moonLitPath(0.25, false, 50)).toBe("M 0 -50 A 50 50 0 0 0 0 50 A 25.000 50 0 0 1 0 -50 Z");
    expect(moonLitPath(2, false, 10)).toContain("A 10.000 10 0 0 0");
    expect(moonLitPath(-1, true, 10)).toContain("A 10.000 10 0 0 0");
  });
});

describe("time zones", () => {
  it("formats instants at fixed offsets", () => {
    const instant = Date.UTC(1990, 4, 15, 14, 30);
    expect(isoWithOffset(instant, 120)).toBe("1990-05-15T16:30:00+02:00");
    expect(isoWithOffset(instant, -330)).toBe("1990-05-15T09:00:00-05:30");
    expect(isoWithOffset(Date.UTC(1200, 0, 1), 0)).toBe("1200-01-01T00:00:00+00:00");
  });

  it("uses historical offsets from the time-zone database", () => {
    expect(zoneOffsetMinutes(Date.UTC(2026, 6, 1), "Europe/Bratislava")).toBe(120);
    expect(zoneOffsetMinutes(Date.UTC(2026, 0, 1), "Europe/Bratislava")).toBe(60);
    expect(zonedMoment("1990-05-15T16:30", "Europe/Bratislava")).toEqual({
      iso: "1990-05-15T16:30:00+02:00",
      offsetMinutes: 120,
      skipped: false,
      ambiguous: false,
    });
    expect(zonedMoment("2026-01-10T08:00", "America/New_York")?.iso).toBe(
      "2026-01-10T08:00:00-05:00",
    );
  });

  it("moves a skipped wall time forward and reports ambiguous ones", () => {
    expect(zonedMoment("2026-03-29T02:30", "Europe/Bratislava")).toEqual({
      iso: "2026-03-29T03:30:00+02:00",
      offsetMinutes: 120,
      skipped: true,
      ambiguous: false,
    });
    expect(zonedMoment("2026-10-25T02:30", "Europe/Bratislava")).toEqual({
      iso: "2026-10-25T02:30:00+02:00",
      offsetMinutes: 120,
      skipped: false,
      ambiguous: true,
    });
  });

  it("rejects text that is not a real local date-time", () => {
    expect(zonedMoment("1990-05-15", "UTC")).toBeNull();
    expect(zonedMoment("1990-02-30T10:00", "UTC")).toBeNull();
    expect(zonedMoment("1990-05-15T24:00", "UTC")).toBeNull();
    expect(zonedMoment("1990-05-15T10:60", "UTC")).toBeNull();
  });

  it("renders an instant for a datetime-local input", () => {
    expect(localInputValue(Date.UTC(2026, 2, 21, 12), "Asia/Kolkata")).toBe("2026-03-21T17:30");
  });
});

describe("formatMoment", () => {
  it("renders an instant as wall-clock time in a zone", () => {
    expect(formatMoment("2026-04-02T02:12:30Z", "Europe/Bratislava")).toBe("Thu, 2 Apr 2026, 04:12");
    expect(formatMoment("2026-04-02T02:12:30Z", "UTC")).toBe("Thu, 2 Apr 2026, 02:12");
  });
});

describe("formatDuration", () => {
  it("uses hours below a day and days above", () => {
    expect(formatDuration(0.001)).toBe("1 h");
    expect(formatDuration(0.5)).toBe("12 h");
    expect(formatDuration(3.26)).toBe("3.3 d");
  });
});
