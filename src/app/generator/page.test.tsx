// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol generator screen
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Blueprint, ProtocolGoal } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  protocolGoals: vi.fn(),
  generateBlueprint: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import GeneratorPage from "./page";

const GOALS = {
  goals: [
    { goal: "relaxation", stages: 5 },
    { goal: "pain_relief", stages: 5 },
    { goal: "custom", stages: 0 },
  ],
};
const BLUEPRINT: Blueprint = {
  blueprint_id: "bp1",
  goal: "relaxation",
  status: "ready",
  stages: [
    { stage: "warmup", duration_seconds: 180, target_hz: 12, intensity: 0.3, carrier_hz: 200, modulation: "binaural" },
    { stage: "plateau", duration_seconds: 1020, target_hz: 7.5, intensity: 0.8, carrier_hz: 200, modulation: "binaural" },
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.protocolGoals.mockReset().mockResolvedValue(GOALS);
  apiMock.generateBlueprint.mockReset().mockResolvedValue(BLUEPRINT);
});
afterEach(() => cleanup());

describe("GeneratorPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<GeneratorPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<GeneratorPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders goals (excluding stage-less ones) and durations", async () => {
    render(<GeneratorPage />);
    expect(await screen.findByRole("button", { name: "Relaxation" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pain Relief" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Custom" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "20 min" })).toBeInTheDocument();
  });

  it("generates a blueprint for the chosen goal and duration", async () => {
    const user = userEvent.setup();
    render(<GeneratorPage />);
    await user.click(await screen.findByRole("button", { name: "Pain Relief" }));
    await user.click(screen.getByRole("button", { name: "30 min" }));
    await user.click(screen.getByRole("button", { name: "Generate protocol" }));
    expect(apiMock.generateBlueprint).toHaveBeenCalledWith("pain_relief", 1800);
    expect(await screen.findByText("Warmup")).toBeInTheDocument();
    expect(screen.getByText("12 Hz")).toBeInTheDocument();
    expect(screen.getByText("Plateau")).toBeInTheDocument();
    expect(screen.getByText("7.5 Hz")).toBeInTheDocument();
    // 180 + 1020 = 1200s = 20m total.
    expect(screen.getByText("20m total")).toBeInTheDocument();
  });

  it("surfaces a load failure", async () => {
    apiMock.protocolGoals.mockRejectedValueOnce(new Error("goals down"));
    render(<GeneratorPage />);
    expect(await screen.findByText("goals down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error load failure", async () => {
    apiMock.protocolGoals.mockRejectedValueOnce("x");
    render(<GeneratorPage />);
    expect(await screen.findByText("Could not load goals")).toBeInTheDocument();
  });

  it("surfaces a generate failure", async () => {
    apiMock.generateBlueprint.mockRejectedValueOnce(new Error("engine busy"));
    const user = userEvent.setup();
    render(<GeneratorPage />);
    await user.click(await screen.findByRole("button", { name: "Generate protocol" }));
    expect(await screen.findByText("engine busy")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error generate failure", async () => {
    apiMock.generateBlueprint.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<GeneratorPage />);
    await user.click(await screen.findByRole("button", { name: "Generate protocol" }));
    expect(await screen.findByText("Could not generate")).toBeInTheDocument();
  });

  it("formats non-minute stage durations and keeps Generate disabled when no usable goals exist", async () => {
    apiMock.protocolGoals.mockResolvedValueOnce({ goals: [{ goal: "custom", stages: 0 }] });
    const { rerender } = render(<GeneratorPage />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Generate protocol" })).toBeDisabled();

    authState.user = { id: "2", email: "b@b.c", display_name: "Second" };
    apiMock.protocolGoals.mockResolvedValueOnce(GOALS);
    apiMock.generateBlueprint.mockResolvedValueOnce({
      blueprint_id: "bp2",
      goal: "relaxation",
      status: "ready",
      stages: [
        {
          stage: "warmup",
          duration_seconds: 90,
          target_hz: 10,
          intensity: 0.4,
          carrier_hz: 200,
          modulation: "binaural",
        },
      ],
    });
    const user = userEvent.setup();
    rerender(<GeneratorPage />);
    await user.click(await screen.findByRole("button", { name: "Generate protocol" }));
    expect(await screen.findByText("1m 30s total")).toBeInTheDocument();
  });

  it("resets generated blueprint and discards stale goal/blueprint responses across account switches", async () => {
    let resolveGoalsA!: (value: { goals: ProtocolGoal[] }) => void;
    let rejectGoalsA!: (reason?: unknown) => void;
    let resolveBlueprintA!: (value: Blueprint) => void;
    let rejectBlueprintA!: (reason?: unknown) => void;

    // 1. User A generates a blueprint, then switches to User B: blueprint must clear immediately.
    const user = userEvent.setup();
    const { rerender } = render(<GeneratorPage />);
    await user.click(await screen.findByRole("button", { name: "Generate protocol" }));
    expect(await screen.findByText("Warmup")).toBeInTheDocument();

    authState.user = { id: "2", email: "b@b.c", display_name: "User B" };
    apiMock.protocolGoals.mockImplementationOnce(
      () =>
        new Promise<{ goals: ProtocolGoal[] }>((resolve) => {
          resolveGoalsA = resolve;
        }),
    );
    rerender(<GeneratorPage />);
    expect(screen.queryByText("Warmup")).not.toBeInTheDocument();

    // 2. Switch to User C before User B's protocolGoals resolves; late resolution must be ignored.
    authState.user = { id: "3", email: "c@b.c", display_name: "User C" };
    apiMock.protocolGoals.mockResolvedValueOnce({ goals: [{ goal: "focus", stages: 4 }] });
    rerender(<GeneratorPage />);
    expect(await screen.findByRole("button", { name: "Focus" })).toBeInTheDocument();

    await act(async () => {
      resolveGoalsA({ goals: [{ goal: "stale_goal", stages: 3 }] });
      await Promise.resolve();
    });
    expect(screen.queryByRole("button", { name: "Stale Goal" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Focus" })).toBeInTheDocument();

    // 3. Switch to User D whose protocolGoals rejects after switching to User E; late rejection ignored.
    authState.user = { id: "4", email: "d@b.c", display_name: "User D" };
    apiMock.protocolGoals.mockImplementationOnce(
      () =>
        new Promise<{ goals: ProtocolGoal[] }>((_, reject) => {
          rejectGoalsA = reject;
        }),
    );
    rerender(<GeneratorPage />);

    authState.user = { id: "5", email: "e@b.c", display_name: "User E" };
    apiMock.protocolGoals.mockResolvedValueOnce(GOALS);
    rerender(<GeneratorPage />);
    expect(await screen.findByRole("button", { name: "Relaxation" })).toBeInTheDocument();

    await act(async () => {
      rejectGoalsA(new Error("stale goals error"));
      await Promise.resolve();
    });
    expect(screen.queryByText("stale goals error")).not.toBeInTheDocument();

    // 4. User E starts generating, then switches to User F before blueprint resolves; late blueprint ignored.
    apiMock.generateBlueprint.mockImplementationOnce(
      () =>
        new Promise<Blueprint>((resolve) => {
          resolveBlueprintA = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Generate protocol" }));
    expect(screen.getByRole("button", { name: "Generating…" })).toBeDisabled();

    authState.user = { id: "6", email: "f@b.c", display_name: "User F" };
    apiMock.protocolGoals.mockResolvedValueOnce(GOALS);
    rerender(<GeneratorPage />);
    expect(await screen.findByRole("button", { name: "Relaxation" })).toBeInTheDocument();

    await act(async () => {
      resolveBlueprintA(BLUEPRINT);
      await Promise.resolve();
    });
    expect(screen.queryByText("Warmup")).not.toBeInTheDocument();

    // 5. User F starts generating, then switches to User G before blueprint rejects; late error ignored.
    apiMock.generateBlueprint.mockImplementationOnce(
      () =>
        new Promise<Blueprint>((_, reject) => {
          rejectBlueprintA = reject;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Generate protocol" }));

    authState.user = { id: "7", email: "g@b.c", display_name: "User G" };
    apiMock.protocolGoals.mockResolvedValueOnce(GOALS);
    rerender(<GeneratorPage />);
    expect(await screen.findByRole("button", { name: "Relaxation" })).toBeInTheDocument();

    await act(async () => {
      rejectBlueprintA(new Error("stale generate error"));
      await Promise.resolve();
    });
    expect(screen.queryByText("stale generate error")).not.toBeInTheDocument();
  });
});
