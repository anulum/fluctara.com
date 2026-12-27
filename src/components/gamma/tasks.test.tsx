// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cognitive task material and task components tests
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NBackTask } from "./NBackTask";
import { StroopTask } from "./StroopTask";
import { TrailMakingTask } from "./TrailMakingTask";
import {
  STROOP_COLOURS,
  freshSeed,
  nBackSequence,
  seededRandom,
  stroopBlock,
  trailLayout,
} from "./tasks";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** A clock that advances by ``step`` milliseconds on every reading. */
function steppingClock(step: number) {
  let time = 1_000;
  return () => (time += step);
}

describe("task material", () => {
  it("replays from a seed and stays inside [0, 1)", () => {
    const first = seededRandom(7);
    const second = seededRandom(7);
    const values = Array.from({ length: 50 }, () => first());
    expect(values).toEqual(Array.from({ length: 50 }, () => second()));
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(Number.isInteger(freshSeed())).toBe(true);
  });

  it("builds 2-back letters whose only repeats two back are intended", () => {
    const letters = nBackSequence(seededRandom(3), 40);
    expect(letters).toHaveLength(40);
    const targets = letters.filter((letter, index) => index >= 2 && letter === letters[index - 2]);
    expect(targets.length).toBeGreaterThan(5);
  });

  it("builds congruent and incongruent Stroop blocks and shuffles the trail", () => {
    const random = seededRandom(5);
    expect(stroopBlock(random, 10, true).every((item) => item.word === item.ink)).toBe(true);
    expect(stroopBlock(random, 10, false).every((item) => item.word !== item.ink)).toBe(true);
    expect([...trailLayout(random, 12)].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, index) => index + 1),
    );
  });
});

describe("NBackTask", () => {
  it("counts hits, misses and false alarms over every trial", () => {
    vi.useFakeTimers();
    const letters = nBackSequence(seededRandom(11), 12);
    const targets = letters.map((letter, index) => index >= 2 && letter === letters[index - 2]);
    const firstTarget = targets.indexOf(true);
    const onDone = vi.fn();
    render(<NBackTask random={seededRandom(11)} onDone={onDone} trials={12} intervalMs={100} />);
    for (let index = 0; index < 12; index += 1) {
      expect(screen.getByText(`Letter ${index + 1} of 12. Press Match when it equals the letter two before.`)).toBeInTheDocument();
      if (index === 0 || (targets[index] && index !== firstTarget)) {
        fireEvent.click(screen.getByRole("button", { name: "Match" }));
        fireEvent.click(screen.getByRole("button", { name: "Match" }));
      }
      act(() => {
        vi.advanceTimersByTime(100);
      });
    }
    const hits = targets.filter(Boolean).length - 1;
    expect(onDone).toHaveBeenCalledWith({ hits, misses: 1, false_alarms: 1, total: 12, n_level: 2 });
  });
});

describe("StroopTask", () => {
  it("times both blocks and counts a wrong colour without moving on", () => {
    const material = seededRandom(13);
    const blocks = [stroopBlock(material, 3, true), stroopBlock(material, 3, false)];
    const onDone = vi.fn();
    render(<StroopTask random={seededRandom(13)} onDone={onDone} itemsPerBlock={3} now={steppingClock(500)} />);
    const wrong = STROOP_COLOURS.find((colour) => colour !== blocks[0][0].ink) as string;
    fireEvent.click(screen.getByRole("button", { name: wrong }));
    expect(screen.getByText(/Part 1 · item 1 of 3/)).toBeInTheDocument();
    for (const block of blocks) {
      for (const item of block) fireEvent.click(screen.getByRole("button", { name: item.ink }));
    }
    expect(onDone).toHaveBeenCalledWith({ congruent_time_s: 0.5, incongruent_time_s: 0.5, errors: 1 });
  });
});

describe("TrailMakingTask", () => {
  it("times the trail from the first tap and counts out-of-order taps", () => {
    const onDone = vi.fn();
    render(<TrailMakingTask random={seededRandom(17)} onDone={onDone} count={4} now={steppingClock(250)} />);
    // A screen reader names the task before its numbers.
    const task = within(screen.getByRole("group", { name: "Trail-making task" }));
    expect(task.getAllByRole("button").map((number) => number.textContent).toSorted()).toEqual(["1", "2", "3", "4"]);
    fireEvent.click(screen.getByRole("button", { name: "3" }));
    fireEvent.click(screen.getByRole("button", { name: "1" }));
    expect(screen.getByRole("button", { name: "1" })).toBeDisabled();
    expect(screen.getByText("Tap 1 to 4 in order. Next: 2.")).toBeInTheDocument();
    for (const value of ["2", "3", "4"]) fireEvent.click(screen.getByRole("button", { name: value }));
    expect(onDone).toHaveBeenCalledWith({ time_s: 0.25, errors: 1, version: "A" });
  });
});
