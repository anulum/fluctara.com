// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for HostAdaptCard
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/api";
import { togetherMessages } from "@/lib/together/messages";
import { HostAdaptCard } from "./HostAdaptCard";

const en = togetherMessages("en");

const PROTOCOLS: Protocol[] = [
  {
    id: "calm-alpha",
    name: "Calm Alpha",
    category: "focus",
    difficulty: "beginner",
    total_duration_minutes: 15,
    phases: [],
    popularity_score: 10,
  },
  {
    id: "deep-theta",
    name: "Deep Theta",
    category: "rest",
    difficulty: "intermediate",
    total_duration_minutes: 20,
    phases: [],
    popularity_score: 8,
  },
];

describe("HostAdaptCard", () => {
  afterEach(() => {
    cleanup();
  });

  it("submits intensity-only without protocol or lead_seconds and ignores no-op submit", () => {
    const onAdapt = vi.fn();
    const { container } = render(
      <HostAdaptCard
        currentProtocolId="calm-alpha"
        currentIntensity={1}
        protocols={PROTOCOLS}
        busy={false}
        onAdapt={onAdapt}
        messages={en}
      />,
    );

    const submit = screen.getByRole("button", { name: en.adaptApplyButton });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(container.querySelector("form")!);
    expect(onAdapt).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(en.adaptIntensityLabel), { target: { value: "0.7" } });
    expect(screen.getByTestId("adapt-intensity-value").textContent).toBe("0.7×");
    expect(screen.queryByLabelText(en.leadSecondsLabel)).toBeNull();

    fireEvent.click(submit);
    expect(onAdapt).toHaveBeenCalledWith({ intensity: 0.7 });
  });

  it("submits protocol-only and combined protocol+intensity with clamped lead seconds", () => {
    const onAdapt = vi.fn();
    render(
      <HostAdaptCard
        currentProtocolId="calm-alpha"
        currentIntensity={1}
        protocols={PROTOCOLS}
        busy={false}
        onAdapt={onAdapt}
        messages={en}
      />,
    );

    fireEvent.change(screen.getByLabelText(en.adaptProtocolLabel), {
      target: { value: "deep-theta" },
    });
    fireEvent.change(screen.getByLabelText(en.leadSecondsLabel), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: en.adaptApplyButton }));
    expect(onAdapt).toHaveBeenCalledWith({ protocolId: "deep-theta", leadSeconds: 30 });

    fireEvent.change(screen.getByLabelText(en.adaptProtocolLabel), {
      target: { value: "deep-theta" },
    });
    fireEvent.change(screen.getByLabelText(en.adaptIntensityLabel), { target: { value: "1.3" } });
    fireEvent.change(screen.getByLabelText(en.leadSecondsLabel), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: en.adaptApplyButton }));
    expect(onAdapt).toHaveBeenLastCalledWith({
      protocolId: "deep-theta",
      intensity: 1.3,
      leadSeconds: 2,
    });
  });

  it("handles rooms without protocols and disables submit while busy", () => {
    const onAdapt = vi.fn();
    render(
      <HostAdaptCard
        currentProtocolId={null}
        currentIntensity={1}
        protocols={[]}
        busy
        onAdapt={onAdapt}
        messages={en}
      />,
    );

    expect(screen.queryByLabelText(en.adaptProtocolLabel)).toBeNull();
    fireEvent.change(screen.getByLabelText(en.adaptIntensityLabel), { target: { value: "1.2" } });
    expect(
      (screen.getByRole("button", { name: en.adaptApplyButton }) as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
