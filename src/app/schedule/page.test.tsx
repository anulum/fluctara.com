// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Schedule screen behavior tests
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AudioSchedulePreferences, AudioScheduleWeek } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  schedulePreferences: vi.fn(),
  saveSchedulePreferences: vi.fn(),
  deleteSchedulePreferences: vi.fn(),
  scheduleWeek: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import SchedulePage from "./page";

const preferences: AudioSchedulePreferences = {
  time_zone: "Europe/Zurich",
  wake_time: "07:00:00",
  sleep_time: "23:00:00",
  quiet_start: "23:00:00",
  quiet_end: "07:00:00",
  goals: ["focus", "wind_down"],
  meq_score: null,
  reminder_minutes: 10,
  rules: {
    quiet_hours: true, focus: true, wind_down: true,
    hrv_caution: false, rhr_caution: false, activity_caution: false,
  },
};
const week: AudioScheduleWeek = {
  week_start: "2026-09-21",
  time_zone: "Europe/Zurich",
  slots: [{
    id: "2026-09-21:focus", goal: "focus",
    start: "2026-09-21T09:00:00+02:00",
    end: "2026-09-21T09:25:00+02:00",
    remind_at: "2026-09-21T08:50:00+02:00",
    basis: "usual wake time", shortened: false,
  }],
  rules: [{ id: "focus", enabled: true, applied: true, basis: "Your usual wake time." }],
  signals: { hrv_declining: null, rhr_rising: null, high_activity: null },
  disclaimer: "Personal planning only.",
  reminder_delivery: "Import the calendar file to receive reminders.",
  evaluation_route: "/experiments",
};

beforeEach(() => {
  authState.user = { id: "1" };
  authState.hydrated = true;
  apiMock.schedulePreferences.mockResolvedValue({ preferences });
  apiMock.scheduleWeek.mockResolvedValue(week);
  apiMock.saveSchedulePreferences.mockResolvedValue(preferences);
  apiMock.deleteSchedulePreferences.mockResolvedValue({ deleted: true });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe("personal audio schedule", () => {
  it("shows the saved plan, evidence and calendar-delivery boundary", async () => {
    render(<SchedulePage />);
    expect(await screen.findByText("Week of 2026-09-21")).toBeInTheDocument();
    expect(screen.getByText("Personal planning only.")).toBeInTheDocument();
    expect(screen.getByText(/Import the calendar file/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /personal study/i })).toHaveAttribute("href", "/experiments");
    await userEvent.click(screen.getByText("Why these slots?"));
    expect(screen.getByText(/Your usual wake time/)).toBeInTheDocument();
  });

  it("saves switchable rules, navigates weeks and erases preferences", async () => {
    render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    const caution = screen.getByRole("checkbox", { name: /lower personal HRV trend/i });
    await userEvent.click(caution);
    await userEvent.click(screen.getByRole("button", { name: "Save and build week" }));
    await waitFor(() => expect(apiMock.saveSchedulePreferences).toHaveBeenCalledWith(
      expect.objectContaining({ rules: expect.objectContaining({ hrv_caution: true }) }),
    ));
    await userEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(apiMock.scheduleWeek).toHaveBeenCalledWith("2026-09-28");
    await userEvent.click(screen.getByRole("button", { name: "Delete my schedule" }));
    await waitFor(() => expect(screen.queryByText("Week of 2026-09-21")).not.toBeInTheDocument());
    expect(apiMock.deleteSchedulePreferences).toHaveBeenCalledOnce();
  });

  it("redirects an unauthenticated visitor", () => {
    authState.user = null;
    render(<SchedulePage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(apiMock.schedulePreferences).not.toHaveBeenCalled();
  });
});
