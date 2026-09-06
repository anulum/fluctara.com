// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol catalogue grid and its recovery path
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Protocol, ProtocolPhase } from "@/lib/api";
import { ProtocolPicker } from "@/components/session/ProtocolPicker";

function phase(name: string, minutes: number, beat: number): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: minutes,
    description: "",
    frequencies: {
      carrier_hz: 220,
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
  category: "deep_focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [phase("Warm-up", 10, 10), phase("Flow", 40, 18)],
};

const EMPTY: Protocol = { ...FOCUS, id: "empty", name: "Empty", phases: [] };

afterEach(cleanup);

describe("ProtocolPicker", () => {
  it("shows a loading state instead of an empty catalogue", () => {
    render(
      <ProtocolPicker
        protocols={[]}
        loading
        error={null}
        selectedId={null}
        onRetry={vi.fn()}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading protocols…");
  });

  it("states each protocol's own target band, taken from its longest phase", () => {
    render(
      <ProtocolPicker
        protocols={[FOCUS]}
        loading={false}
        error={null}
        selectedId={null}
        onRetry={vi.fn()}
        onSelect={vi.fn()}
      />,
    );
    const card = screen.getByRole("button", { name: /Deep Focus & Flow/ });
    expect(card).toHaveTextContent("18 Hz beat · 220 Hz carrier");
    expect(card).toHaveTextContent("deep focus · 2 phases · 60 min · intermediate");
  });

  it("shows an em dash band for a protocol that declares no phases", () => {
    render(
      <ProtocolPicker
        protocols={[EMPTY]}
        loading={false}
        error={null}
        selectedId={null}
        onRetry={vi.fn()}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /Empty/ })).toHaveTextContent("—");
  });

  it("marks the selected protocol and reports a new selection", async () => {
    const onSelect = vi.fn();
    const user = userEvent.setup();
    render(
      <ProtocolPicker
        protocols={[FOCUS]}
        loading={false}
        error={null}
        selectedId="deep_focus"
        onRetry={vi.fn()}
        onSelect={onSelect}
      />,
    );
    const card = screen.getByRole("button", { name: /Deep Focus & Flow/ });
    expect(card).toHaveAttribute("aria-pressed", "true");
    await user.click(card);
    expect(onSelect).toHaveBeenCalledWith(FOCUS);
  });

  it("offers a retry only when the catalogue is genuinely empty", async () => {
    const onRetry = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <ProtocolPicker
        protocols={[]}
        loading={false}
        error="catalogue offline"
        selectedId={null}
        onRetry={onRetry}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("catalogue offline");
    await user.click(screen.getByRole("button", { name: "Retry protocols" }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    rerender(
      <ProtocolPicker
        protocols={[FOCUS]}
        loading={false}
        error="Invalid or expired token"
        selectedId={null}
        onRetry={onRetry}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Invalid or expired token");
    expect(screen.queryByRole("button", { name: "Retry protocols" })).not.toBeInTheDocument();
  });
});
