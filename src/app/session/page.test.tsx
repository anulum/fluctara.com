// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session screen (protocol picker + multi-phase player)
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Protocol, ProtocolPhase } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const apiMock = vi.hoisted(() => ({
  protocols: vi.fn(),
  getStreamToken: vi.fn(),
}));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));

const playerMock = vi.hoisted(() => ({
  src: null as string | null,
  onTimeUpdate: undefined as ((t: number) => void) | undefined,
  onEnded: undefined as (() => void) | undefined,
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/components/AudioPlayer", () => ({
  AudioPlayer: ({
    src,
    onTimeUpdate,
    onEnded,
  }: {
    src: string | null;
    autoPlay?: boolean;
    onTimeUpdate?: (t: number) => void;
    onEnded?: () => void;
  }) => {
    playerMock.src = src;
    playerMock.onTimeUpdate = onTimeUpdate;
    playerMock.onEnded = onEnded;
    return <div data-testid="player">{src}</div>;
  },
}));
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return { ...actual, api: apiMock };
});

import SessionPage, { activePhaseIndex, fmtClock } from "./page";

function phase(
  name: string,
  minutes: number,
  carrier: number,
  beat: number,
  description = "",
): ProtocolPhase {
  return {
    name,
    phase_type: "main",
    duration_minutes: minutes,
    description,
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
  category: "focus",
  difficulty: "intermediate",
  total_duration_minutes: 60,
  popularity_score: 92,
  phases: [
    phase("Warm-up", 10, 200, 10, "Alpha ramp"),
    phase("Flow", 40, 220, 18, "Beta focus"),
    phase("Cooldown", 10, 210, 10, "Alpha return"),
  ],
};

const NAP: Protocol = {
  id: "power_nap",
  name: "Power Nap",
  category: "sleep",
  difficulty: "beginner",
  total_duration_minutes: 20,
  popularity_score: 70,
  phases: [phase("Drop", 20, 285, 2.5, "Delta")],
};

/** Drive the shared player's time callback the way real playback would. */
function seek(seconds: number) {
  if (!playerMock.onTimeUpdate) throw new Error("player not mounted");
  act(() => playerMock.onTimeUpdate?.(seconds));
}

beforeEach(() => {
  router.replace.mockReset();
  playerMock.src = null;
  playerMock.onTimeUpdate = undefined;
  playerMock.onEnded = undefined;
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.protocols.mockReset().mockResolvedValue({ protocols: [FOCUS, NAP], total: 2 });
  apiMock.getStreamToken.mockResolvedValue({
    token: "t",
    url: "/api/v1/stream/audio?token=t",
    expires_in: 21600,
    content_type: "audio/wav",
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SessionPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<SessionPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting an unresolved session", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SessionPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("sorts protocols by popularity and shows the engine's target band", async () => {
    render(<SessionPage />);
    const high = await screen.findByText("Deep Focus & Flow");
    const low = screen.getByText("Power Nap");
    expect(
      high.compareDocumentPosition(low) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    // Target (longest) phase of FOCUS is the 40-min Beta flow.
    expect(screen.getByText("18 Hz beat · 220 Hz carrier")).toBeInTheDocument();
  });

  it("renders a full multi-phase session at the default length on selection", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    // At t=0 the first phase is active; the player shows it with the clock.
    expect(await screen.findByText(/Warm-up · 0:00 \/ 5:00/)).toBeInTheDocument();
  });

  it("parks the clock at full length when playback ends", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Warm-up · 0:00/)).toBeInTheDocument();
    act(() => playerMock.onEnded?.());
    // The final phase stays active with the clock parked at the full length.
    expect(await screen.findByText(/Cooldown · 5:00 \/ 5:00/)).toBeInTheDocument();
  });

  it("advances the active phase and clock as playback progresses", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    // FOCUS at 5 min: phase boundaries 50 s / 250 s / 300 s. 100 s → "Flow".
    seek(100);
    expect(await screen.findByText(/Flow · 1:40 \/ 5:00/)).toBeInTheDocument();
    const flowRow = screen.getByText("Flow").closest("li");
    expect(flowRow).toHaveAttribute("aria-current", "step");
  });

  it("uses the chosen session length for the render duration", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "2 min" }));
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      120,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
  });

  it("renders the full natural length when 'Full' is chosen", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "Full" }));
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    // FOCUS natural length is 60 minutes → 3600 s.
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      3600,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    expect(await screen.findByText(/Warm-up · 0:00 \/ 60:00/)).toBeInTheDocument();
  });

  it("renders at the selected audio quality", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.selectOptions(await screen.findByLabelText("Quality"), "Max");
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(apiMock.getStreamToken).toHaveBeenCalledWith(
      "deep_focus",
      300,
      { sample_rate: 192000, bit_depth: 32 },
      expect.any(AbortSignal),
    );
  });

  it("shows the phase plan with scaled per-phase durations", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText("Flow")).toBeInTheDocument();
    // 10/60 of a 5-min session → 50 s (Warm-up + Cooldown); 40/60 → 3.3 min.
    expect(screen.getAllByText("50 s")).toHaveLength(2);
    expect(screen.getByText("3.3 min")).toBeInTheDocument();
  });

  it("formats whole-minute phase durations without decimals", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [
        {
          ...NAP,
          total_duration_minutes: 10,
          phases: [phase("A", 5, 200, 6), phase("B", 5, 200, 6)],
        },
      ],
      total: 1,
    });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "2 min" }));
    await user.click(await screen.findByRole("button", { name: /Power Nap/ }));
    // 5/10 of a 2-min session → exactly 1 min for both phases.
    expect(await screen.findAllByText("1 min")).toHaveLength(2);
  });

  it("guards against a zero total duration", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [{ ...NAP, total_duration_minutes: 0 }],
      total: 1,
    });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Power Nap/ }));
    expect(await screen.findByText("0 s")).toBeInTheDocument();
  });

  it("shows an em dash band for a protocol with no phases", async () => {
    apiMock.protocols.mockResolvedValue({
      protocols: [{ ...NAP, phases: [] }],
      total: 1,
    });
    render(<SessionPage />);
    expect(await screen.findByText("—")).toBeInTheDocument();
  });

  it("shows an error when protocols fail to load", async () => {
    apiMock.protocols.mockRejectedValue(new Error("protocols down"));
    render(<SessionPage />);
    expect(await screen.findByText("protocols down")).toBeInTheDocument();
  });

  it("recovers when a failed protocol request is retried", async () => {
    apiMock.protocols
      .mockRejectedValueOnce(new Error("protocols down"))
      .mockResolvedValueOnce({ protocols: [FOCUS], total: 1 });
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: "Retry protocols" }));
    expect(await screen.findByText("Deep Focus & Flow")).toBeInTheDocument();
    expect(apiMock.protocols).toHaveBeenCalledTimes(2);
  });

  it("shows an error when audio generation fails", async () => {
    apiMock.getStreamToken.mockRejectedValue(
      new Error("Invalid or expired token"),
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Invalid or expired token/)).toBeInTheDocument();
  });

  it("cancels in-flight preparation and ignores its late response", async () => {
    let requestSignal: AbortSignal | undefined;
    let resolveStream: ((value: {
      token: string;
      url: string;
      expires_in: number;
      content_type: string;
    }) => void) | undefined;
    apiMock.getStreamToken.mockImplementationOnce(
      (
        _protocolId: string,
        _duration: number,
        _quality: unknown,
        signal: AbortSignal,
      ) => {
        requestSignal = signal;
        return new Promise((resolve) => {
          resolveStream = resolve;
        });
      },
    );
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    await user.click(screen.getByRole("button", { name: "Cancel preparation" }));
    expect(requestSignal?.aborted).toBe(true);
    expect(screen.queryByRole("button", { name: "Cancel preparation" })).not.toBeInTheDocument();

    await act(async () => {
      resolveStream?.({
        token: "late",
        url: "/api/v1/stream/audio?token=late",
        expires_in: 21600,
        content_type: "audio/wav",
      });
    });
    expect(screen.queryByTestId("player")).not.toBeInTheDocument();
  });

  it("hands the signed stream URL to the shared player", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    const player = await screen.findByTestId("player");
    expect(player).toHaveTextContent("/api/v1/stream/audio?token=t");
  });

  it("swaps the stream when another protocol is selected", async () => {
    const user = userEvent.setup();
    render(<SessionPage />);
    await user.click(await screen.findByRole("button", { name: /Deep Focus & Flow/ }));
    expect(await screen.findByText(/Warm-up · 0:00/)).toBeInTheDocument();
    expect(apiMock.getStreamToken).toHaveBeenLastCalledWith(
      "deep_focus",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    await user.click(screen.getByRole("button", { name: /Power Nap/ }));
    expect(apiMock.getStreamToken).toHaveBeenLastCalledWith(
      "power_nap",
      300,
      { sample_rate: 44100, bit_depth: 16 },
      expect.any(AbortSignal),
    );
    expect(screen.getByTestId("player")).toBeInTheDocument();
  });
});

describe("activePhaseIndex", () => {
  it("maps elapsed time to the phase playing at that moment", () => {
    // FOCUS at 5 min → boundaries 50 s / 250 s / 300 s.
    expect(activePhaseIndex(FOCUS, 5, 0)).toBe(0);
    expect(activePhaseIndex(FOCUS, 5, 49)).toBe(0);
    expect(activePhaseIndex(FOCUS, 5, 50)).toBe(1);
    expect(activePhaseIndex(FOCUS, 5, 249)).toBe(1);
    expect(activePhaseIndex(FOCUS, 5, 250)).toBe(2);
  });

  it("clamps to the final phase once playback passes the end", () => {
    expect(activePhaseIndex(FOCUS, 5, 9999)).toBe(2);
  });

  it("returns -1 for a protocol with no phases", () => {
    expect(activePhaseIndex({ ...NAP, phases: [] }, 5, 0)).toBe(-1);
  });
});

describe("fmtClock", () => {
  it("formats seconds as m:ss and floors negatives to zero", () => {
    expect(fmtClock(0)).toBe("0:00");
    expect(fmtClock(9)).toBe("0:09");
    expect(fmtClock(100)).toBe("1:40");
    expect(fmtClock(605)).toBe("10:05");
    expect(fmtClock(-3)).toBe("0:00");
  });
});
