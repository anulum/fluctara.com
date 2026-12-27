// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Stroop colour-word task
"use client";

import { useMemo, useRef, useState } from "react";
import { STROOP_COLOURS, stroopBlock, type Random } from "./tasks";

/** Block times in seconds and wrong answers, as the server scores the interference. */
export interface StroopOutcome {
  /** Seconds for the block where word and ink agree. */
  congruent_time_s: number;
  /** Seconds for the block where they never agree. */
  incongruent_time_s: number;
  /** Wrong colours chosen over both blocks. */
  errors: number;
}

interface Props {
  random: Random;
  onDone: (outcome: StroopOutcome) => void;
  itemsPerBlock?: number;
  now?: () => number;
}

const INK_CLASS: Record<(typeof STROOP_COLOURS)[number], string> = {
  red: "text-red-500",
  green: "text-emerald-500",
  blue: "text-sky-500",
  yellow: "text-amber-400",
};

/**
 * Name the ink of each word, first where word and ink agree, then where they never do.
 *
 * Each block is timed from its first item to its last correct answer; a wrong answer is counted
 * and the item stays until it is named correctly.
 */
export function StroopTask({ random, onDone, itemsPerBlock = 8, now = () => performance.now() }: Props) {
  const blocks = useMemo(
    () => [stroopBlock(random, itemsPerBlock, true), stroopBlock(random, itemsPerBlock, false)],
    [random, itemsPerBlock],
  );
  const [block, setBlock] = useState(0);
  const [item, setItem] = useState(0);
  const started = useRef<number | null>(null);
  const times = useRef<number[]>([]);
  const errors = useRef(0);

  const current = blocks[block][item];
  const choose = (colour: (typeof STROOP_COLOURS)[number]) => {
    started.current ??= now();
    if (colour !== current.ink) {
      errors.current += 1;
      return;
    }
    if (item + 1 < itemsPerBlock) {
      setItem(item + 1);
      return;
    }
    times.current.push((now() - started.current) / 1000);
    started.current = null;
    if (block === 0) {
      setBlock(1);
      setItem(0);
      return;
    }
    onDone({
      congruent_time_s: times.current[0],
      incongruent_time_s: times.current[1],
      errors: errors.current,
    });
  };

  return (
    <div className="grid justify-items-center gap-4" role="group" aria-label="Stroop task">
      <p className="text-sm text-muted">
        {block === 0 ? "Part 1" : "Part 2"} · item {item + 1} of {itemsPerBlock}. Choose the colour of the ink, not the word.
      </p>
      <p className={`text-5xl font-semibold uppercase ${INK_CLASS[current.ink]}`} aria-live="polite">{current.word}</p>
      <div className="flex flex-wrap justify-center gap-2">
        {STROOP_COLOURS.map((colour) => (
          <button key={colour} type="button" onClick={() => choose(colour)} className="min-h-11 rounded-lg border border-border px-4 capitalize">{colour}</button>
        ))}
      </div>
    </div>
  );
}
