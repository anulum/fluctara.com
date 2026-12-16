// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Deterministic material for the browser cognitive tasks

/** A uniform generator of numbers in ``[0, 1)``. */
export type Random = () => number;

/** Mulberry32: a small seeded generator, so a task's material can be replayed in tests. */
export function seededRandom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A fresh seed from the browser's cryptographic generator. */
export function freshSeed(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/** Letters the 2-back task shows; visually distinct capitals. */
export const N_BACK_LETTERS = ["B", "F", "H", "K", "M", "Q", "R", "T"] as const;

/**
 * A 2-back sequence: after the first two letters, about a third repeat the letter two back.
 *
 * Non-target letters always differ from the letter two back, so every match is intended.
 */
export function nBackSequence(random: Random, length: number): string[] {
  const letters: string[] = [];
  for (let index = 0; index < length; index += 1) {
    const twoBack = letters[index - 2];
    if (twoBack !== undefined && random() < 0.33) {
      letters.push(twoBack);
      continue;
    }
    const choices = N_BACK_LETTERS.filter((letter) => letter !== twoBack);
    letters.push(choices[Math.floor(random() * choices.length)]);
  }
  return letters;
}

/** Ink colours and their words for the Stroop task. */
export const STROOP_COLOURS = ["red", "green", "blue", "yellow"] as const;

/** One Stroop item: the word shown and the ink it is printed in. */
export interface StroopItem {
  /** The colour word shown. */
  word: (typeof STROOP_COLOURS)[number];
  /** The ink it is printed in, which is the right answer. */
  ink: (typeof STROOP_COLOURS)[number];
}

/** A Stroop block: congruent items name their own ink; incongruent items never do. */
export function stroopBlock(random: Random, length: number, congruent: boolean): StroopItem[] {
  return Array.from({ length }, () => {
    const ink = STROOP_COLOURS[Math.floor(random() * STROOP_COLOURS.length)];
    if (congruent) return { word: ink, ink };
    const others = STROOP_COLOURS.filter((colour) => colour !== ink);
    return { word: others[Math.floor(random() * others.length)], ink };
  });
}

/** The numbers 1 to ``count`` in a shuffled layout order (Fisher-Yates). */
export function trailLayout(random: Random, count: number): number[] {
  const numbers = Array.from({ length: count }, (_, index) => index + 1);
  for (let index = numbers.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [numbers[index], numbers[swap]] = [numbers[swap], numbers[index]];
  }
  return numbers;
}
