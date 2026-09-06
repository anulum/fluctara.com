// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bed qualification scope tests

import { describe, expect, it } from "vitest";
import { BUILT_IN_PLANS, scene, type SessionPlan } from "../session-plans";
import { BED_QUALIFIABLE_TYPES, isBedQualifiable, unqualifiableScenes } from "./bed-scope";

function planOf(...scenes: SessionPlan["scenes"]): SessionPlan {
  return {
    id: "t",
    name: "t",
    description: "",
    targetLayer: 1,
    scenes,
    loop: false,
    masterVolume: 0.8,
  };
}

describe("isBedQualifiable", () => {
  it("accepts the tonal bodies the engine gives real oscillator rates", () => {
    expect(isBedQualifiable({ type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.5 })).toBe(true);
    expect(
      isBedQualifiable({ type: "isochronic", carrierHz: 300, pulseHz: 10, amplitude: 0.5, dutyCycle: 0.5 }),
    ).toBe(true);
    // Rendered as a binaural pair at 0.1 Hz, so its probe describes what plays.
    expect(isBedQualifiable({ type: "solfeggio", frequencyHz: 528, amplitude: 0.4 })).toBe(true);
  });

  it("rejects noise, which has no rates a probe could name", () => {
    expect(isBedQualifiable({ type: "noise", color: "pink", amplitude: 0.4 })).toBe(false);
  });

  it("names its scope explicitly rather than leaving it implied", () => {
    expect([...BED_QUALIFIABLE_TYPES]).toEqual(["binaural", "isochronic", "solfeggio"]);
  });
});

describe("unqualifiableScenes", () => {
  it("is empty for a wholly tonal plan", () => {
    const plan = planOf(
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.5 }, { durationMs: 1_000, transitionInMs: 200 }),
      scene("b", "B", { type: "solfeggio", frequencyHz: 528, amplitude: 0.3 }, { durationMs: 1_000, transitionInMs: 200 }),
    );
    expect(unqualifiableScenes(plan)).toEqual([]);
  });

  it("names every offending scene, not merely that one exists", () => {
    const plan = planOf(
      scene("tone", "Tone", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.5 }, { durationMs: 1_000, transitionInMs: 200 }),
      scene("hiss", "Hiss", { type: "noise", color: "white", amplitude: 0.2 }, { durationMs: 1_000, transitionInMs: 200 }),
      scene("rumble", "Rumble", { type: "noise", color: "brown", amplitude: 0.2 }, { durationMs: 1_000, transitionInMs: 200 }),
    );
    expect(unqualifiableScenes(plan)).toEqual(["hiss", "rumble"]);
  });

  it("puts one shipped plan out of scope, and says which", () => {
    const outOfScope = Object.values(BUILT_IN_PLANS)
      .map((factory) => factory())
      .filter((plan) => unqualifiableScenes(plan).length > 0)
      .map((plan) => plan.id);
    expect(outOfScope).toEqual(["gamma-focus-30"]);
  });
});
