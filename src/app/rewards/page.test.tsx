// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the rewards screen
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GamificationProgress } from "@/lib/api";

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
const LEADERBOARD = {
  leaderboard: [
    { user_id: "rival-aaaa", score_type: "total_xp", value: 500.4, updated_at: "x" },
    { user_id: "me-123456", score_type: "total_xp", value: 150.0, updated_at: "x" },
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.gamificationProgress.mockReset().mockResolvedValue(PROGRESS);
  apiMock.gamificationLevels.mockReset().mockResolvedValue(LEVELS);
  apiMock.gamificationLeaderboard.mockReset().mockResolvedValue(LEADERBOARD);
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
    expect(await screen.findByText("2")).toBeInTheDocument();
    expect(screen.getByText("30")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("(best 9)")).toBeInTheDocument();
    expect(screen.getByText("150 XP")).toBeInTheDocument();
    expect(screen.getByText("50 / 250 to level 3")).toBeInTheDocument();
    // 50 of 250 into level 2 -> 20%.
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "20");
    expect(screen.getByText("1 achievement earned")).toBeInTheDocument();
  });

  it("renders the leaderboard and marks the caller", async () => {
    render(<RewardsPage />);
    expect(await screen.findByText("You")).toBeInTheDocument();
    expect(screen.getByText("rival-aa")).toBeInTheDocument();
    expect(screen.getByText("500")).toBeInTheDocument();
    expect(screen.getByText("#1")).toBeInTheDocument();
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
    expect(await screen.findByText("3 achievements earned")).toBeInTheDocument();
  });

  it("shows an empty leaderboard message", async () => {
    apiMock.gamificationLeaderboard.mockResolvedValue({ leaderboard: [] });
    render(<RewardsPage />);
    await screen.findByText("Rewards");
    expect(await screen.findByText("No scores yet.")).toBeInTheDocument();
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
});
