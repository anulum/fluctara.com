// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the rewards screen
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GamificationProgress, LeaderboardPage } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  gamificationProgress: vi.fn(),
  gamificationLevels: vi.fn(),
  gamificationLeaderboard: vi.fn(),
  leaderboardParticipation: vi.fn(),
  joinLeaderboard: vi.fn(),
  leaveLeaderboard: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import RewardsPage from "./page";

const PROGRESS: GamificationProgress = {
  user_id: "me-123456",
  xp: 150,
  level: 2,
  coins: 30,
  streak_days: 4,
  streak_best: 9,
  sessions_completed: 3,
  listening_minutes: 42,
  achievements: ["first_session"],
  skill_nodes_unlocked: [],
};
const LEVELS = {
  levels: [
    { level: 1, xp_required: 0, xp_to_next: 100 },
    { level: 2, xp_required: 100, xp_to_next: 250 },
    { level: 20, xp_required: 9000, xp_to_next: 0 },
  ],
};
const BOARD: LeaderboardPage = {
  leaderboard: [
    { rank: 1, display_name: "Calm River", xp: 500, level: 4, is_you: false },
    { rank: 2, display_name: "Tester", xp: 150, level: 2, is_you: true },
  ],
  total: 2,
  you: { rank: 2, display_name: "Tester", xp: 150, level: 2, is_you: true },
};
const OUT = { participating: false, display_name: null, joined_at: null };
const IN = { participating: true, display_name: "Tester", joined_at: "2026-09-15T12:00:00+00:00" };

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.gamificationProgress.mockReset().mockResolvedValue(PROGRESS);
  apiMock.gamificationLevels.mockReset().mockResolvedValue(LEVELS);
  apiMock.gamificationLeaderboard.mockReset().mockResolvedValue(BOARD);
  apiMock.leaderboardParticipation.mockReset().mockResolvedValue(IN);
  apiMock.joinLeaderboard.mockReset().mockResolvedValue(IN);
  apiMock.leaveLeaderboard.mockReset().mockResolvedValue(OUT);
});
afterEach(() => cleanup());

describe("RewardsPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<RewardsPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<RewardsPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders level, coins, streak and XP progress to the next level", async () => {
    render(<RewardsPage />);
    expect(await screen.findByText("30")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("(best 9)")).toBeInTheDocument();
    // The XP total appears in the level card and in the caller's leaderboard row.
    expect(screen.getAllByText("150 XP")).toHaveLength(2);
    expect(screen.getByText("50 / 250 to level 3")).toBeInTheDocument();
    // 50 of 250 into level 2 -> 20%.
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
    expect(
      screen.getByText("3 sessions completed · 42 min · 1 achievement earned"),
    ).toBeInTheDocument();
  });

  it("names a single completed session in the singular", async () => {
    apiMock.gamificationProgress.mockResolvedValue({ ...PROGRESS, sessions_completed: 1 });
    render(<RewardsPage />);
    expect(
      await screen.findByText("1 session completed · 42 min · 1 achievement earned"),
    ).toBeInTheDocument();
  });

  it("says how sessions earn XP and coins", async () => {
    render(<RewardsPage />);
    expect(
      await screen.findByText(
        /Sessions earn 10 XP per minute and a coin per 5 minutes, up to 4 hours a day/,
      ),
    ).toBeInTheDocument();
  });

  it("renders the leaderboard by display name, marks the caller and shows no account id", async () => {
    const { container } = render(<RewardsPage />);
    expect(await screen.findByText("Calm River")).toBeInTheDocument();
    expect(screen.getByText("You")).toBeInTheDocument();
    expect(screen.getByText("500 XP")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
    expect(container.textContent).not.toContain("me-12345");
    expect(screen.queryByText(/Your rank/)).not.toBeInTheDocument();
  });

  it("shows the caller's rank when it is below the page", async () => {
    apiMock.gamificationLeaderboard.mockResolvedValue({
      leaderboard: [BOARD.leaderboard[0]],
      total: 40,
      you: { rank: 31, display_name: "Tester", xp: 5, level: 1, is_you: true },
    });
    render(<RewardsPage />);
    expect(await screen.findByText("#31")).toBeInTheDocument();
    expect(screen.getByText(/of 40/)).toBeInTheDocument();
  });

  it("shows max level when there is no next level", async () => {
    apiMock.gamificationProgress.mockResolvedValue({ ...PROGRESS, level: 20, xp: 9500 });
    render(<RewardsPage />);
    expect(await screen.findByText("Max level")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "100");
  });

  it("pluralises the achievement count", async () => {
    apiMock.gamificationProgress.mockResolvedValue({
      ...PROGRESS,
      achievements: ["a", "b", "c"],
    });
    render(<RewardsPage />);
    expect(
      await screen.findByText("3 sessions completed · 42 min · 3 achievements earned"),
    ).toBeInTheDocument();
  });

  it("shows an empty leaderboard message", async () => {
    apiMock.gamificationLeaderboard.mockResolvedValue({ leaderboard: [], total: 0, you: null });
    render(<RewardsPage />);
    expect(await screen.findByText("No one has joined yet.")).toBeInTheDocument();
  });

  it("joins the leaderboard under a display name and refreshes the board", async () => {
    apiMock.leaderboardParticipation.mockResolvedValue(OUT);
    render(<RewardsPage />);
    const input = await screen.findByLabelText("Display name");
    const submit = screen.getByRole("button", { name: "Join leaderboard" });
    expect(submit).toBeDisabled();
    fireEvent.change(input, { target: { value: "Tester" } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    expect(await screen.findByText("You appear as")).toBeInTheDocument();
    expect(apiMock.joinLeaderboard).toHaveBeenCalledWith("Tester");
    await waitFor(() => expect(apiMock.gamificationLeaderboard).toHaveBeenCalledTimes(2));
  });

  it("leaves the leaderboard", async () => {
    render(<RewardsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave leaderboard" }));
    expect(await screen.findByRole("button", { name: "Join leaderboard" })).toBeInTheDocument();
    expect(apiMock.leaveLeaderboard).toHaveBeenCalledTimes(1);
  });

  it("surfaces a refused display name", async () => {
    apiMock.leaderboardParticipation.mockResolvedValue(OUT);
    apiMock.joinLeaderboard.mockRejectedValueOnce(new Error("display name must not contain '@'"));
    render(<RewardsPage />);
    fireEvent.change(await screen.findByLabelText("Display name"), {
      target: { value: "me@x.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Join leaderboard" }));
    expect(await screen.findByText("display name must not contain '@'")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Join leaderboard" })).toBeEnabled();
  });

  it("falls back to a generic message when a participation change fails without an Error", async () => {
    apiMock.leaveLeaderboard.mockRejectedValueOnce("x");
    render(<RewardsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave leaderboard" }));
    expect(await screen.findByText("Could not update the leaderboard")).toBeInTheDocument();
  });

  it("treats an unknown level as maxed rather than crashing", async () => {
    apiMock.gamificationProgress.mockResolvedValue({ ...PROGRESS, level: 99 });
    render(<RewardsPage />);
    expect(await screen.findByText("Max level")).toBeInTheDocument();
  });

  it("surfaces a load failure", async () => {
    apiMock.gamificationProgress.mockRejectedValueOnce(new Error("rewards down"));
    render(<RewardsPage />);
    expect(await screen.findByText("rewards down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.gamificationProgress.mockRejectedValueOnce("x");
    render(<RewardsPage />);
    expect(await screen.findByText("Could not load rewards")).toBeInTheDocument();
  });

  it("discards a slower previous account load and its errors after switching accounts", async () => {
    let resolveFirstProgress!: (value: GamificationProgress) => void;
    const firstProgress = new Promise<GamificationProgress>((resolve) => {
      resolveFirstProgress = resolve;
    });
    const secondProgress: GamificationProgress = {
      ...PROGRESS,
      user_id: "second-999",
      xp: 420,
      coins: 84,
      level: 2,
    };
    const secondBoard: LeaderboardPage = {
      leaderboard: [
        { rank: 1, display_name: "Second User", xp: 420, level: 2, is_you: true },
      ],
      total: 1,
      you: { rank: 1, display_name: "Second User", xp: 420, level: 2, is_you: true },
    };
    apiMock.gamificationProgress
      .mockReturnValueOnce(firstProgress)
      .mockResolvedValueOnce(secondProgress);
    apiMock.gamificationLeaderboard
      .mockResolvedValueOnce(BOARD)
      .mockResolvedValueOnce(secondBoard);
    apiMock.leaderboardParticipation
      .mockResolvedValueOnce(IN)
      .mockResolvedValueOnce({ ...IN, display_name: "Second User" });

    const { rerender } = render(<RewardsPage />);
    authState.user = { id: "2", email: "second@b.c", display_name: "Second User" };
    rerender(<RewardsPage />);

    expect(await screen.findByText("84")).toBeInTheDocument();
    expect(screen.getByText("Second User")).toBeInTheDocument();

    resolveFirstProgress(PROGRESS);
    await Promise.resolve();
    await waitFor(() => {
      expect(screen.getByText("84")).toBeInTheDocument();
      expect(screen.getByText("Second User")).toBeInTheDocument();
    });
    expect(screen.queryByText("Calm River")).not.toBeInTheDocument();
  });

  it("discards a stale load rejection after switching accounts", async () => {
    let rejectFirstLoad!: (reason?: unknown) => void;
    const firstLoad = new Promise<GamificationProgress>((_resolve, reject) => {
      rejectFirstLoad = reject;
    });
    apiMock.gamificationProgress
      .mockReturnValueOnce(firstLoad)
      .mockResolvedValueOnce({ ...PROGRESS, coins: 77 });

    const { rerender } = render(<RewardsPage />);
    authState.user = { id: "2", email: "second@b.c", display_name: "Second User" };
    rerender(<RewardsPage />);

    expect(await screen.findByText("77")).toBeInTheDocument();
    rejectFirstLoad(new Error("stale account failure"));
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText("77")).toBeInTheDocument());
    expect(screen.queryByText("stale account failure")).not.toBeInTheDocument();
  });

  it("discards in-flight participation action results and rejections after switching accounts", async () => {
    let resolveLeave!: (value: typeof OUT) => void;
    const leavePending = new Promise<typeof OUT>((resolve) => {
      resolveLeave = resolve;
    });
    apiMock.leaveLeaderboard.mockReturnValueOnce(leavePending);

    const { rerender } = render(<RewardsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave leaderboard" }));

    authState.user = { id: "2", email: "second@b.c", display_name: "Second User" };
    apiMock.leaderboardParticipation.mockResolvedValueOnce({
      ...IN,
      display_name: "Second User",
    });
    rerender(<RewardsPage />);
    expect(await screen.findByText("Second User")).toBeInTheDocument();

    resolveLeave(OUT);
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText("Second User")).toBeInTheDocument());
    expect(apiMock.gamificationLeaderboard).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Leave leaderboard" })).toBeEnabled();

    let rejectLeave!: (reason?: unknown) => void;
    const leaveFailPending = new Promise<typeof OUT>((_resolve, reject) => {
      rejectLeave = reject;
    });
    apiMock.leaveLeaderboard.mockReturnValueOnce(leaveFailPending);
    fireEvent.click(screen.getByRole("button", { name: "Leave leaderboard" }));

    authState.user = { id: "3", email: "third@b.c", display_name: "Third User" };
    apiMock.leaderboardParticipation.mockResolvedValueOnce({
      ...IN,
      display_name: "Third User",
    });
    rerender(<RewardsPage />);
    expect(await screen.findByText("Third User")).toBeInTheDocument();

    rejectLeave(new Error("stale leave error"));
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText("Third User")).toBeInTheDocument());
    expect(screen.queryByText("stale leave error")).not.toBeInTheDocument();
  });

  it("discards a stale follow-up leaderboard refresh after switching accounts", async () => {
    let resolveStaleBoard!: (value: LeaderboardPage) => void;
    const staleBoardPending = new Promise<LeaderboardPage>((resolve) => {
      resolveStaleBoard = resolve;
    });
    const freshBoard: LeaderboardPage = {
      leaderboard: [
        { rank: 1, display_name: "Fresh Account", xp: 900, level: 5, is_you: false },
      ],
      total: 1,
      you: null,
    };
    apiMock.gamificationLeaderboard
      .mockResolvedValueOnce(BOARD)
      .mockReturnValueOnce(staleBoardPending)
      .mockResolvedValueOnce(freshBoard);

    const { rerender } = render(<RewardsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Leave leaderboard" }));
    await waitFor(() => expect(apiMock.gamificationLeaderboard).toHaveBeenCalledTimes(2));

    authState.user = { id: "2", email: "fresh@b.c", display_name: "Fresh" };
    rerender(<RewardsPage />);
    expect(await screen.findByText("Fresh Account")).toBeInTheDocument();

    resolveStaleBoard(BOARD);
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText("Fresh Account")).toBeInTheDocument());
    expect(screen.queryByText("Calm River")).not.toBeInTheDocument();
  });
});
