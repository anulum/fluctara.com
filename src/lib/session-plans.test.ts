// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session plan model + built-in catalogue
import { describe, expect, it } from "vitest";
import {
  BUILT_IN_PLANS,
  PLAN_CATALOGUE,
  SceneValidationError,
  alphaFocusPlan,
  breathPacerPlan,
  gammaFocusPlan,
  getBuiltInPlan,
  scene,
  thetaMeditationPlan,
  validateScene,
  type Scene,
} from "./session-plans";

describe("scene factory", () => {
  it("applies the 60 s / 2 s raised-cosine defaults", () => {
    const s = scene("x", "X", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 });
    expect(s.durationMs).toBe(60_000);
    expect(s.transitionInMs).toBe(2_000);
    expect(s.transitionCurve).toBe("raised-cosine");
  });
  it("honours explicit duration + transition", () => {
    const s = scene("x", "X", { type: "noise", color: "pink", amplitude: 0.3 }, { durationMs: 1000, transitionInMs: 100 });
    expect(s.durationMs).toBe(1000);
    expect(s.transitionInMs).toBe(100);
  });
});

describe("validateScene", () => {
  const base: Scene = {
    id: "s",
    label: "S",
    durationMs: 1000,
    transitionInMs: 100,
    transitionCurve: "raised-cosine",
    body: { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 },
  };

  it("accepts a well-formed scene", () => {
    expect(() => validateScene(base)).not.toThrow();
  });
  it("rejects an empty id", () => {
    expect(() => validateScene({ ...base, id: "" })).toThrow(SceneValidationError);
  });
  it("rejects a non-positive duration", () => {
    expect(() => validateScene({ ...base, durationMs: 0 })).toThrow(/durationMs/);
  });
  it("rejects a negative transition", () => {
    expect(() => validateScene({ ...base, transitionInMs: -1 })).toThrow(/transitionInMs/);
  });
  it("rejects a transition longer than the scene", () => {
    expect(() => validateScene({ ...base, transitionInMs: 2000 })).toThrow(/exceeds/);
  });
  it("rejects an out-of-range binaural carrier", () => {
    expect(() =>
      validateScene({ ...base, body: { type: "binaural", carrierHz: 5, beatHz: 10, amplitude: 0.5 } }),
    ).toThrow(/carrierHz/);
  });
  it("rejects an out-of-range beat", () => {
    expect(() =>
      validateScene({ ...base, body: { type: "binaural", carrierHz: 200, beatHz: 0.01, amplitude: 0.5 } }),
    ).toThrow(/beatHz/);
  });
  it("rejects an amplitude above 1", () => {
    expect(() =>
      validateScene({ ...base, body: { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 1.5 } }),
    ).toThrow(/amplitude/);
  });
  it("rejects an isochronic duty cycle at the boundary", () => {
    expect(() =>
      validateScene({ ...base, body: { type: "isochronic", carrierHz: 300, pulseHz: 1, amplitude: 0.5, dutyCycle: 1 } }),
    ).toThrow(/dutyCycle/);
  });
  it("validates isochronic pulse + solfeggio + noise bodies", () => {
    expect(() =>
      validateScene({ ...base, body: { type: "isochronic", carrierHz: 300, pulseHz: 0.1, amplitude: 0.5, dutyCycle: 0.5 } }),
    ).not.toThrow();
    expect(() =>
      validateScene({ ...base, body: { type: "solfeggio", frequencyHz: 528, amplitude: 0.4 } }),
    ).not.toThrow();
    expect(() =>
      validateScene({ ...base, body: { type: "solfeggio", frequencyHz: 10, amplitude: 0.4 } }),
    ).toThrow(/frequencyHz/);
    expect(() =>
      validateScene({ ...base, body: { type: "noise", color: "pink", amplitude: 2 } }),
    ).toThrow(/amplitude/);
  });
});

describe("built-in plans (ported frequencies, not invented)", () => {
  it("alpha focus runs 12→10→13 Hz over 20 minutes", () => {
    const p = alphaFocusPlan();
    expect(p.scenes.map((s) => (s.body.type === "binaural" ? s.body.beatHz : null))).toEqual([12, 10, 13]);
    expect(p.scenes.map((s) => s.durationMs)).toEqual([180_000, 840_000, 180_000]);
    expect(p.scenes.every((s) => s.body.type === "binaural" && s.body.carrierHz === 200)).toBe(true);
  });
  it("theta meditation descends 10→8→6 Hz and layers 528 Hz solfeggio", () => {
    const p = thetaMeditationPlan();
    const solfeggio = p.scenes.find((s) => s.body.type === "solfeggio");
    expect(solfeggio?.body).toMatchObject({ type: "solfeggio", frequencyHz: 528 });
    expect(p.scenes[0].body).toMatchObject({ carrierHz: 180, beatHz: 10 });
    expect(p.scenes[2].body).toMatchObject({ beatHz: 6 });
  });
  it("breath pacer is a single 0.1 Hz isochronic scene", () => {
    const p = breathPacerPlan();
    expect(p.scenes).toHaveLength(1);
    expect(p.scenes[0].body).toMatchObject({ type: "isochronic", carrierHz: 300, pulseHz: 0.1 });
  });
  it("gamma focus peaks at 40 Hz then tapers into pink noise", () => {
    const p = gammaFocusPlan();
    expect(p.scenes[1].body).toMatchObject({ type: "binaural", beatHz: 40, carrierHz: 220 });
    expect(p.scenes[2].body).toMatchObject({ type: "noise", color: "pink" });
  });
  it("every built-in plan validates and is non-looping", () => {
    for (const factory of Object.values(BUILT_IN_PLANS)) {
      const plan = factory();
      expect(plan.loop).toBe(false);
      for (const s of plan.scenes) expect(() => validateScene(s)).not.toThrow();
    }
  });
});

describe("catalogue + lookup", () => {
  it("exposes one catalogue entry per built-in plan", () => {
    expect(PLAN_CATALOGUE.map((p) => p.id)).toEqual(Object.keys(BUILT_IN_PLANS));
    expect(PLAN_CATALOGUE[0]).toHaveProperty("name");
    expect(PLAN_CATALOGUE[0]).toHaveProperty("description");
  });
  it("instantiates a known plan and rejects an unknown one", () => {
    expect(getBuiltInPlan("alpha-focus-20")?.id).toBe("alpha-focus-20");
    expect(getBuiltInPlan("nope")).toBeNull();
  });
});
