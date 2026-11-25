// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Bed peak-admission tests

import { describe, expect, it } from "vitest";
import type { CrossfadeCurve } from "../crossfade";
import { BUILT_IN_PLANS, type Scene, type SceneBody, type SessionPlan } from "../session-plans";
import {
  BED_SAMPLE_PEAK_BOUND,
  PEAK_SUM_CEILING_DBFS,
  PEAK_SUM_CEILING_LINEAR,
  admitBed,
  bedHeadroomLinear,
  carrierWorstCasePeak,
  maxAdmissibleBedGainDb,
  scenePeak,
} from "./headroom";

const MIN_GAIN_DB = -60;

function tone(amplitude: number, carrierHz = 200): SceneBody {
  return { type: "binaural", carrierHz, beatHz: 10, amplitude };
}

function makeScene(
  amplitude: number,
  durationMs: number,
  transitionInMs: number,
  transitionCurve: CrossfadeCurve = "raised-cosine",
  carrierHz = 200,
): Scene {
  return {
    id: `s${amplitude}-${durationMs}-${carrierHz}`,
    label: "scene",
    durationMs,
    transitionInMs,
    transitionCurve,
    body: tone(amplitude, carrierHz),
  };
}

function makePlan(scenes: Scene[], loop = false): SessionPlan {
  return {
    id: "test",
    name: "test",
    description: "test",
    targetLayer: 1,
    scenes,
    loop,
    masterVolume: 0.8,
  };
}

describe("scenePeak", () => {
  it("is the amplitude for every body type the catalogue can express", () => {
    expect(scenePeak({ type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 })).toBe(0.6);
    expect(scenePeak({ type: "solfeggio", frequencyHz: 528, amplitude: 0.4 })).toBe(0.4);
    expect(
      scenePeak({
        type: "isochronic",
        carrierHz: 300,
        pulseHz: 10,
        amplitude: 0.5,
        dutyCycle: 0.5,
      }),
    ).toBe(0.5);
    expect(scenePeak({ type: "noise", color: "pink", amplitude: 0.3 })).toBe(0.3);
  });
});

describe("carrierWorstCasePeak", () => {
  it("is the scene's own amplitude when nothing overlaps it", () => {
    const peak = carrierWorstCasePeak(makePlan([makeScene(0.6, 60_000, 250)]));
    expect(peak.linear).toBeCloseTo(0.6, 10);
    expect(peak.overlappingScenes).toBe(1);
  });

  it("sums an uncorrelated equal-power crossfade in quadrature, not linearly", () => {
    // Distinct carriers are uncorrelated, so the raised-cosine pair stays cos/sin
    // and the worst case over the transition is sqrt(a1^2 + a2^2).
    const peak = carrierWorstCasePeak(
      makePlan([
        makeScene(0.6, 60_000, 250, "raised-cosine", 200),
        makeScene(0.7, 60_000, 250, "raised-cosine", 300),
      ]),
    );
    expect(peak.linear).toBeCloseTo(Math.hypot(0.6, 0.7), 3);
    expect(peak.linear).toBeGreaterThan(0.7);
    expect(peak.linear).toBeLessThan(1.3);
    expect(peak.overlappingScenes).toBe(2);
    // 60 s in, at the boundary the two scenes share.
    expect(peak.atSeconds).toBeGreaterThan(59.9);
    expect(peak.atSeconds).toBeLessThan(60.3);
  });

  it("holds peak level at unity across a correlated raised-cosine crossfade", () => {
    // Same carrier (200 Hz) is phase-locked across the boundary, so equal-gain
    // Hann prevents the +3 dB midpoint bump and keeps peak at max(a1, a2).
    const peak = carrierWorstCasePeak(
      makePlan([
        makeScene(0.6, 60_000, 250, "raised-cosine", 200),
        makeScene(0.7, 60_000, 250, "raised-cosine", 200),
      ]),
    );
    expect(peak.linear).toBeCloseTo(0.7, 6);
    const equalPeak = carrierWorstCasePeak(
      makePlan([
        makeScene(0.6, 60_000, 250, "raised-cosine", 200),
        makeScene(0.6, 60_000, 250, "raised-cosine", 200),
      ]),
    );
    expect(equalPeak.linear).toBeCloseTo(0.6, 6);
  });

  it("a linear crossfade never exceeds the louder of the two scenes", () => {
    const peak = carrierWorstCasePeak(
      makePlan([
        makeScene(0.6, 60_000, 250, "linear"),
        makeScene(0.7, 60_000, 250, "linear"),
      ]),
    );
    expect(peak.linear).toBeCloseTo(0.7, 6);
  });

  it("treats a hold at a boundary as the linear pair the player substitutes", () => {
    const held = carrierWorstCasePeak(
      makePlan([makeScene(0.6, 60_000, 250, "hold"), makeScene(0.7, 60_000, 250, "hold")]),
    );
    const linear = carrierWorstCasePeak(
      makePlan([
        makeScene(0.6, 60_000, 250, "linear"),
        makeScene(0.7, 60_000, 250, "linear"),
      ]),
    );
    expect(held.linear).toBeCloseTo(linear.linear, 10);
  });

  it("counts the wrap from the last scene into the next cycle's first", () => {
    // Distinct carriers cross in quadrature on both the interior boundary and
    // the looping wrap from last into first.
    const scenes = [
      makeScene(0.7, 60_000, 250, "raised-cosine", 200),
      makeScene(0.2, 60_000, 250, "raised-cosine", 300),
    ];
    const looping = carrierWorstCasePeak(makePlan(scenes, true));
    const once = carrierWorstCasePeak(makePlan(scenes, false));
    expect(once.linear).toBeCloseTo(Math.hypot(0.7, 0.2), 3);
    expect(looping.linear).toBeCloseTo(Math.hypot(0.2, 0.7), 3);
    // The wrap pair repeats the same amplitudes here, so prove the wrap is
    // reached by a plan whose only loud pair is the wrap itself.
    const wrapOnly = [
      makeScene(0.75, 60_000, 250, "raised-cosine", 200),
      makeScene(0.05, 60_000, 250, "raised-cosine", 300),
    ];
    expect(carrierWorstCasePeak(makePlan(wrapOnly, true)).linear).toBeCloseTo(
      Math.hypot(0.75, 0.05),
      3,
    );
  });

  it("steps the final scene of a non-looping plan to silence at its boundary", () => {
    const peak = carrierWorstCasePeak(makePlan([makeScene(0.5, 60_000, 250)]));
    expect(peak.linear).toBeCloseTo(0.5, 10);
    // Nothing is scheduled past the boundary, so no tail can add to the sum.
    expect(peak.atSeconds).toBeLessThanOrEqual(60);
  });

  it("never understates when the 20 ms fade floor outruns a very short scene", () => {
    // durationMs only has to be > 0, but a fade is floored at 20 ms, so a 5 ms
    // scene has phases that overlap. The bound must not fall below either.
    const peak = carrierWorstCasePeak(
      makePlan([makeScene(0.4, 5, 0), makeScene(0.5, 5, 0), makeScene(0.6, 5, 0)]),
    );
    expect(peak.linear).toBeGreaterThanOrEqual(0.6);
  });
});

describe("bedHeadroomLinear", () => {
  it("is what the ceiling leaves after the carrier takes its worst case", () => {
    const plan = makePlan([makeScene(0.5, 60_000, 250)]);
    expect(bedHeadroomLinear(plan)).toBeCloseTo(PEAK_SUM_CEILING_LINEAR - 0.5, 10);
  });
});

describe("maxAdmissibleBedGainDb", () => {
  it("converts the remaining headroom into an attenuation", () => {
    const plan = makePlan([makeScene(0.5, 60_000, 250)]);
    const headroom = PEAK_SUM_CEILING_LINEAR - 0.5;
    expect(maxAdmissibleBedGainDb(plan)).toBeCloseTo(
      20 * Math.log10(headroom / BED_SAMPLE_PEAK_BOUND),
      8,
    );
  });

  it("is null when the carrier alone reaches the ceiling", () => {
    expect(maxAdmissibleBedGainDb(makePlan([makeScene(0.95, 60_000, 250)]))).toBeNull();
  });
});

describe("admitBed", () => {
  const roomy = makePlan([makeScene(0.5, 60_000, 250)]);

  it("admits a bed that fits, unchanged", () => {
    const decision = admitBed(roomy, -30, MIN_GAIN_DB);
    expect(decision.outcome).toBe("admitted");
    expect(decision.outcome === "admitted" && decision.gainDb).toBe(-30);
    expect(decision.carrierPeakLinear).toBeCloseTo(0.5, 10);
  });

  it("clamps a bed that is merely too loud rather than silencing it", () => {
    const decision = admitBed(roomy, 0, MIN_GAIN_DB);
    expect(decision.outcome).toBe("clamped");
    if (decision.outcome !== "clamped") throw new Error("expected a clamp");
    expect(decision.requestedGainDb).toBe(0);
    expect(decision.gainDb).toBeLessThan(0);
    expect(decision.gainDb).toBe(maxAdmissibleBedGainDb(roomy));
    expect(decision.reason).toContain("reduced");
    // The clamped level really does fit: carrier plus bed is under the ceiling.
    expect(decision.carrierPeakLinear + 10 ** (decision.gainDb / 20)).toBeLessThanOrEqual(
      PEAK_SUM_CEILING_LINEAR + 1e-12,
    );
  });

  it("refuses when the carrier alone occupies the ceiling", () => {
    const decision = admitBed(makePlan([makeScene(0.95, 60_000, 250)]), -40, MIN_GAIN_DB);
    if (decision.outcome !== "refused") throw new Error("expected a refusal");
    expect(decision.headroomLinear).toBeLessThan(0);
    expect(decision.reason).toContain("no room");
  });

  it("refuses when the headroom is thinner than the quietest expressible bed", () => {
    // Headroom exists but is below -60 dB, so any bed that fits is already off.
    const amplitude = PEAK_SUM_CEILING_LINEAR - 10 ** (-70 / 20);
    const decision = admitBed(makePlan([makeScene(amplitude, 60_000, 250)]), -65, MIN_GAIN_DB);
    expect(decision.outcome).toBe("refused");
    expect(decision.headroomLinear).toBeGreaterThan(0);
  });

  it("refuses a carrier holding a scene type no probe describes", () => {
    // Headroom is ample here; scope is what refuses it, and the reason names
    // the scene rather than asserting that something is unsupported.
    const noisy = makePlan([
      makeScene(0.2, 60_000, 250),
      {
        id: "hiss",
        label: "Hiss",
        durationMs: 60_000,
        transitionInMs: 250,
        transitionCurve: "raised-cosine",
        body: { type: "noise", color: "white", amplitude: 0.2 },
      },
    ]);
    const decision = admitBed(noisy, -40, MIN_GAIN_DB);
    if (decision.outcome !== "refused") throw new Error("expected a refusal");
    expect(decision.reason).toContain("hiss");
    expect(decision.headroomLinear).toBeGreaterThan(0);
  });

  it("never lowers the carrier to make a bed fit", () => {
    const plan = makePlan([makeScene(0.5, 60_000, 250)]);
    const before = JSON.stringify(plan);
    admitBed(plan, 0, MIN_GAIN_DB);
    expect(JSON.stringify(plan)).toBe(before);
    expect(carrierWorstCasePeak(plan).linear).toBeCloseTo(0.5, 10);
  });
});

describe("ceiling", () => {
  it("is the same number the backend qualification compares against", () => {
    // ambient_policy.qualify_ambient_interval: `peak_sum > 10 ** (-1 / 20)`.
    expect(PEAK_SUM_CEILING_DBFS).toBe(-1);
    expect(PEAK_SUM_CEILING_LINEAR).toBeCloseTo(10 ** (-1 / 20), 15);
  });
});

describe("the shipped catalogue", () => {
  const peaks = Object.values(BUILT_IN_PLANS).map((factory) => {
    const plan = factory();
    return { id: plan.id, peak: carrierWorstCasePeak(plan).linear };
  });

  it("keeps every built-in plan below the -1 dBFS ceiling once correlated boundaries use equal-gain", () => {
    // alpha-focus-20 (200 Hz across all 3 scenes) and theta-meditation-40 (180 Hz
    // across warmup -> descent -> theta) previously bumped above -1 dBFS under
    // equal-power sin/cos. Equal-gain Hann holds correlated boundaries flat so
    // every built-in plan stays below PEAK_SUM_CEILING_LINEAR.
    const overCeiling = peaks.filter((p) => p.peak > PEAK_SUM_CEILING_LINEAR).map((p) => p.id);
    expect(overCeiling).toEqual([]);
    const byId = Object.fromEntries(peaks.map((p) => [p.id, p.peak]));
    expect(byId["alpha-focus-20"]).toBeCloseTo(0.7, 6);
    expect(byId["theta-meditation-40"]).toBeCloseTo(Math.hypot(0.75, 0.4), 3);
    expect(byId["breath-pacer-5"]).toBeCloseTo(0.5, 6);
    expect(byId["gamma-focus-30"]).toBeCloseTo(Math.hypot(0.7, 0.4), 3);
  });

  it("admits a -40 dB bed under all three tonal built-in plans, refusing only the noise plan", () => {
    // Written out rather than derived, so a change to any plan has to be seen.
    const outcomes = Object.values(BUILT_IN_PLANS)
      .map((factory) => factory())
      .map((plan) => [plan.id, admitBed(plan, -40, MIN_GAIN_DB)] as const);
    const byId = Object.fromEntries(outcomes);

    expect(byId["breath-pacer-5"].outcome).toBe("admitted");
    expect(byId["alpha-focus-20"].outcome).toBe("admitted");
    expect(byId["theta-meditation-40"].outcome).toBe("admitted");
    // Out of qualification scope: its taper is noise, which has no probe.
    expect(byId["gamma-focus-30"].outcome).toBe("refused");
    expect(byId["gamma-focus-30"].outcome === "refused" && byId["gamma-focus-30"].reason)
      .toContain("no probe");
  });
});
