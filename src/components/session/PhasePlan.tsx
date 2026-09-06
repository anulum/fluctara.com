// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — The phase plan of a protocol scaled into the chosen session length.
"use client";

import type { Protocol } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { fmtMinutes, scaledPhaseMinutes } from "@/lib/session-projection";

/** Everything the phase plan renders. */
export interface PhasePlanProps {
  protocol: Protocol;
  /** Minutes the protocol is scaled into for this session. */
  resolvedMinutes: number;
  /** Index of the phase currently playing, or -1 when none is. */
  activeIndex: number;
}

/**
 * Render each phase of a protocol at its scaled duration, marking the current one.
 *
 * Durations shown are the scaled ones, not the protocol's natural lengths, so the
 * plan always describes the session that is actually being rendered.
 *
 * @param props The protocol, its scaled length and the active phase index.
 * @returns The phase plan.
 */
export function PhasePlan({ protocol, resolvedMinutes, activeIndex }: PhasePlanProps) {
  return (
    <section className="mt-10">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
        {protocol.name} · phase plan
      </h3>
      <ol className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
        {protocol.phases.map((phase, index) => (
          <li
            key={`${phase.name}-${index}`}
            aria-current={index === activeIndex ? "step" : undefined}
            className={`flex flex-wrap items-center gap-4 px-4 py-3 transition-colors ${
              index === activeIndex ? "bg-surface-2" : "bg-surface"
            }`}
          >
            <span
              aria-hidden="true"
              className={`font-mono text-xs ${
                index === activeIndex ? "text-accent" : "text-muted"
              }`}
            >
              {index === activeIndex ? "▶" : index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{phase.name}</p>
              <p className="truncate text-xs text-muted">{phase.description}</p>
            </div>
            <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
              {bandForBeat(phase.frequencies.beat_hz)}
            </span>
            <div className="w-auto text-right font-mono text-xs text-muted sm:w-28">
              {phase.frequencies.beat_hz} / {phase.frequencies.carrier_hz} Hz
            </div>
            <div className="w-auto text-right text-xs text-muted sm:w-16">
              {fmtMinutes(scaledPhaseMinutes(phase, protocol, resolvedMinutes))}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
