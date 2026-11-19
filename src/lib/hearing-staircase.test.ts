// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Adaptive threshold staircase tests
import { describe, expect, it } from "vitest";
import {
  answerStaircase,
  startStaircase,
  STAIRCASE_CEILING_DBFS,
  STAIRCASE_FLOOR_DBFS,
  STAIRCASE_START_DBFS,
  type StaircaseState,
} from "./hearing-staircase";

/** Answer as a listener whose true threshold is ``threshold`` dBFS. */
function listen(threshold: number, start?: number): StaircaseState {
  let state = startStaircase(start);
  while (!state.done) state = answerStaircase(state, state.levelDbfs >= threshold);
  return state;
}

describe("hearing staircase", () => {
  it("starts at the default level and clamps a requested start into the safe range", () => {
    expect(startStaircase().levelDbfs).toBe(STAIRCASE_START_DBFS);
    expect(startStaircase(0).levelDbfs).toBe(STAIRCASE_CEILING_DBFS);
    expect(startStaircase(-200).levelDbfs).toBe(STAIRCASE_FLOOR_DBFS);
  });

  it("settles near a listener's threshold after six reversals", () => {
    const result = listen(-63);
    expect(result.done).toBe(true);
    expect(result.reversals).toHaveLength(6);
    expect(result.thresholdDbfs).not.toBeNull();
    expect(Math.abs((result.thresholdDbfs as number) + 63)).toBeLessThanOrEqual(5);
  });

  it("narrows the step from 10 dB to 5 dB after two reversals", () => {
    let state = startStaircase();
    state = answerStaircase(state, true); // −50
    expect(state.levelDbfs).toBe(-50);
    state = answerStaircase(state, false); // reversal 1 → −40
    state = answerStaircase(state, true); // reversal 2 → 5 dB steps
    expect(state.reversals).toEqual([-50, -40]);
    expect(state.levelDbfs).toBe(-45);
  });

  it("never asks for a level above the ceiling: an inaudible tone ends without a threshold", () => {
    const result = listen(10);
    expect(result.done).toBe(true);
    expect(result.thresholdDbfs).toBeNull();
    expect(result.trials).toBe(3);
  });

  it("reports the floor as an upper bound when even the floor is heard", () => {
    const result = listen(-1000);
    expect(result.thresholdDbfs).toBe(STAIRCASE_FLOOR_DBFS);
  });

  it("ends without a threshold after the trial limit when answers never settle", () => {
    // 3 reversals in 30 answers: down to the floor, up to −30, down to the floor, up again.
    const answers = [
      ...Array<boolean>(4).fill(true), ...Array<boolean>(7).fill(false), true,
      ...Array<boolean>(13).fill(true), ...Array<boolean>(5).fill(false),
    ];
    let state = startStaircase(-60);
    for (const heard of answers) state = answerStaircase(state, heard);
    expect(state).toMatchObject({ done: true, trials: 30, thresholdDbfs: null });
    expect(state.reversals).toEqual([-100, -30, -100]);
    expect(answerStaircase(state, true)).toBe(state);
  });
});
