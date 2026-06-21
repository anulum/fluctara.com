// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the pure session plan timeline
import { describe, expect, it } from "vitest";
import { scene, type SessionPlan } from "./session-plans";
import {
  msUntilNextScene,
  nextScene,
  positionAt,
  sceneAt,
  sceneOffsets,
  totalPlanDurationMs,
} from "./session-timeline";

function threeScenePlan(loop = false): SessionPlan {
  return {
    id: "t",
    name: "T",
    description: "",
    targetLayer: 0,
    loop,
    masterVolume: 0.8,
    scenes: [
      scene("a", "A", { type: "binaural", carrierHz: 200, beatHz: 10, amplitude: 0.6 }, { durationMs: 1000, transitionInMs: 200 }),
      scene("b", "B", { type: "binaural", carrierHz: 200, beatHz: 8, amplitude: 0.6 }, { durationMs: 2000, transitionInMs: 400 }),
      scene("c", "C", { type: "noise", color: "pink", amplitude: 0.3 }, { durationMs: 1000, transitionInMs: 100 }),
    ],
  };
}

describe("offsets + total", () => {
  it("totals every scene duration", () => {
    expect(totalPlanDurationMs(threeScenePlan())).toBe(4000);
  });
  it("offsets are cumulative and end at the total", () => {
    expect(sceneOffsets(threeScenePlan())).toEqual([0, 1000, 3000, 4000]);
  });
});

describe("positionAt", () => {
  it("returns null for an empty plan", () => {
    const empty: SessionPlan = { ...threeScenePlan(), scenes: [] };
    expect(positionAt(empty, 0)).toBeNull();
  });

  it("locates a mid-scene position and reports past-transition", () => {
    const pos = positionAt(threeScenePlan(), 1500)!; // 500 ms into scene B
    expect(pos.sceneIndex).toBe(1);
    expect(pos.sceneStartMs).toBe(1000);
    expect(pos.sceneElapsedMs).toBe(500);
    expect(pos.isInTransition).toBe(false);
    expect(pos.transitionProgress).toBe(1);
  });

  it("reports the transition window and its progress", () => {
    const pos = positionAt(threeScenePlan(), 1200)!; // 200 ms into B's 400 ms fade
    expect(pos.sceneIndex).toBe(1);
    expect(pos.isInTransition).toBe(true);
    expect(pos.transitionProgress).toBeCloseTo(0.5);
  });

  it("clamps a finished non-looping plan to its last scene", () => {
    const pos = positionAt(threeScenePlan(), 99_999)!;
    expect(pos.sceneIndex).toBe(2);
    expect(pos.sceneElapsedMs).toBe(1000);
    expect(pos.totalElapsedMs).toBe(4000);
  });

  it("wraps a looping plan modulo its total duration", () => {
    const pos = positionAt(threeScenePlan(true), 4500)!; // 500 ms into the next loop → scene A
    expect(pos.sceneIndex).toBe(0);
    expect(pos.totalElapsedMs).toBe(500);
  });

  it("treats negative elapsed as the start of the first scene", () => {
    const pos = positionAt(threeScenePlan(), -50)!;
    expect(pos.sceneIndex).toBe(0);
    expect(pos.sceneElapsedMs).toBe(0);
  });
});

describe("scene navigation", () => {
  it("sceneAt returns the active scene", () => {
    const plan = threeScenePlan();
    expect(sceneAt(plan, positionAt(plan, 1500)!).id).toBe("b");
  });
  it("nextScene returns the following scene, null at the end", () => {
    const plan = threeScenePlan();
    expect(nextScene(plan, positionAt(plan, 500)!)?.id).toBe("b");
    expect(nextScene(plan, positionAt(plan, 3500)!)).toBeNull();
  });
  it("nextScene wraps to scene 0 for a looping plan", () => {
    const plan = threeScenePlan(true);
    expect(nextScene(plan, positionAt(plan, 3500)!)?.id).toBe("a");
  });
  it("msUntilNextScene counts down within the active scene", () => {
    const plan = threeScenePlan();
    expect(msUntilNextScene(plan, positionAt(plan, 1500)!)).toBe(1500);
  });
});
