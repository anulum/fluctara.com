// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — 2-back working-memory task
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { nBackSequence, type Random } from "./tasks";

/** Counts the server scores by d-prime: every trial, including the first two, is counted. */
export interface NBackOutcome {
  /** Matches answered on a letter equal to the one two before. */
  hits: number;
  /** Such matches left unanswered. */
  misses: number;
  /** Answers on a letter that did not match. */
  false_alarms: number;
  /** Every trial shown, including the first two, which cannot match. */
  total: number;
  /** The task's n: two letters back. */
  n_level: 2;
}

interface Props {
  random: Random;
  onDone: (outcome: NBackOutcome) => void;
  trials?: number;
  intervalMs?: number;
}

/** Show letters one by one; the account holder answers when a letter matches the one two back. */
export function NBackTask({ random, onDone, trials = 20, intervalMs = 2_500 }: Props) {
  const letters = useMemo(() => nBackSequence(random, trials), [random, trials]);
  const [index, setIndex] = useState(0);
  const counts = useRef({ hits: 0, misses: 0, false_alarms: 0 });
  const answered = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const target = index >= 2 && letters[index] === letters[index - 2];
      if (target && !answered.current) counts.current.misses += 1;
      answered.current = false;
      if (index + 1 < trials) {
        setIndex(index + 1);
      } else {
        onDone({ ...counts.current, total: trials, n_level: 2 });
      }
    }, intervalMs);
    return () => window.clearTimeout(timer);
  }, [index, intervalMs, letters, onDone, trials]);

  const answer = () => {
    if (answered.current) return;
    answered.current = true;
    const target = index >= 2 && letters[index] === letters[index - 2];
    if (target) counts.current.hits += 1;
    else counts.current.false_alarms += 1;
  };

  return (
    <div className="grid justify-items-center gap-4" role="group" aria-label="2-back task">
      <p className="text-sm text-muted">Letter {index + 1} of {trials}. Press Match when it equals the letter two before.</p>
      <p className="text-6xl font-semibold" aria-live="polite">{letters[index]}</p>
      <button type="button" onClick={answer} className="min-h-11 rounded-lg bg-accent px-6 font-medium text-white">Match</button>
    </div>
  );
}
