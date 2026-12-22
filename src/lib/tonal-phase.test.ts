// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
import { describe, expect, it } from "vitest";
import { scene, type SessionPlan } from "./session-plans";
import {
  buildCyclePhaseMap,
  isTonalBody,
  phaseAtSceneOffset,
  ratesForBody,
  ZERO_PHASE_CURSOR,
} from "./tonal-phase";

function plan(): SessionPlan {
  return {
    id: "phase",
    name: "Phase",
    description: "",
    targetLayer: 0,
    loop: true,
    masterVolume: 0.8,
    scenes: [
      scene("a", "A", { type: "binaural", carrierHz: 200.25, beatHz: 9.5, amplitude: 0.5 }, { durationMs: 1_500, transitionInMs: 100 }),
      scene("n", "N", { type: "noise", color: "pink", amplitude: 0.2 }, { durationMs: 500, transitionInMs: 100 }),
      scene("b", "B", { type: "isochronic", carrierHz: 201.5, pulseHz: 7.25, amplitude: 0.4, dutyCycle: 0.5 }, { durationMs: 1_000, transitionInMs: 100 }),
    ],
  };
}

describe("tonal phase custody", () => {
  it("inherits independent left, right and modulation phase at a boundary", () => {
    const mapped = buildCyclePhaseMap(plan(), { ...ZERO_PHASE_CURSOR }, 48_000);
    expect(mapped.starts[0]).toEqual({ leftRad: 0, rightRad: 0, pulseRad: 0 });
    expect(mapped.starts[1].leftRad).toBeCloseTo(Math.PI * 0.75);
    expect(mapped.starts[1].rightRad).toBeCloseTo(Math.PI * 1.25);
    expect(mapped.starts[1].pulseRad).toBeCloseTo(Math.PI * 0.5);
  });

  it("advances the latent oscillator through a noise scene", () => {
    const mapped = buildCyclePhaseMap(plan(), { ...ZERO_PHASE_CURSOR }, 48_000);
    expect(mapped.starts[2].leftRad).toBeCloseTo(Math.PI);
    expect(mapped.starts[2].rightRad).toBeCloseTo(Math.PI);
    expect(mapped.starts[2].pulseRad).toBeCloseTo(0);
  });

  it("carries the end cursor into the next loop instead of resetting", () => {
    const first = buildCyclePhaseMap(plan(), { ...ZERO_PHASE_CURSOR }, 48_000);
    const second = buildCyclePhaseMap(plan(), first.end, 48_000, 1);
    expect(second.starts[0]).toEqual({
      leftRad: first.end.leftRad,
      rightRad: first.end.rightRad,
      pulseRad: first.end.pulseRad,
    });
    expect(second.starts[0]).not.toEqual({ leftRad: 0, rightRad: 0, pulseRad: 0 });
  });

  it("maps all tonal scene kinds and rejects noise from tonal narrowing", () => {
    expect(ratesForBody({ type: "solfeggio", frequencyHz: 528, amplitude: 0.3 })).toEqual({
      leftHz: 528,
      rightHz: 528.1,
      pulseHz: 0.1,
    });
    expect(isTonalBody({ type: "noise", color: "white", amplitude: 0.2 })).toBe(false);
    expect(ZERO_PHASE_CURSOR).toEqual(expect.objectContaining({ leftHz: 0, leftRad: 0 }));
    expect(() => buildCyclePhaseMap(plan(), { ...ZERO_PHASE_CURSOR }, 0)).toThrow(/sampleRate/);
  });

  it("uses cumulative rounded frames at 44.1 kHz instead of ideal seconds", () => {
    const odd: SessionPlan = {
      ...plan(),
      scenes: [
        scene("odd", "Odd", { type: "binaural", carrierHz: 201, beatHz: 9, amplitude: 0.5 }, { durationMs: 1, transitionInMs: 0 }),
        scene("next", "Next", { type: "binaural", carrierHz: 202, beatHz: 8, amplitude: 0.5 }, { durationMs: 1, transitionInMs: 0 }),
      ],
    };
    const mapped = buildCyclePhaseMap(odd, { ...ZERO_PHASE_CURSOR }, 44_100);
    expect(mapped.starts[1].leftRad).toBeCloseTo((2 * Math.PI * 201 * 44) / 44_100);
  });

  it("reconstructs independent phase at an exact in-scene seek frame", () => {
    const p = plan();
    const mapped = buildCyclePhaseMap(p, { ...ZERO_PHASE_CURSOR }, 48_000);
    const phase = phaseAtSceneOffset(p, mapped, 0, 250.5, 48_000);
    const frames = Math.round((250.5 * 48_000) / 1_000);
    expect(phase.leftRad).toBeCloseTo(
      ((2 * Math.PI * 200.25 * frames) / 48_000) % (2 * Math.PI),
    );
    expect(phase.rightRad).toBeCloseTo(
      ((2 * Math.PI * 209.75 * frames) / 48_000) % (2 * Math.PI),
    );
    expect(phase.leftRad).not.toBeCloseTo(phase.rightRad);
  });

  it("reconstructs a previous voice into its outgoing transition tail", () => {
    const p = plan();
    const mapped = buildCyclePhaseMap(p, { ...ZERO_PHASE_CURSOR }, 48_000);
    const atBoundary = phaseAtSceneOffset(p, mapped, 0, 1_500, 48_000);
    const inTail = phaseAtSceneOffset(p, mapped, 0, 1_550, 48_000);
    expect(inTail).not.toEqual(atBoundary);
  });

  it("refuses a seek without a usable rate or into a scene without a tone", () => {
    const p = plan();
    const mapped = buildCyclePhaseMap(p, { ...ZERO_PHASE_CURSOR }, 48_000);
    for (const rate of [0, -48_000, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => phaseAtSceneOffset(p, mapped, 0, 0, rate)).toThrow("sampleRate must be positive and finite");
    }
    expect(() => phaseAtSceneOffset(p, mapped, 1, 0, 48_000)).toThrow("scene 1 is not tonal");
    expect(() => phaseAtSceneOffset(p, mapped, 3, 0, 48_000)).toThrow("scene 3 is not tonal");
  });

  it("starts at the scene when the seek is negative or not a number", () => {
    const p = plan();
    const mapped = buildCyclePhaseMap(p, { ...ZERO_PHASE_CURSOR }, 48_000);
    for (const offset of [-1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(phaseAtSceneOffset(p, mapped, 2, offset, 48_000)).toEqual(mapped.starts[2]);
    }
  });

  it("wraps a phase that is still negative after the scene into one turn", () => {
    // The first scene lasts 300.375 turns of the left ear, so 301 turns back leave -0.625 of a turn.
    const { starts } = buildCyclePhaseMap(plan(), { ...ZERO_PHASE_CURSOR, leftRad: -301 * 2 * Math.PI }, 48_000);
    expect(starts[1].leftRad).toBeCloseTo(0.375 * 2 * Math.PI);
  });
});
