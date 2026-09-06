// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the scaled phase plan
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Protocol, ProtocolPhase } from "@/lib/api";
import { PhasePlan } from "@/components/session/PhasePlan";

function phase(name: string, minutes: number, beat: number): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: minutes,
    description: `${name} detail`,
    frequencies: {
      carrier_hz: 200,
      beat_hz: beat,
      modulation_depth: 0.5,
      pan_frequency: 0.1,
      volume: 0.7,
    },
    transition_time_seconds: 30,
  };
}

const FOCUS: Protocol = {
  id: "deep_focus",
  name: "Deep Focus & Flow",
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [phase("Warm-up", 10, 10), phase("Flow", 40, 18), phase("Cooldown", 10, 10)],
};

afterEach(cleanup);

describe("PhasePlan", () => {
  it("shows each phase at its scaled duration, not the natural one", () => {
    render(<PhasePlan protocol={FOCUS} resolvedMinutes={6} activeIndex={-1} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("1 min");
    expect(rows[1]).toHaveTextContent("4 min");
  });

  it("reads sub-minute scaled phases in seconds", () => {
    render(<PhasePlan protocol={FOCUS} resolvedMinutes={3} activeIndex={-1} />);
    expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("30 s");
  });

  it("marks only the phase playing now as the current step", () => {
    render(<PhasePlan protocol={FOCUS} resolvedMinutes={6} activeIndex={1} />);
    const rows = screen.getAllByRole("listitem");
    expect(rows[1]).toHaveAttribute("aria-current", "step");
    expect(rows[0]).not.toHaveAttribute("aria-current");
    expect(rows[2]).not.toHaveAttribute("aria-current");
  });

  it("names the protocol and carries each phase's own frequencies", () => {
    render(<PhasePlan protocol={FOCUS} resolvedMinutes={6} activeIndex={-1} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Deep Focus & Flow · phase plan");
    expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("18 / 200 Hz");
    expect(screen.getAllByRole("listitem")[1]).toHaveTextContent("Flow detail");
  });
});
