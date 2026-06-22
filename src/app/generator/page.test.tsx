// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the protocol generator screen
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Blueprint } from "@/lib/api";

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
});
