// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calibration message catalogue tests
import { describe, expect, it } from "vitest";
import { calibrationMessages } from "./calibration-messages";

function shape(value: unknown): unknown {
  if (typeof value === "function") return "function";
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, shape(inner)]));
  }
  return typeof value;
}

describe("calibration messages", () => {
  it("has the same keys in English and Slovak and falls back to English", () => {
    expect(shape(calibrationMessages("sk"))).toEqual(shape(calibrationMessages("en")));
    expect(calibrationMessages("de")).toBe(calibrationMessages("en"));
    expect(calibrationMessages("sk").title).toBe("Kalibračný pas");
  });

  it("formats ears, frequencies and revisions in both languages", () => {
    const en = calibrationMessages("en");
    const sk = calibrationMessages("sk");
    expect(en.probe("left", 1000)).toBe("Left ear, 1000 Hz");
    expect(en.probe("right", 500)).toBe("Right ear, 500 Hz");
    expect(en.notAudible("left", 4000)).toContain("Left ear, 4000 Hz");
    expect(en.notAudible("right", 4000)).toContain("Right ear");
    expect(sk.probe("left", 1000)).toBe("Ľavé ucho, 1000 Hz");
    expect(sk.probe("right", 2000)).toBe("Pravé ucho, 2000 Hz");
    expect(sk.notAudible("left", 500)).toContain("Ľavé ucho");
    expect(sk.notAudible("right", 500)).toContain("Pravé ucho");
    expect(en.revision(2)).toBe("Revision 2");
    expect(sk.revision(2)).toBe("Revízia 2");
    expect(en.displayOption("panel", "meter", "2026-11-01")).toBe("panel · meter · 2026-11-01");
    expect(sk.displayOption("panel", "meter", "2026-11-01")).toBe("panel · meter · 2026-11-01");
    expect(en.displayMissing("visual.p1")).toContain("visual.p1");
    expect(sk.displayMissing("visual.p1")).toBe("Prepojený profil visual.p1 už medzi vašimi profilmi nie je.");
    expect(sk.resonanceConnected("pás", 12)).toBe("pás pripojený · prijatých úderov: 12");
    expect(sk.resonanceBaseline(6)).toBe("Východisko pri 6.0 dychoch za minútu");
    expect(sk.resonanceTesting(3, 1, 6)).toBe("Frekvencia 1 z 6: 3.0 dychov za minútu");
    expect(sk.resonanceIn(4)).toBe("Nádych · 4");
    expect(sk.resonanceOut(2)).toBe("Výdych · 2");
    expect(sk.resonanceCoherence(0.456)).toBe("Skóre koherencie: 0.46");
    expect(sk.resonanceDone(5.5)).toBe("Vaša rezonančná frekvencia: 5.5 dychov za minútu.");
  });
});
