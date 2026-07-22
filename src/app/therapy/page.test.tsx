// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the therapy library screen
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  therapyExercises: vi.fn(),
  therapyCategories: vi.fn(),
  therapyAssessments: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import TherapyPage from "./page";

const EXERCISES = {
  exercises: [
    {
      id: "cbt_thought_record",
      name: "Thought Record",
      description: "Challenge automatic thoughts.",
      framework: "cbt",
      category: "cognitive",
      steps: ["Write the situation", "Record the thought"],
      duration_minutes: 20,
      evidence_level: "strong",
    },
    {
      id: "dbt_breathing",
      name: "Paced Breathing",
      description: "Slow the breath to settle arousal.",
      framework: "dbt",
      category: "distress_tolerance",
      steps: ["Inhale four", "Hold two", "Exhale six"],
      duration_minutes: 5,
      evidence_level: "moderate",
    },
  ],
};
const CATEGORIES = { categories: ["cognitive", "distress_tolerance", "mindfulness"] };
const ASSESSMENTS = {
  measures: [
    { id: "phq9", name: "PHQ-9", full_name: "Patient Health Questionnaire-9", min: 0, max: 27 },
    { id: "gad7", name: "GAD-7", full_name: "Generalized Anxiety Disorder-7", min: 0, max: 21 },
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.therapyExercises.mockReset().mockResolvedValue(EXERCISES);
  apiMock.therapyCategories.mockReset().mockResolvedValue(CATEGORIES);
  apiMock.therapyAssessments.mockReset().mockResolvedValue(ASSESSMENTS);
});
afterEach(() => cleanup());

describe("TherapyPage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<TherapyPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<TherapyPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the exercises, category chips and assessments", async () => {
    render(<TherapyPage />);
    expect(await screen.findByText("Thought Record")).toBeInTheDocument();
    expect(screen.getByText("Paced Breathing")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Distress Tolerance" })).toBeInTheDocument();
    expect(screen.getByText("PHQ-9")).toBeInTheDocument();
    expect(screen.getByText(/Patient Health Questionnaire-9/)).toBeInTheDocument();
    expect(screen.getByText("range 0–27")).toBeInTheDocument();
    // Honest wording: the instruments are standardised (published
    // psychometrics); the platform's tracking of them is not itself a
    // clinically validated feature, so the header must not claim it is.
    expect(screen.getByText("Standardised assessments")).toBeInTheDocument();
  });

  it("filters exercises by category", async () => {
    const user = userEvent.setup();
    render(<TherapyPage />);
    await screen.findByText("Thought Record");
    await user.click(screen.getByRole("button", { name: "Cognitive" }));
    expect(screen.getByText("Thought Record")).toBeInTheDocument();
    expect(screen.queryByText("Paced Breathing")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Paced Breathing")).toBeInTheDocument();
  });

  it("expands and collapses an exercise's steps", async () => {
    const user = userEvent.setup();
    render(<TherapyPage />);
    await screen.findByText("Thought Record");
    const toggle = screen.getByRole("button", { name: "Show 2 steps" });
    await user.click(toggle);
    expect(screen.getByText("Write the situation")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Hide steps" }));
    expect(screen.queryByText("Write the situation")).not.toBeInTheDocument();
  });

  it("surfaces a load failure", async () => {
    apiMock.therapyExercises.mockRejectedValueOnce(new Error("library down"));
    render(<TherapyPage />);
    expect(await screen.findByText("library down")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error failure", async () => {
    apiMock.therapyExercises.mockRejectedValueOnce("x");
    render(<TherapyPage />);
    expect(await screen.findByText("Could not load therapy library")).toBeInTheDocument();
  });
});
