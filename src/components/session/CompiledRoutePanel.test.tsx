// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the compiled route and its custody records
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DeliveryReceipt, PersonalConstraintResult } from "@/lib/api";
import type { ListeningClient } from "@/lib/listening-client";

const playerMock = vi.hoisted(() => ({
  src: null as string | null,
  prepareSource: undefined as ((intent: string) => unknown) | undefined,
  onAudioClock: undefined as ((reader: (() => unknown) | null) => void) | undefined,
  onPlay: undefined as (() => void) | undefined,
  onStop: undefined as (() => void) | undefined,
  onEnded: undefined as (() => void) | undefined,
}));
const visualMock = vi.hoisted(() => ({
  audioClock: undefined as (() => unknown) | undefined,
}));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({
    src,
    prepareSource,
    onAudioClock,
    mediaTitle,
    onPlay,
    onStop,
    onEnded,
  }: {
    src: string;
    prepareSource?: (intent: string) => unknown;
    onAudioClock?: (reader: (() => unknown) | null) => void;
    mediaTitle?: string;
    onPlay?: () => void;
    onStop?: () => void;
    onEnded?: () => void;
  }) => {
    playerMock.src = src;
    playerMock.prepareSource = prepareSource;
    playerMock.onAudioClock = onAudioClock;
    playerMock.onPlay = onPlay;
    playerMock.onStop = onStop;
    playerMock.onEnded = onEnded;
    return <div data-testid="player" data-media-title={mediaTitle}>{src}</div>;
  },
}));
vi.mock("@/components/VisualDoseRuntime", () => ({
  VisualDoseRuntime: ({ audioClock }: { audioClock?: () => unknown }) => {
    visualMock.audioClock = audioClock;
    return <div data-testid="visual-runtime" />;
  },
}));
vi.mock("@/components/DeliveryExplanation", () => ({
  DeliveryExplanation: () => <div data-testid="explanation" />,
}));

import { CompiledRoutePanel } from "@/components/session/CompiledRoutePanel";

const COMPILED = {
  duration_ns: 300_000_000_000,
  modalities: ["audio_air"],
  routes: [
    {
      channel_id: "audio.main",
      modality_id: "audio_air",
      site_id: "ears",
      actuator_id: "audio.out",
      physical_channel_ids: ["left", "right"],
    },
  ],
  substitutions: [],
  warnings: [],
} as unknown as PersonalConstraintResult;

const RECEIPT = {
  receipt_id: "delivery.1",
  event_count: 2,
  reconciliation: { status: "partial", channels: [] },
} as unknown as DeliveryReceipt;

const listening = { stream: vi.fn() } as unknown as ListeningClient;

function panel(overrides: Partial<Parameters<typeof CompiledRoutePanel>[0]> = {}) {
  return (
    <CompiledRoutePanel
      compiled={COMPILED}
      compiledSrc={null}
      receipt={null}
      receiptError={null}
      historyId={null}
      historyError={null}
      awardNotice={null}
      deliveryStatus="Compiled and ready. Playback has not started."
      compileRequest={null}
      hasCandidate
      capability={null}
      qualification={null}
      readiness={null}
      visualCalibrations={[]}
      evidenceGraphs={[]}
      evidenceState="ready"
      accountId="1"
      listening={listening}
      onPlay={vi.fn()}
      onStop={vi.fn()}
      onEnded={vi.fn()}
      onVisualDelivered={vi.fn()}
      onVisualStopped={vi.fn()}
      {...overrides}
    />
  );
}

beforeEach(() => {
  playerMock.src = null;
  playerMock.prepareSource = undefined;
  playerMock.onPlay = undefined;
  playerMock.onStop = undefined;
  playerMock.onEnded = undefined;
});
afterEach(cleanup);

describe("CompiledRoutePanel", () => {
  it("describes the compiled route in minutes, modalities and channels", () => {
    render(panel());
    expect(screen.getByRole("heading", { name: "Compiled route" })).toBeInTheDocument();
    expect(screen.getByText("5.0 min · audio_air")).toBeInTheDocument();
    expect(screen.getByRole("listitem")).toHaveTextContent(
      "audio air at ears via left, right",
    );
  });

  it("omits the route path when no physical channel is bound", () => {
    render(
      panel({
        compiled: {
          ...COMPILED,
          routes: [{ ...COMPILED.routes[0], physical_channel_ids: [] }],
        } as unknown as PersonalConstraintResult,
      }),
    );
    expect(screen.getByRole("listitem")).toHaveTextContent("audio air at ears");
    expect(screen.getByRole("listitem")).not.toHaveTextContent("via");
  });

  it("surfaces substitutions and warnings the compiler declared", () => {
    render(
      panel({
        compiled: {
          ...COMPILED,
          substitutions: ["bone conduction"],
          warnings: ["reduced headroom"],
        } as unknown as PersonalConstraintResult,
      }),
    );
    expect(screen.getByText("Substitutions: bone conduction")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Warnings: reduced headroom");
  });

  it("reports the delivery status politely and the receipt separately", () => {
    render(panel({ receipt: RECEIPT }));
    expect(screen.getByText("Compiled and ready. Playback has not started.")).toBeInTheDocument();
    expect(screen.getByText("Receipt partial · 2 events")).toBeInTheDocument();
  });

  it("keeps a receipt failure visible as its own alert", () => {
    render(panel({ receiptError: "Local playback is not confirmed by a server receipt." }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Local playback is not confirmed by a server receipt.",
    );
  });

  it("links a retained history record, and names a retention failure", () => {
    const { rerender } = render(panel({ historyId: "history.1" }));
    expect(screen.getByRole("link", { name: "Open history" })).toHaveAttribute(
      "href",
      "/history#history.1",
    );
    rerender(panel({ historyError: "The receipt exists, but this session could not be added to history." }));
    expect(screen.getByRole("alert")).toHaveTextContent("could not be added to history");
  });

  it("reports the reward outcome politely with a link to rewards", () => {
    render(panel({ awardNotice: "Session time recorded: 5 min, +50 XP, +1 coins." }));
    expect(screen.getByText(/Session time recorded: 5 min/)).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("link", { name: "Rewards" })).toHaveAttribute("href", "/rewards");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says plainly that compilation is not delivery when no player is bound", () => {
    render(panel());
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
    expect(
      screen.getByText(/No digest-bound local player is available/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Compilation does not imply delivery/)).toBeInTheDocument();
  });

  it("reports local play, stop and completion from the bound player", () => {
    const onPlay = vi.fn();
    const onStop = vi.fn();
    const onEnded = vi.fn();
    render(
      panel({ compiledSrc: "/api/v1/stream/audio?token=t", onPlay, onStop, onEnded }),
    );
    expect(screen.getByTestId("player")).toHaveTextContent("/api/v1/stream/audio?token=t");
    expect(screen.getByTestId("player")).toHaveAttribute("data-media-title", "Compiled session");
    act(() => playerMock.onPlay?.());
    act(() => playerMock.onStop?.());
    act(() => playerMock.onEnded?.());
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledTimes(1);
  });

  it("prepares the compiled source through the account's listening client", () => {
    render(panel({ compiledSrc: "/api/v1/stream/audio?token=t" }));
    playerMock.prepareSource?.("intent-1");
    expect(listening.stream).toHaveBeenCalledWith("intent-1", "/api/v1/stream/audio?token=t");
  });

  it("mounts the visual runtime only for a route that emits light", () => {
    const { rerender } = render(panel());
    expect(screen.queryByTestId("visual-runtime")).not.toBeInTheDocument();
    rerender(
      panel({
        compiled: {
          ...COMPILED,
          modalities: ["audio_air", "visual_display"],
        } as unknown as PersonalConstraintResult,
      }),
    );
    expect(screen.getByTestId("visual-runtime")).toBeInTheDocument();
  });

  it("explains delivery only once a compile request and setup are both known", () => {
    const { rerender } = render(panel());
    expect(screen.queryByTestId("explanation")).not.toBeInTheDocument();
    rerender(
      panel({
        compileRequest: { requested_at: "2026-08-11T12:01:00Z" } as never,
        hasCandidate: false,
      }),
    );
    expect(screen.queryByTestId("explanation")).not.toBeInTheDocument();
    rerender(
      panel({ compileRequest: { requested_at: "2026-08-11T12:01:00Z" } as never }),
    );
    expect(screen.getByTestId("explanation")).toBeInTheDocument();
  });

  it("bridges the bound player's audio output clock into the visual runtime", () => {
    render(
      panel({
        compiledSrc: "/api/v1/stream/audio?token=t",
        compiled: {
          ...COMPILED,
          modalities: ["audio_air", "visual_display"],
        } as unknown as PersonalConstraintResult,
      }),
    );
    expect(visualMock.audioClock?.()).toBeNull();
    const snap = { playing: true, contextTimeS: 3.5 };
    act(() => playerMock.onAudioClock?.(() => snap));
    expect(visualMock.audioClock?.()).toBe(snap);
    act(() => playerMock.onAudioClock?.(null));
    expect(visualMock.audioClock?.()).toBeNull();
  });
});
