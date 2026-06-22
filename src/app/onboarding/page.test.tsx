// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the onboarding screen
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { OnboardingResult } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  onboardingGoals: vi.fn(),
  onboardingExperienceLevels: vi.fn(),
  onboardingContraindications: vi.fn(),
  submitOnboarding: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import OnboardingPage from "./page";

const RESULT: OnboardingResult = {
  completed: true,
  recommended_preset: "deep_relaxation",
  warnings: ["Avoid photic/visual stimulation protocols"],
  profile: {
    user_id: "1",
    goals: ["relaxation"],
    experience: "beginner",
    contraindications: ["epilepsy"],
    uses_headphones: true,
    accepts_terms: true,
    age: 30,
  },
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.onboardingGoals.mockResolvedValue({
    goals: { sleep: "sleep_induction", relaxation: "deep_relaxation", focus: "focus_attention" },
  });
  apiMock.onboardingExperienceLevels.mockResolvedValue({
    levels: ["beginner", "intermediate", "advanced"],
  });
  apiMock.onboardingContraindications.mockResolvedValue({
    contraindications: ["epilepsy", "heart_condition"],
  });
  apiMock.submitOnboarding.mockReset().mockResolvedValue(RESULT);
});
afterEach(() => cleanup());

describe("OnboardingPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<OnboardingPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration before redirecting", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<OnboardingPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("loads and renders the catalogues", async () => {
    render(<OnboardingPage />);
    expect(await screen.findByRole("button", { name: "Relaxation" })).toBeInTheDocument();
    expect(screen.getByLabelText("Experience")).toBeInTheDocument();
    expect(screen.getByText("Epilepsy")).toBeInTheDocument();
    expect(screen.getByText("Heart condition")).toBeInTheDocument();
  });

  it("keeps submit disabled until the terms are accepted", async () => {
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    const submit = screen.getByRole("button", { name: "Get my recommendation" });
    expect(submit).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Accept terms"));
    expect(submit).toBeEnabled();
  });

  it("submits the selections and shows the recommendation + warnings", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });

    await user.click(screen.getByRole("button", { name: "Relaxation" }));
    fireEvent.change(screen.getByLabelText("Experience"), { target: { value: "advanced" } });
    fireEvent.click(screen.getByLabelText("Epilepsy"));
    fireEvent.change(screen.getByLabelText("Age"), { target: { value: "30" } });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));

    expect(apiMock.submitOnboarding).toHaveBeenCalledWith({
      goals: ["relaxation"],
      experience: "advanced",
      contraindications: ["epilepsy"],
      uses_headphones: true,
      accepts_terms: true,
      age: 30,
    });
    expect(await screen.findByText("Deep relaxation")).toBeInTheDocument();
    expect(
      screen.getByText("Avoid photic/visual stimulation protocols"),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Start a session" })).toHaveAttribute(
      "href",
      "/session",
    );
  });

  it("sends a null age when the field is blank", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    expect(apiMock.submitOnboarding).toHaveBeenCalledWith(
      expect.objectContaining({ age: null }),
    );
  });

  it("lets the user adjust answers after seeing the result", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    await screen.findByText("Deep relaxation");
    await user.click(screen.getByRole("button", { name: "Adjust answers" }));
    expect(screen.getByRole("button", { name: "Get my recommendation" })).toBeInTheDocument();
  });

  it("surfaces a load failure", async () => {
    apiMock.onboardingGoals.mockRejectedValueOnce(new Error("catalogue down"));
    render(<OnboardingPage />);
    expect(await screen.findByText("catalogue down")).toBeInTheDocument();
  });

  it("surfaces a submit failure", async () => {
    apiMock.submitOnboarding.mockRejectedValueOnce(new Error("process failed"));
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    expect(await screen.findByText("process failed")).toBeInTheDocument();
  });

  it("shows no warnings block when the result has none", async () => {
    apiMock.submitOnboarding.mockResolvedValueOnce({ ...RESULT, warnings: [] });
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    await screen.findByText("Deep relaxation");
    expect(screen.queryByLabelText("Safety warnings")).not.toBeInTheDocument();
  });

  it("submits the headphones preference when toggled off", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Uses headphones"));
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    expect(apiMock.submitOnboarding).toHaveBeenCalledWith(
      expect.objectContaining({ uses_headphones: false }),
    );
  });

  it("falls back to a generic message when the failure is not an Error", async () => {
    apiMock.submitOnboarding.mockRejectedValueOnce("boom");
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await screen.findByRole("button", { name: "Relaxation" });
    fireEvent.click(screen.getByLabelText("Accept terms"));
    await user.click(screen.getByRole("button", { name: "Get my recommendation" }));
    expect(
      await screen.findByText("Could not complete onboarding"),
    ).toBeInTheDocument();
  });

  it("toggles a goal off when clicked twice", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    const relax = await screen.findByRole("button", { name: "Relaxation" });
    await user.click(relax);
    expect(relax).toHaveAttribute("aria-pressed", "true");
    await user.click(relax);
    expect(relax).toHaveAttribute("aria-pressed", "false");
  });
});
