// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the independent no-device playback panel
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Protocol, ProtocolPhase } from "@/lib/api";
import type { ListeningClient } from "@/lib/listening-client";

const playerMock = vi.hoisted(() => ({
  src: null as string | null,
  prepareSource: undefined as ((intent: string) => unknown) | undefined,
  onTimeUpdate: undefined as ((seconds: number) => void) | undefined,
  onEnded: undefined as (() => void) | undefined,
  autoPlay: false,
}));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({
    src,
    prepareSource,
    autoPlay,
    mediaTitle,
    onTimeUpdate,
    onEnded,
  }: {
    src: string;
    prepareSource?: (intent: string) => unknown;
    autoPlay?: boolean;
    mediaTitle?: string;
    onTimeUpdate?: (seconds: number) => void;
    onEnded?: () => void;
  }) => {
    playerMock.src = src;
    playerMock.prepareSource = prepareSource;
    playerMock.autoPlay = Boolean(autoPlay);
    playerMock.onTimeUpdate = onTimeUpdate;
    playerMock.onEnded = onEnded;
    return <div data-testid="player" data-media-title={mediaTitle}>{src}</div>;
  },
}));

import { NowPlaying } from "@/components/session/NowPlaying";

function phase(name: string, beat: number, carrier: number): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: 10,
    description: "",
    frequencies: {
      carrier_hz: carrier,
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
  phases: [phase("Warm-up", 10, 200), phase("Flow", 18, 220)],
};

const listening = { stream: vi.fn() } as unknown as ListeningClient;

function panel(overrides: Partial<Parameters<typeof NowPlaying>[0]> = {}) {
  return (
    <NowPlaying
      protocol={FOCUS}
      resolvedMinutes={5}
      activePhase={null}
      elapsed={0}
      generating={false}
      src={null}
      accountId="1"
      listening={listening}
      onCancel={vi.fn()}
      onTimeUpdate={vi.fn()}
      onEnded={vi.fn()}
      {...overrides}
    />
  );
}

beforeEach(() => {
  playerMock.src = null;
  playerMock.prepareSource = undefined;
  playerMock.onTimeUpdate = undefined;
  playerMock.onEnded = undefined;
  playerMock.autoPlay = false;
});
afterEach(cleanup);

describe("NowPlaying", () => {
  it("summarises the session before any phase is playing", () => {
    render(panel());
    expect(screen.getByText("Deep Focus & Flow")).toBeInTheDocument();
    expect(screen.getByText("5 min · 2 phases")).toBeInTheDocument();
    expect(screen.getByText("Phases")).toBeInTheDocument();
    expect(screen.getByText("deep focus")).toBeInTheDocument();
  });

  it("shows the playing phase's own frequencies and clock", () => {
    render(panel({ activePhase: FOCUS.phases[1], elapsed: 95 }));
    expect(screen.getByText("Flow · 1:35 / 5:00")).toBeInTheDocument();
    expect(screen.getByText("18")).toBeInTheDocument();
    expect(screen.getByText("220")).toBeInTheDocument();
    expect(screen.getByText("Beat Hz")).toBeInTheDocument();
  });

  it("says a session is being prepared and offers a cancel", async () => {
    const onCancel = vi.fn();
    const user = userEvent.setup();
    render(panel({ generating: true, onCancel }));
    expect(screen.getByText("Preparing session…")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel preparation" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("offers no cancel once preparation has finished", () => {
    render(panel({ src: "/api/v1/stream/audio?token=t" }));
    expect(
      screen.queryByRole("button", { name: "Cancel preparation" }),
    ).not.toBeInTheDocument();
  });

  it("mounts no player until a signed stream exists", () => {
    render(panel());
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
  });

  it("hands the signed stream to the shared player and starts it", () => {
    render(panel({ src: "/api/v1/stream/audio?token=t" }));
    expect(screen.getByTestId("player")).toHaveTextContent("/api/v1/stream/audio?token=t");
    expect(screen.getByTestId("player")).toHaveAttribute("data-media-title", "Deep Focus & Flow");
    expect(playerMock.autoPlay).toBe(true);
  });

  it("prepares the source through the account's listening client", () => {
    render(panel({ src: "/api/v1/stream/audio?token=t" }));
    playerMock.prepareSource?.("intent-1");
    expect(listening.stream).toHaveBeenCalledWith("intent-1", "/api/v1/stream/audio?token=t");
  });

  it("reports playback progress and completion", () => {
    const onTimeUpdate = vi.fn();
    const onEnded = vi.fn();
    render(panel({ src: "/api/v1/stream/audio?token=t", onTimeUpdate, onEnded }));
    act(() => playerMock.onTimeUpdate?.(42));
    expect(onTimeUpdate).toHaveBeenCalledWith(42);
    act(() => playerMock.onEnded?.());
    expect(onEnded).toHaveBeenCalledTimes(1);
  });
});
