// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Trail-making (version A) task
"use client";

import { useMemo, useRef, useState } from "react";
import { trailLayout, type Random } from "./tasks";

/** Completion time in seconds and wrong taps, as the server scores version A. */
export interface TrailOutcome {
  /** Seconds from the first tap to the last number. */
  time_s: number;
  /** Taps on a number out of order. */
  errors: number;
  /** Trail-making version: numbers only. */
  version: "A";
}

interface Props {
  random: Random;
  onDone: (outcome: TrailOutcome) => void;
  count?: number;
  now?: () => number;
}

/**
 * Tap the numbers in order, as fast as possible; timing starts with the first tap.
 *
 * A wrong number is counted as an error and the trail continues from the last correct one.
 */
export function TrailMakingTask({ random, onDone, count = 12, now = () => performance.now() }: Props) {
  const layout = useMemo(() => trailLayout(random, count), [random, count]);
  const [next, setNext] = useState(1);
  const started = useRef<number | null>(null);
  const errors = useRef(0);

  const tap = (value: number) => {
    started.current ??= now();
    if (value !== next) {
      errors.current += 1;
      return;
    }
    if (value < count) {
      setNext(value + 1);
      return;
    }
    onDone({ time_s: (now() - started.current) / 1000, errors: errors.current, version: "A" });
  };

  return (
    <div className="grid gap-4" role="group" aria-label="Trail-making task">
      <p className="text-sm text-muted">Tap 1 to {count} in order. Next: {next}.</p>
      <div className="grid grid-cols-4 gap-2">
        {layout.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => tap(value)}
            disabled={value < next}
            className="min-h-11 rounded-lg border border-border text-lg disabled:opacity-40"
          >
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}
