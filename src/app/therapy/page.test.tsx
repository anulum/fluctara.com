// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the therapy library screen
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
  therapyCrisisResources: vi.fn(),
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
    },
    {
      id: "dbt_breathing",
      name: "Paced Breathing",
      description: "Slow the breath to settle arousal.",
      framework: "dbt",
      category: "distress_tolerance",
      steps: ["Inhale four", "Hold two", "Exhale six"],
      duration_minutes: 5,
    },
  ],
};
const CATEGORIES = { categories: ["cognitive", "distress_tolerance", "mindfulness"] };
const ASSESSMENTS = {
  measures: [
    {
      id: "phq9",
      name: "PHQ-9",
      full_name: "Patient Health Questionnaire-9",
      construct: "depression",
      min: 0,
      max: 27,
      direction: "more_severe",
      available: true,
      unavailable_reason: null,
    },
    {
      id: "wemwbs",
      name: "WEMWBS",
      full_name: "Warwick-Edinburgh Mental Wellbeing Scale",
      construct: "mental wellbeing",
      min: 14,
      max: 70,
      direction: "better",
      available: false,
      unavailable_reason: "Fluctara does not hold a commercial licence for WEMWBS.",
    },
  ],
};
const CRISIS = {
  region: null,
  helplines: [
    {
      region: "CH",
      name: "Die Dargebotene Hand / La Main Tendue / Telefono Amico",
      contact: "143",
      hours: "24 hours",
      cost: "Anonymous",
      source: "https://www.143.ch/",
    },
  ],
  emergency: [
    {
      region: "EU",
      name: "European emergency number",
      contact: "112",
      hours: "24 hours",
      cost: "Free",
      source: "https://digital-strategy.ec.europa.eu/en/policies/112",
    },
  ],
  directory: {
    name: "Find A Helpline",
    url: "https://findahelpline.com/",
    description: "Verified free helplines in more than 150 countries",
    source: "https://www.iasp.info/crisis-centres-helplines/",
  },
  verified_on: "2026-09-15",
  note: "If you might act on thoughts of harming yourself, call your local emergency number now.",
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.therapyExercises.mockReset().mockResolvedValue(EXERCISES);
  apiMock.therapyCategories.mockReset().mockResolvedValue(CATEGORIES);
  apiMock.therapyAssessments.mockReset().mockResolvedValue(ASSESSMENTS);
  apiMock.therapyCrisisResources.mockReset().mockResolvedValue(CRISIS);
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
    expect(screen.getByText("Standardised questionnaires")).toBeInTheDocument();
    expect(
      screen.getByText("Not offered: Fluctara does not hold a commercial licence for WEMWBS."),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Not offered: null/)).not.toBeInTheDocument();
    // No unsourced evidence grade is shown for an exercise.
    expect(screen.queryByText(/evidence/i)).not.toBeInTheDocument();
    expect(screen.getByText("cbt · Cognitive · 20 min")).toBeInTheDocument();
  });

  it("shows crisis contacts before the library", async () => {
    render(<TherapyPage />);
    const heading = await screen.findByRole("heading", { name: "Need help now?" });
    expect(heading).toBeInTheDocument();
    expect(screen.getByText(CRISIS.note)).toBeInTheDocument();
    expect(
      screen.getByText("European Union · European emergency number: 112 (24 hours)"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Switzerland · Die Dargebotene Hand / La Main Tendue / Telefono Amico: 143 (24 hours)",
      ),
    ).toBeInTheDocument();
    const directory = screen.getByRole("link", { name: "Find A Helpline" });
    expect(directory).toHaveAttribute("href", "https://findahelpline.com/");
    expect(directory).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByText(/Checked 2026-09-15/)).toBeInTheDocument();
  });

  it("labels an unknown region by its code", async () => {
    apiMock.therapyCrisisResources.mockResolvedValue({
      ...CRISIS,
      emergency: [],
      helplines: [{ ...CRISIS.helplines[0], region: "XX", name: "Test line" }],
    });
    render(<TherapyPage />);
    expect(await screen.findByText("XX · Test line: 143 (24 hours)")).toBeInTheDocument();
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

  it("still renders crisis contacts when the exercise library fails to load", async () => {
    apiMock.therapyExercises.mockRejectedValueOnce(new Error("library unavailable"));
    render(<TherapyPage />);
    expect(await screen.findByRole("heading", { name: "Need help now?" })).toBeInTheDocument();
    expect(screen.getByText("library unavailable")).toBeInTheDocument();
  });

  it("retains a crisis contacts error even when the exercise library succeeds", async () => {
    apiMock.therapyCrisisResources.mockRejectedValueOnce(new Error("crisis offline"));
    render(<TherapyPage />);
    expect(await screen.findByText("Thought Record")).toBeInTheDocument();
    expect(screen.getByText("crisis offline")).toBeInTheDocument();

    cleanup();
    apiMock.therapyCrisisResources.mockRejectedValueOnce("raw");
    render(<TherapyPage />);
    expect(await screen.findByText("Could not load crisis contacts")).toBeInTheDocument();
  });

  it("gives static emergency guidance when the crisis contacts cannot be loaded", async () => {
    apiMock.therapyCrisisResources.mockRejectedValueOnce(new Error("crisis offline"));
    render(<TherapyPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Need help now?");
    expect(alert).toHaveTextContent(
      "Crisis contacts could not be loaded right now. If you are in immediate danger, call 112 (EU) " +
        "or your local emergency number. If you are thinking about harming yourself, contact a crisis " +
        "line in your country or someone you trust now.",
    );
    expect(alert).toHaveTextContent("crisis offline");
    expect(screen.getByRole("heading", { name: "Need help now?" })).toHaveAttribute("id", "crisis-fallback-heading");
  });

  it("does not show the static guidance while the crisis contacts load normally", async () => {
    render(<TherapyPage />);
    expect(await screen.findByRole("heading", { name: "Need help now?" })).toHaveAttribute("id", "crisis-heading");
    expect(screen.queryByText(/call 112 \(EU\)/)).not.toBeInTheDocument();
  });

  it.each([
    ["null", null],
    ["a string", "ok"],
    ["an empty object", {}],
    ["no contacts at all", { ...CRISIS, emergency: [], helplines: [] }],
    ["helplines that are not a list", { ...CRISIS, helplines: null }],
    ["a contact that is not an object", { ...CRISIS, emergency: [null] }],
    ["a contact without a number", { ...CRISIS, helplines: [{ ...CRISIS.helplines[0], contact: "" }] }],
    ["a region DisplayNames cannot read", { ...CRISIS, emergency: [{ ...CRISIS.emergency[0], region: "Europe" }] }],
    ["no directory", { ...CRISIS, directory: null }],
    ["a directory link that is not https", { ...CRISIS, directory: { ...CRISIS.directory, url: "javascript:alert(1)" } }],
    ["no note", { ...CRISIS, note: "" }],
    ["no check date", { ...CRISIS, verified_on: undefined }],
  ])("falls back to the static guidance when the crisis response has %s", async (_case, payload) => {
    apiMock.therapyCrisisResources.mockResolvedValueOnce(payload);
    render(<TherapyPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("call 112 (EU)");
    expect(alert).toHaveTextContent("The crisis contacts response was incomplete.");
    expect(screen.getAllByRole("heading", { name: "Need help now?" })).toHaveLength(1);
  });

  it("still gives the static guidance when the failure carries an empty message", async () => {
    apiMock.therapyCrisisResources.mockRejectedValueOnce(new Error(""));
    render(<TherapyPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("call 112 (EU)");
    expect(alert).toHaveTextContent("Could not load crisis contacts");
  });

  it("shows the failure detail in the muted text colour, readable on every theme", async () => {
    apiMock.therapyCrisisResources.mockRejectedValueOnce(new Error("crisis offline"));
    render(<TherapyPage />);
    expect(await screen.findByText("crisis offline")).toHaveClass("text-muted");
  });

  it("replaces loaded contacts with one fallback box when a later load fails", async () => {
    apiMock.therapyCrisisResources
      .mockResolvedValueOnce(CRISIS)
      .mockRejectedValueOnce(new Error("crisis offline"));
    const { rerender } = render(<TherapyPage />);
    expect(await screen.findByText(CRISIS.note)).toBeInTheDocument();

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<TherapyPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("crisis offline");
    expect(screen.getAllByRole("heading", { name: "Need help now?" })).toHaveLength(1);
    expect(screen.queryByText(CRISIS.note)).not.toBeInTheDocument();
  });

  it("keeps the crisis contacts error visible when the exercise library also rejects afterwards", async () => {
    let rejectCrisis!: (reason?: unknown) => void;
    let rejectExercises!: (reason?: unknown) => void;
    apiMock.therapyCrisisResources.mockImplementationOnce(
      () =>
        new Promise<typeof CRISIS>((_resolve, reject) => {
          rejectCrisis = reject;
        }),
    );
    apiMock.therapyExercises.mockImplementationOnce(
      () =>
        new Promise<typeof EXERCISES>((_resolve, reject) => {
          rejectExercises = reject;
        }),
    );

    render(<TherapyPage />);
    rejectCrisis(new Error("crisis offline"));
    expect(await screen.findByRole("alert")).toHaveTextContent("crisis offline");

    rejectExercises(new Error("library unavailable"));
    expect(await screen.findByText("library unavailable")).toBeInTheDocument();
    const [crisisAlert, libraryAlert, ...others] = screen.getAllByRole("alert");
    expect(crisisAlert).toHaveTextContent("crisis offline");
    expect(libraryAlert).toHaveTextContent("library unavailable");
    expect(others).toEqual([]);
  });

  it("discards stale crisis and library responses and rejections after switching accounts", async () => {
    let resolveFirstCrisis!: (value: typeof CRISIS) => void;
    const firstCrisis = new Promise<typeof CRISIS>((resolve) => {
      resolveFirstCrisis = resolve;
    });
    let resolveFirstExercises!: (value: typeof EXERCISES) => void;
    const firstExercises = new Promise<typeof EXERCISES>((resolve) => {
      resolveFirstExercises = resolve;
    });

    const secondCrisis = {
      ...CRISIS,
      note: "Second account crisis note.",
    };
    const secondExercises = {
      exercises: [
        {
          ...EXERCISES.exercises[0],
          id: "act_grounding",
          name: "Fresh Account Grounding",
        },
      ],
    };

    apiMock.therapyCrisisResources
      .mockReturnValueOnce(firstCrisis)
      .mockResolvedValueOnce(secondCrisis);
    apiMock.therapyExercises
      .mockReturnValueOnce(firstExercises)
      .mockResolvedValueOnce(secondExercises);

    const { rerender } = render(<TherapyPage />);
    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<TherapyPage />);

    expect(await screen.findByText("Second account crisis note.")).toBeInTheDocument();
    expect(screen.getByText("Fresh Account Grounding")).toBeInTheDocument();

    resolveFirstCrisis(CRISIS);
    resolveFirstExercises(EXERCISES);
    await Promise.resolve();
    await waitFor(() => {
      expect(screen.getByText("Second account crisis note.")).toBeInTheDocument();
      expect(screen.getByText("Fresh Account Grounding")).toBeInTheDocument();
    });
    expect(screen.queryByText("Thought Record")).not.toBeInTheDocument();

    let rejectOldCrisis!: (reason?: unknown) => void;
    const oldCrisisFail = new Promise<typeof CRISIS>((_resolve, reject) => {
      rejectOldCrisis = reject;
    });
    let rejectOldExercises!: (reason?: unknown) => void;
    const oldExercisesFail = new Promise<typeof EXERCISES>((_resolve, reject) => {
      rejectOldExercises = reject;
    });
    apiMock.therapyCrisisResources
      .mockReturnValueOnce(oldCrisisFail)
      .mockResolvedValueOnce(secondCrisis);
    apiMock.therapyExercises
      .mockReturnValueOnce(oldExercisesFail)
      .mockResolvedValueOnce(secondExercises);

    authState.user = { id: "3", email: "third@b.c", display_name: "Third" };
    rerender(<TherapyPage />);
    authState.user = { id: "4", email: "fourth@b.c", display_name: "Fourth" };
    rerender(<TherapyPage />);

    expect(await screen.findByText("Fresh Account Grounding")).toBeInTheDocument();
    rejectOldCrisis(new Error("stale crisis failure"));
    rejectOldExercises(new Error("stale library failure"));
    await Promise.resolve();
    await waitFor(() => expect(screen.getByText("Fresh Account Grounding")).toBeInTheDocument());
    expect(screen.queryByText("stale crisis failure")).not.toBeInTheDocument();
    expect(screen.queryByText("stale library failure")).not.toBeInTheDocument();
  });
});
