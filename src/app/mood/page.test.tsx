// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the mood journal screen
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import type { MoodEntry, MoodSummary } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  checkBiometricCollection: vi.fn(),
  logMood: vi.fn(),
  moodEntries: vi.fn(),
  moodSummary: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import MoodPage from "./page";

const ENTRIES: MoodEntry[] = [
  { id: "m1", score: 7, energy: 6, anxiety: 3, sleep_hours: 7.5, timestamp: "2026-06-22T08:30:00+00:00" },
];
const SUMMARY: MoodSummary = {
  period_days: 7,
  entries: 1,
  avg_score: 6.5,
  avg_energy: 5,
  avg_anxiety: 4.5,
  avg_sleep_hours: 6.75,
};
const EMPTY_SUMMARY: MoodSummary = {
  period_days: 7,
  entries: 0,
  avg_score: 0,
  avg_energy: 0,
  avg_anxiety: 0,
  avg_sleep_hours: 0,
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.checkBiometricCollection.mockReset().mockResolvedValue({ allowed: true });
  apiMock.moodEntries.mockReset().mockResolvedValue({ entries: ENTRIES });
  apiMock.moodSummary.mockReset().mockResolvedValue(SUMMARY);
  apiMock.logMood.mockReset().mockResolvedValue(ENTRIES[0]);
});
afterEach(() => cleanup());

describe("MoodPage", () => {
  it("keeps a denied diary local, including when retrying after a failed check", async () => {
    apiMock.checkBiometricCollection.mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ allowed: false });
    const user = userEvent.setup();
    render(<MoodPage />);
    expect(await screen.findByText(/Could not check/)).toBeInTheDocument();
    await user.click(screen.getByText("Check again"));
    expect(await screen.findByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(apiMock.moodEntries).not.toHaveBeenCalled();
    expect(apiMock.moodSummary).not.toHaveBeenCalled();
    expect(screen.queryByLabelText("Mood")).toBeNull();
    await user.click(screen.getByText("Check again"));
    expect(await screen.findByLabelText("Mood")).toBeInTheDocument();
  });

  it("checks again before sending and resets a denied draft and history", async () => {
    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByText(/mood 7 ·/);
    fireEvent.change(screen.getByLabelText("Energy"), { target: { value: "9" } });
    apiMock.checkBiometricCollection.mockResolvedValueOnce({ allowed: false });
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    await screen.findByText("Check again");
    expect(apiMock.logMood).not.toHaveBeenCalled();
    expect(screen.queryByText(/mood 7 ·/)).toBeNull();
    await user.click(screen.getByText("Check again"));
    expect(await screen.findByLabelText("Energy")).toHaveValue("6");
  });

  it("ignores an admission that resolves after another tab withdrew consent", async () => {
    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByText(/mood 7 ·/);
    let admit!: (choice: { allowed: boolean }) => void;
    apiMock.checkBiometricCollection.mockReturnValueOnce(new Promise(resolve => { admit = resolve; }));
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    announceWithdrawal("PUR-BIOMETRIC");
    await screen.findByText("Check again");
    await act(async () => { admit({ allowed: true }); });
    expect(apiMock.logMood).not.toHaveBeenCalled();
    expect(screen.queryByText("6.5")).toBeNull();
  });

  it.each(["read", "write"])("clears the journal after a server-side %s refusal", async (op) => {
    const refused = new Error(JSON.stringify({ code: "privacy_choice_required", purpose: "PUR-BIOMETRIC" }));
    const user = userEvent.setup();
    if (op === "read") apiMock.moodSummary.mockRejectedValueOnce(refused);
    render(<MoodPage />);
    if (op === "write") {
      await screen.findByText(/mood 7 ·/);
      apiMock.logMood.mockRejectedValueOnce(refused);
      await user.click(screen.getByRole("button", { name: "Log mood" }));
    }
    expect(await screen.findByText("Check again")).toBeInTheDocument();
    expect(screen.queryByLabelText("Mood")).toBeNull();
  });

  it("discards a failed decision for the previous account", async () => {
    let reject!: (error: Error) => void;
    apiMock.checkBiometricCollection.mockReturnValueOnce(new Promise((_, fail) => { reject = fail; }));
    const { rerender } = render(<MoodPage />);
    authState.user = { id: "2", email: "b@c.d", display_name: "Second" };
    rerender(<MoodPage />);
    await screen.findByLabelText("Mood");
    await act(async () => { reject(new Error("old account")); });
    expect(screen.getByLabelText("Mood")).toBeInTheDocument();
  });

  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<MoodPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<MoodPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });

  it("renders the sliders, weekly summary and history", async () => {
    render(<MoodPage />);
    expect(await screen.findByLabelText("Mood")).toBeInTheDocument();
    expect(screen.getByLabelText("Energy")).toBeInTheDocument();
    expect(screen.getByLabelText("Sleep hours")).toBeInTheDocument();
    expect(screen.getByText("6.5")).toBeInTheDocument(); // avg mood
    expect(screen.getByText(/mood 7 · energy 6 · anxiety 3 · 7.5h/)).toBeInTheDocument();
  });

  it("hides the summary when there are no entries yet", async () => {
    apiMock.moodSummary.mockResolvedValue(EMPTY_SUMMARY);
    apiMock.moodEntries.mockResolvedValue({ entries: [] });
    render(<MoodPage />);
    await screen.findByLabelText("Mood");
    expect(screen.queryByText(/7d avg/)).not.toBeInTheDocument();
    expect(screen.queryByText("History")).not.toBeInTheDocument();
  });

  it("logs a mood entry from the draft and refreshes", async () => {
    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByLabelText("Mood");
    fireEvent.change(screen.getByLabelText("Energy"), { target: { value: "9" } });
    fireEvent.change(screen.getByLabelText("Sleep hours"), { target: { value: "8" } });
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    expect(apiMock.logMood).toHaveBeenCalledWith({
      score: 6,
      energy: 9,
      anxiety: 4,
      sleep_hours: 8,
    });
    // refresh re-queries entries + summary (initial load + after log).
    expect(apiMock.moodEntries).toHaveBeenCalledTimes(2);
  });

  it("surfaces a load failure", async () => {
    apiMock.moodEntries.mockRejectedValueOnce(new Error("mood down"));
    render(<MoodPage />);
    expect(await screen.findByText("mood down")).toBeInTheDocument();
  });

  it("surfaces a log failure", async () => {
    apiMock.logMood.mockRejectedValueOnce(new Error("write blocked"));
    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByLabelText("Mood");
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    expect(await screen.findByText("write blocked")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error log failure", async () => {
    apiMock.logMood.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByLabelText("Mood");
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    expect(await screen.findByText("Could not log mood")).toBeInTheDocument();
  });

  it("falls back to a generic message on a non-Error load failure", async () => {
    apiMock.moodEntries.mockRejectedValueOnce("offline-raw");
    render(<MoodPage />);
    expect(await screen.findByText("Could not load mood")).toBeInTheDocument();
  });

  it("discards a slower initial refresh after logging a newer mood entry", async () => {
    let resolveSlowInitial!: (v: { entries: MoodEntry[] }) => void;
    const slowInitial = new Promise<{ entries: MoodEntry[] }>((r) => {
      resolveSlowInitial = r;
    });
    const freshEntries: MoodEntry[] = [
      { id: "m2", score: 9, energy: 8, anxiety: 2, sleep_hours: 8, timestamp: "2026-06-22T09:00:00+00:00" },
    ];
    apiMock.moodEntries
      .mockReturnValueOnce(slowInitial)
      .mockResolvedValueOnce({ entries: freshEntries });

    const user = userEvent.setup();
    render(<MoodPage />);
    await screen.findByLabelText("Mood");
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    expect(await screen.findByText(/mood 9 · energy 8 · anxiety 2 · 8h/)).toBeInTheDocument();

    await act(async () => {
      resolveSlowInitial({ entries: ENTRIES });
      await slowInitial;
    });
    expect(screen.getByText(/mood 9 · energy 8 · anxiety 2 · 8h/)).toBeInTheDocument();
    expect(screen.queryByText(/mood 7 · energy 6 · anxiety 3 · 7.5h/)).not.toBeInTheDocument();
  });

  it("discards stale refresh rejections after switching accounts", async () => {
    let rejectUser1!: (e: Error) => void;
    const failingUser1 = new Promise<{ entries: MoodEntry[] }>((_res, rej) => {
      rejectUser1 = rej;
    });
    apiMock.moodEntries
      .mockReturnValueOnce(failingUser1)
      .mockResolvedValueOnce({ entries: ENTRIES });

    const { rerender } = render(<MoodPage />);
    await screen.findByLabelText("Mood");
    authState.user = { id: "2", email: "b@c.d", display_name: "Second" };
    rerender(<MoodPage />);
    expect(await screen.findByText(/mood 7 · energy 6 · anxiety 3 · 7.5h/)).toBeInTheDocument();

    await act(async () => {
      rejectUser1(new Error("stale user1 failure"));
      await failingUser1.catch(() => {});
    });
    expect(screen.queryByText("stale user1 failure")).not.toBeInTheDocument();
  });

  it("discards in-flight logMood completion and rejection after switching accounts", async () => {
    let resolveLog!: (v: MoodEntry) => void;
    const pendingLog = new Promise<MoodEntry>((r) => {
      resolveLog = r;
    });
    apiMock.logMood.mockReturnValueOnce(pendingLog);

    const user = userEvent.setup();
    const { rerender } = render(<MoodPage />);
    await screen.findByText(/mood 7 · energy 6 · anxiety 3 · 7.5h/);

    await user.click(screen.getByRole("button", { name: "Log mood" }));
    authState.user = { id: "2", email: "b@c.d", display_name: "Second" };
    rerender(<MoodPage />);
    await screen.findByLabelText("Mood");
    const callsBeforeSettle = apiMock.moodEntries.mock.calls.length;

    await act(async () => {
      resolveLog(ENTRIES[0]);
      await pendingLog;
    });
    // Must not trigger a redundant refresh for the superseded logMood call.
    expect(apiMock.moodEntries.mock.calls.length).toBe(callsBeforeSettle);

    // Also discard a rejected logMood after switching accounts again.
    let rejectLog!: (e: Error) => void;
    const failingLog = new Promise<MoodEntry>((_res, rej) => {
      rejectLog = rej;
    });
    apiMock.logMood.mockReturnValueOnce(failingLog);
    await user.click(screen.getByRole("button", { name: "Log mood" }));
    authState.user = { id: "3", email: "c@d.e", display_name: "Third" };
    rerender(<MoodPage />);

    await act(async () => {
      rejectLog(new Error("stale log error"));
      await failingLog.catch(() => {});
    });
    expect(screen.queryByText("stale log error")).not.toBeInTheDocument();
  });
});
