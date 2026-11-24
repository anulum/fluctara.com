// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the session history + replay screen
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  listSessions: vi.fn(),
  sessionRecording: vi.fn(),
  deleteSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import SessionsHistoryPage from "./page";

function sample(t_s: number, evs_score: number | null, verified: boolean, hr: number | null) {
  return {
    t_s,
    evs_score,
    evs_verified: verified,
    phase_name: null,
    target_hz: null,
    carrier_hz: null,
    intensity: null,
    hrv_rmssd: null,
    hrv_coherence: null,
    heart_rate: hr,
    eeg_delta: null,
    eeg_theta: null,
    eeg_alpha: null,
    eeg_beta: null,
    eeg_gamma: null,
    extra: {},
  };
}

const SESSIONS = [
  {
    id: "s1",
    created_at: "2026-06-20T10:00:00Z",
    updated_at: "2026-06-20T10:10:00Z",
    protocol_id: "deep_focus",
    duration_s: 600,
    evs_grade: "A",
    evs_avg: 84,
    evs_peak: 92,
    state: {},
  },
  {
    id: "s2",
    created_at: "2026-06-19T09:00:00Z",
    updated_at: "2026-06-19T09:02:00Z",
    protocol_id: null,
    duration_s: 120,
    evs_grade: null,
    evs_avg: null,
    evs_peak: null,
    state: {},
  },
];

const RECORDING = {
  session_id: "s1",
  sample_count: 3,
  duration_s: 10,
  samples: [
    sample(0, 60, false, 70),
    sample(5, 80, true, 72),
    sample(10, 90, true, 68),
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  Object.values(apiMock).forEach((f) => f.mockReset());
  apiMock.listSessions.mockResolvedValue(SESSIONS);
  apiMock.sessionRecording.mockResolvedValue(RECORDING);
  apiMock.deleteSession.mockResolvedValue({ status: "deleted" });
});
afterEach(() => cleanup());

function rowFor(name: string) {
  return screen.getByText(name).closest("li") as HTMLElement;
}

describe("SessionsHistoryPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    render(<SessionsHistoryPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("shows a loader until hydrated", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<SessionsHistoryPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("lists the caller's sessions newest first", async () => {
    render(<SessionsHistoryPage />);
    expect(await screen.findByText("deep_focus")).toBeInTheDocument();
    expect(screen.getByText("A")).toBeInTheDocument();
    // A session with no protocol falls back to a neutral label.
    expect(screen.getByText("Session")).toBeInTheDocument();
  });

  it("shows an empty state when there are no sessions", async () => {
    apiMock.listSessions.mockResolvedValue([]);
    render(<SessionsHistoryPage />);
    expect(
      await screen.findByText("No sessions yet — your completed sessions will appear here."),
    ).toBeInTheDocument();
  });

  it("replays a session's EVS trace and aggregates", async () => {
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    await waitFor(() => expect(apiMock.sessionRecording).toHaveBeenCalledWith("s1"));
    expect(await screen.findByLabelText("EVS score over the session")).toBeInTheDocument();
    // Peak EVS = 90, verified 2/3 ≈ 67%, mean HR 70.
    expect(screen.getByText("90")).toBeInTheDocument();
    expect(screen.getByText("67%")).toBeInTheDocument();
    expect(screen.getByText("Mean heart rate 70 bpm")).toBeInTheDocument();
  });

  it("reports honestly when a session has no recorded telemetry", async () => {
    apiMock.sessionRecording.mockResolvedValue({
      session_id: "s2",
      sample_count: 0,
      duration_s: 0,
      samples: [],
    });
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("Session");
    await user.click(within(rowFor("Session")).getByRole("button", { name: "Replay" }));
    expect(
      await screen.findByText("No telemetry was recorded for this session."),
    ).toBeInTheDocument();
  });

  it("notes when a recording is too short to trace", async () => {
    apiMock.sessionRecording.mockResolvedValue({
      session_id: "s1",
      sample_count: 1,
      duration_s: 5,
      samples: [sample(0, 50, false, null)],
    });
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    expect(
      await screen.findByText("Not enough score samples to draw a trace."),
    ).toBeInTheDocument();
  });

  it("deletes a session and removes it from the list", async () => {
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(
      screen.getByRole("button", { name: "Delete session deep_focus" }),
    );
    expect(apiMock.deleteSession).toHaveBeenCalledWith("s1");
    await waitFor(() => expect(screen.queryByText("deep_focus")).not.toBeInTheDocument());
  });

  it("clears the open replay when the shown session is deleted", async () => {
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    await screen.findByLabelText("EVS score over the session");
    await user.click(
      screen.getByRole("button", { name: "Delete session deep_focus" }),
    );
    await waitFor(() => expect(screen.queryByText("deep_focus")).not.toBeInTheDocument());
    expect(
      screen.queryByLabelText("EVS score over the session"),
    ).not.toBeInTheDocument();
  });

  it("keeps the row and reports an error if delete fails", async () => {
    apiMock.deleteSession.mockRejectedValueOnce(new Error("delete failed"));
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(
      screen.getByRole("button", { name: "Delete session deep_focus" }),
    );
    expect(await screen.findByText("delete failed")).toBeInTheDocument();
    expect(screen.getByText("deep_focus")).toBeInTheDocument();
  });

  it("surfaces a load error", async () => {
    apiMock.listSessions.mockRejectedValueOnce(new Error("offline"));
    render(<SessionsHistoryPage />);
    expect(await screen.findByText("offline")).toBeInTheDocument();
  });

  it("surfaces a recording load error", async () => {
    apiMock.sessionRecording.mockRejectedValueOnce(new Error("recording gone"));
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    expect(await screen.findByText("recording gone")).toBeInTheDocument();
  });

  it("uses fallback messages when API calls reject with non-Error values", async () => {
    apiMock.listSessions.mockRejectedValueOnce("network");
    const first = render(<SessionsHistoryPage />);
    expect(await screen.findByText("Could not load sessions")).toBeInTheDocument();
    first.unmount();

    apiMock.listSessions.mockResolvedValueOnce(SESSIONS);
    apiMock.sessionRecording.mockRejectedValueOnce("bad-rec");
    apiMock.deleteSession.mockRejectedValueOnce("bad-del");
    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");
    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    expect(await screen.findByText("Could not load the recording")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete session deep_focus" }));
    expect(await screen.findByText("Could not delete the session")).toBeInTheDocument();
  });

  it("discards a slower replay response and rejection when switching sessions", async () => {
    let resolveSlow!: (v: typeof RECORDING) => void;
    const slowS1 = new Promise<typeof RECORDING>((r) => {
      resolveSlow = r;
    });
    const fastS2 = {
      session_id: "s2",
      sample_count: 2,
      duration_s: 10,
      samples: [sample(0, 38, false, 54), sample(10, 42, true, 56)],
    };
    apiMock.sessionRecording.mockReturnValueOnce(slowS1).mockResolvedValueOnce(fastS2);

    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");

    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    await user.click(within(rowFor("Session")).getByRole("button", { name: "Replay" }));
    expect(await screen.findByText("Mean heart rate 55 bpm")).toBeInTheDocument();

    await act(async () => {
      resolveSlow(RECORDING);
      await slowS1;
    });
    expect(screen.getByText("Mean heart rate 55 bpm")).toBeInTheDocument();
    expect(screen.queryByText("Mean heart rate 70 bpm")).not.toBeInTheDocument();

    // Now test a stale rejection arriving after a newer replay has already succeeded.
    let rejectSlow!: (e: Error) => void;
    const failingS1 = new Promise<typeof RECORDING>((_res, rej) => {
      rejectSlow = rej;
    });
    apiMock.sessionRecording.mockReturnValueOnce(failingS1).mockResolvedValueOnce(fastS2);

    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    await user.click(within(rowFor("Session")).getByRole("button", { name: "Replay" }));
    expect(await screen.findByText("Mean heart rate 55 bpm")).toBeInTheDocument();

    await act(async () => {
      rejectSlow(new Error("stale replay boom"));
      await failingS1.catch(() => {});
    });
    expect(screen.queryByText("stale replay boom")).not.toBeInTheDocument();
    expect(screen.getByText("Mean heart rate 55 bpm")).toBeInTheDocument();
  });

  it("discards an in-flight replay rejection when the selected session is deleted", async () => {
    let rejectRec!: (e: Error) => void;
    const pendingRec = new Promise<typeof RECORDING>((_res, rej) => {
      rejectRec = rej;
    });
    apiMock.sessionRecording.mockReturnValueOnce(pendingRec);

    const user = userEvent.setup();
    render(<SessionsHistoryPage />);
    await screen.findByText("deep_focus");

    await user.click(within(rowFor("deep_focus")).getByRole("button", { name: "Replay" }));
    expect(screen.getByText("Loading recording…")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete session deep_focus" }));
    await waitFor(() => expect(screen.queryByText("deep_focus")).not.toBeInTheDocument());

    await act(async () => {
      rejectRec(new Error("deleted session recording failed"));
      await pendingRec.catch(() => {});
    });
    expect(screen.queryByText("deleted session recording failed")).not.toBeInTheDocument();
  });

  it("discards stale session list responses and errors after an account switch", async () => {
    let resolveUser1!: (v: typeof SESSIONS) => void;
    const pendingUser1 = new Promise<typeof SESSIONS>((r) => {
      resolveUser1 = r;
    });
    const user2Sessions = [
      {
        ...SESSIONS[0],
        id: "u2-s1",
        protocol_id: "calm_breath",
      },
    ];
    apiMock.listSessions.mockReturnValueOnce(pendingUser1).mockResolvedValueOnce(user2Sessions);

    const { rerender } = render(<SessionsHistoryPage />);
    authState.user = { id: "2" };
    rerender(<SessionsHistoryPage />);
    expect(await screen.findByText("calm_breath")).toBeInTheDocument();

    await act(async () => {
      resolveUser1(SESSIONS);
      await pendingUser1;
    });
    expect(screen.getByText("calm_breath")).toBeInTheDocument();
    expect(screen.queryByText("deep_focus")).not.toBeInTheDocument();

    // Also ignore a stale list rejection after switching accounts again.
    let rejectUser2!: (e: Error) => void;
    const failingUser2 = new Promise<typeof SESSIONS>((_res, rej) => {
      rejectUser2 = rej;
    });
    apiMock.listSessions.mockReturnValueOnce(failingUser2).mockResolvedValueOnce(user2Sessions);
    authState.user = { id: "3" };
    rerender(<SessionsHistoryPage />);
    authState.user = { id: "4" };
    rerender(<SessionsHistoryPage />);
    expect(await screen.findByText("calm_breath")).toBeInTheDocument();

    await act(async () => {
      rejectUser2(new Error("stale account error"));
      await failingUser2.catch(() => {});
    });
    expect(screen.queryByText("stale account error")).not.toBeInTheDocument();
  });
});
