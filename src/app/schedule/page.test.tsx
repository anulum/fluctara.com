// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Schedule screen behavior tests
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { announceWithdrawal } from "@/lib/privacy-choice";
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
  it("rebuilds when withdrawal precedes the first week and preserves a disabled rhythm", async () => {
    let first!: (loaded: AudioScheduleWeek) => void;
    apiMock.scheduleWeek.mockReturnValueOnce(new Promise((resolve) => { first = resolve; }));
    render(<SchedulePage />);
    await waitFor(() => expect(apiMock.scheduleWeek).toHaveBeenCalledOnce());
    announceWithdrawal("PUR-BIOMETRIC");
    await screen.findByText("Week of 2026-09-21");
    expect(apiMock.scheduleWeek).toHaveBeenLastCalledWith(undefined, { includeBrac: true });
    await act(async () => { first({ ...week, week_start: "2026-09-14" }); });
    expect(screen.queryByText("Week of 2026-09-14")).toBeNull();
    await userEvent.click(screen.getByLabelText("Show 90-minute BRAC rhythm"));
    await userEvent.click(screen.getByText("Next"));
    expect(apiMock.scheduleWeek).toHaveBeenLastCalledWith("2026-09-28", { includeBrac: false });
    fireEvent.change(screen.getByLabelText("Latitude"), { target: { value: "47" } });
    fireEvent.change(screen.getByLabelText("Longitude"), { target: { value: "8" } });
    await userEvent.click(screen.getByText("Save and build week"));
    expect(apiMock.scheduleWeek).toHaveBeenLastCalledWith(undefined, { includeBrac: false });
  });

  it("reports a failed overlay refresh only for the current week", async () => {
    render(<SchedulePage />);
    const toggle = await screen.findByLabelText("Show 90-minute BRAC rhythm");
    apiMock.scheduleWeek.mockRejectedValueOnce(new Error("offline")).mockRejectedValueOnce("lost");
    await userEvent.click(toggle);
    expect(await screen.findByRole("alert")).toHaveTextContent("offline");
    await userEvent.click(toggle);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not update BRAC rhythm");
    let fail!: (reason: Error) => void;
    apiMock.scheduleWeek.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    await userEvent.click(toggle);
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(apiMock.scheduleWeek).toHaveBeenCalledTimes(5));
    await act(async () => { fail(new Error("late")); });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to UTC for browsers returning an empty zone", async () => {
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    zone.mockReturnValueOnce({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "" });
    apiMock.schedulePreferences.mockResolvedValueOnce({ preferences: null });
    try {
      await act(async () => { render(<SchedulePage />); });
      expect(screen.getByLabelText("IANA time zone")).toHaveValue("UTC");
    } finally {
      zone.mockRestore();
    }
  });

  it("retires the old export and any pending week before rebuilding on withdrawal", async () => {
    let finish!: (loaded: AudioScheduleWeek) => void;
    let rebuild!: (loaded: AudioScheduleWeek) => void;
    apiMock.scheduleWeek.mockResolvedValueOnce(week)
      .mockReturnValueOnce(new Promise((resolve) => { finish = resolve; }))
      .mockReturnValueOnce(new Promise((resolve) => { rebuild = resolve; }));
    render(<SchedulePage />);
    await userEvent.click(await screen.findByText("Next"));
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(apiMock.scheduleWeek).toHaveBeenCalledTimes(3));
    expect(apiMock.scheduleWeek).toHaveBeenLastCalledWith("2026-09-28", { includeBrac: true });
    await act(async () => { finish(week); });
    expect(screen.queryByText(/Export calendar reminders/)).toBeNull();
    await act(async () => { rebuild({ ...week, week_start: "2026-09-28" }); });
    expect(screen.getByText("Week of 2026-09-28")).toBeInTheDocument();
    apiMock.scheduleWeek.mockRejectedValueOnce(new Error("offline"));
    announceWithdrawal("PUR-BIOMETRIC");
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not rebuild your week after withdrawal.");
    expect(screen.queryByText(/Export calendar reminders/)).toBeNull();
  });

  it("preserves unsaved preferences while discarding a stale refresh error", async () => {
    let fail!: (reason: Error) => void;
    apiMock.scheduleWeek.mockResolvedValueOnce(week)
      .mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
    render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(apiMock.scheduleWeek).toHaveBeenCalledTimes(2));
    fireEvent.change(screen.getByLabelText("Usual wake time"), { target: { value: "06:30" } });
    announceWithdrawal("PUR-BIOMETRIC");
    await act(async () => { fail(new Error("late")); });
    expect(screen.getByLabelText("Usual wake time")).toHaveValue("06:30");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/Export calendar reminders/)).toBeNull();
    expect(apiMock.scheduleWeek).toHaveBeenCalledTimes(2);
  });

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

  it("discards a slower week navigation response and rejection when switching weeks", async () => {
    let resolveNext!: (v: AudioScheduleWeek) => void;
    const pendingNext = new Promise<AudioScheduleWeek>((r) => {
      resolveNext = r;
    });
    const prevWeek: AudioScheduleWeek = { ...week, week_start: "2026-09-14" };
    const nextWeek: AudioScheduleWeek = { ...week, week_start: "2026-09-28" };
    apiMock.scheduleWeek
      .mockResolvedValueOnce(week)
      .mockReturnValueOnce(pendingNext)
      .mockResolvedValueOnce(prevWeek);

    const user = userEvent.setup();
    render(<SchedulePage />);
    expect(await screen.findByText("Week of 2026-09-21")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByText("Week of 2026-09-14")).toBeInTheDocument();

    await act(async () => {
      resolveNext(nextWeek);
      await pendingNext;
    });
    expect(screen.getByText("Week of 2026-09-14")).toBeInTheDocument();
    expect(screen.queryByText("Week of 2026-09-28")).not.toBeInTheDocument();

    // Also ignore a slower changeWeek rejection after a newer navigation succeeds.
    let rejectSlow!: (e: Error) => void;
    const failingNext = new Promise<AudioScheduleWeek>((_res, rej) => {
      rejectSlow = rej;
    });
    apiMock.scheduleWeek
      .mockReturnValueOnce(failingNext)
      .mockResolvedValueOnce(nextWeek);

    await user.click(screen.getByRole("button", { name: "Previous" }));
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Week of 2026-09-28")).toBeInTheDocument();

    await act(async () => {
      rejectSlow(new Error("stale week boom"));
      await failingNext.catch(() => {});
    });
    expect(screen.queryByText("stale week boom")).not.toBeInTheDocument();
  });

  it("discards an in-flight week fetch when preferences are edited", async () => {
    let resolveNext!: (v: AudioScheduleWeek) => void;
    const pendingNext = new Promise<AudioScheduleWeek>((r) => {
      resolveNext = r;
    });
    apiMock.scheduleWeek
      .mockResolvedValueOnce(week)
      .mockReturnValueOnce(pendingNext);

    const user = userEvent.setup();
    render(<SchedulePage />);
    expect(await screen.findByText("Week of 2026-09-21")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByRole("checkbox", { name: /lower personal HRV trend/i }));
    expect(
      screen.getByText("Save your changes to rebuild the plan before exporting reminders."),
    ).toBeInTheDocument();

    await act(async () => {
      resolveNext({ ...week, week_start: "2026-09-28" });
      await pendingNext;
    });
    expect(screen.queryByText("Week of 2026-09-28")).not.toBeInTheDocument();
    expect(
      screen.getByText("Save your changes to rebuild the plan before exporting reminders."),
    ).toBeInTheDocument();
  });

  it("discards an in-flight initial scheduleWeek fetch after switching accounts", async () => {
    let resolveUser1Week!: (v: AudioScheduleWeek) => void;
    const pendingUser1Week = new Promise<AudioScheduleWeek>((r) => {
      resolveUser1Week = r;
    });
    apiMock.schedulePreferences
      .mockResolvedValueOnce({ preferences })
      .mockResolvedValueOnce({ preferences: null });
    apiMock.scheduleWeek.mockReturnValueOnce(pendingUser1Week);

    const { rerender } = render(<SchedulePage />);
    await waitFor(() => expect(apiMock.scheduleWeek).toHaveBeenCalledTimes(1));

    authState.user = { id: "2" };
    rerender(<SchedulePage />);
    await waitFor(() => expect(apiMock.schedulePreferences).toHaveBeenCalledTimes(2));

    await act(async () => {
      resolveUser1Week(week);
      await pendingUser1Week;
    });
    expect(screen.queryByText("Week of 2026-09-21")).not.toBeInTheDocument();
  });

  it("handles preference edits, empty/shortened slots, calendar export and errors", async () => {
    const richWeek: AudioScheduleWeek = {
      ...week,
      slots: [
        {
          ...week.slots[0],
          goal: "wind_down",
          shortened: true,
        },
      ],
      rules: [
        { id: "focus", enabled: true, applied: false, basis: "No data." },
        { id: "custom_rule", enabled: false, applied: false, basis: "Off." },
      ],
    };
    apiMock.scheduleWeek
      .mockResolvedValueOnce(richWeek)
      .mockResolvedValueOnce({ ...richWeek, slots: [] });

    const createObjectURL = vi.fn(() => "blob:schedule");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { ...URL, createObjectURL, revokeObjectURL });
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const user = userEvent.setup();
    render(<SchedulePage />);
    expect(await screen.findByText(/shortened by your enabled caution rule/)).toBeInTheDocument();
    expect(screen.getByText("Wind-down", { selector: "strong" })).toBeInTheDocument();
    expect(screen.getByText(/no recent data/)).toBeInTheDocument();
    expect(screen.getByText(/custom_rule: off/)).toBeInTheDocument();

    // Export calendar reminders (.ics) success, Error and non-Error failure paths.
    await user.click(screen.getByRole("button", { name: /Export calendar reminders/i }));
    expect(createObjectURL).toHaveBeenCalledOnce();
    expect(clickSpy).toHaveBeenCalledOnce();
    createObjectURL.mockImplementationOnce(() => {
      throw new Error("blob denied");
    });
    await user.click(screen.getByRole("button", { name: /Export calendar reminders/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("blob denied");
    createObjectURL.mockImplementationOnce(() => {
      throw "blob-raw";
    });
    await user.click(screen.getByRole("button", { name: /Export calendar reminders/i }));
    expect(screen.getByRole("alert")).toHaveTextContent("Could not export calendar");

    // Navigate to empty week and test changeWeek failures (Error and non-Error).
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(
      await screen.findByText("No slots fit your goals and quiet hours this week."),
    ).toBeInTheDocument();
    apiMock.scheduleWeek.mockRejectedValueOnce(new Error("week-err"));
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("week-err");
    apiMock.scheduleWeek.mockRejectedValueOnce("week-offline");
    await user.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load week");

    // Exercise time, time-zone, MEQ, reminder, and goal inputs.
    fireEvent.change(screen.getByLabelText("Usual wake time"), { target: { value: "06:30" } });
    fireEvent.change(screen.getByLabelText("IANA time zone"), { target: { value: "UTC" } });
    fireEvent.change(screen.getByLabelText("MEQ score"), { target: { value: "52" } });
    fireEvent.change(screen.getByLabelText("MEQ score"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Reminder minutes"), { target: { value: "15" } });
    const focusBox = screen.getByRole("checkbox", { name: "Focus" });
    await user.click(focusBox);
    await user.click(focusBox);

    // Exercise save and erase failures (both Error and non-Error).
    apiMock.saveSchedulePreferences.mockRejectedValueOnce(new Error("save-err"));
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("save-err");
    apiMock.saveSchedulePreferences.mockRejectedValueOnce("save-boom");
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save schedule");

    apiMock.deleteSchedulePreferences.mockRejectedValueOnce(new Error("erase-err"));
    await user.click(screen.getByRole("button", { name: "Delete my schedule" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("erase-err");
    apiMock.deleteSchedulePreferences.mockRejectedValueOnce("erase-boom");
    await user.click(screen.getByRole("button", { name: "Delete my schedule" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not delete schedule");

    clickSpy.mockRestore();
    vi.unstubAllGlobals();
  });

  it("surfaces initial load errors cleanly and ignores stale in-flight mutations on unmount", async () => {
    apiMock.schedulePreferences.mockRejectedValueOnce(new Error("prefs offline"));
    const first = render(<SchedulePage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("prefs offline");
    first.unmount();

    apiMock.schedulePreferences.mockRejectedValueOnce("raw-err");
    const second = render(<SchedulePage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load schedule");
    second.unmount();

    // Unmount while initial preferences fetch resolves or rejects.
    let resolvePrefs!: (v: { preferences: AudioSchedulePreferences | null }) => void;
    const pendingPrefs = new Promise<{ preferences: AudioSchedulePreferences | null }>((r) => {
      resolvePrefs = r;
    });
    apiMock.schedulePreferences.mockReturnValueOnce(pendingPrefs);
    const third = render(<SchedulePage />);
    third.unmount();
    await act(async () => {
      resolvePrefs({ preferences });
      await pendingPrefs;
    });

    let rejectPrefs!: (e: Error) => void;
    const failingPrefs = new Promise<{ preferences: AudioSchedulePreferences | null }>((_r, rej) => {
      rejectPrefs = rej;
    });
    apiMock.schedulePreferences.mockReturnValueOnce(failingPrefs);
    const fourth = render(<SchedulePage />);
    fourth.unmount();
    await act(async () => {
      rejectPrefs(new Error("ignored"));
      await failingPrefs.catch(() => {});
    });

    // Unmount while save() and erase() promises settle (success and failure).
    apiMock.schedulePreferences.mockResolvedValue({ preferences });
    apiMock.scheduleWeek.mockResolvedValue(week);
    let resolveSave!: (v: AudioSchedulePreferences) => void;
    const pendingSave = new Promise<AudioSchedulePreferences>((r) => {
      resolveSave = r;
    });
    apiMock.saveSchedulePreferences.mockReturnValueOnce(pendingSave);
    const user = userEvent.setup();
    const fifth = render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    fifth.unmount();
    await act(async () => {
      resolveSave(preferences);
      await pendingSave;
    });

    let rejectSave!: (e: Error) => void;
    const failingSave = new Promise<AudioSchedulePreferences>((_r, rej) => {
      rejectSave = rej;
    });
    apiMock.saveSchedulePreferences.mockReturnValueOnce(failingSave);
    const sixth = render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    sixth.unmount();
    await act(async () => {
      rejectSave(new Error("ignored-save"));
      await failingSave.catch(() => {});
    });

    let resolveSaveWeek!: (v: AudioScheduleWeek) => void;
    const pendingSaveWeek = new Promise<AudioScheduleWeek>((r) => {
      resolveSaveWeek = r;
    });
    apiMock.saveSchedulePreferences.mockResolvedValueOnce(preferences);
    apiMock.scheduleWeek
      .mockResolvedValueOnce(week)
      .mockReturnValueOnce(pendingSaveWeek);
    const seventh = render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    await waitFor(() => expect(apiMock.saveSchedulePreferences).toHaveBeenCalled());
    seventh.unmount();
    await act(async () => {
      resolveSaveWeek(week);
      await pendingSaveWeek;
    });

    let resolveErase!: (v: { deleted: boolean }) => void;
    const pendingErase = new Promise<{ deleted: boolean }>((r) => {
      resolveErase = r;
    });
    apiMock.scheduleWeek.mockResolvedValue(week);
    apiMock.deleteSchedulePreferences.mockReturnValueOnce(pendingErase);
    const eighth = render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    await user.click(screen.getByRole("button", { name: "Delete my schedule" }));
    eighth.unmount();
    await act(async () => {
      resolveErase({ deleted: true });
      await pendingErase;
    });

    let rejectErase!: (e: Error) => void;
    const failingErase = new Promise<{ deleted: boolean }>((_r, rej) => {
      rejectErase = rej;
    });
    apiMock.deleteSchedulePreferences.mockReturnValueOnce(failingErase);
    const ninth = render(<SchedulePage />);
    await screen.findByText("Week of 2026-09-21");
    await user.click(screen.getByRole("button", { name: "Delete my schedule" }));
    ninth.unmount();
    await act(async () => {
      rejectErase(new Error("ignored-erase"));
      await failingErase.catch(() => {});
    });
  });

  it("renders 90-minute BRAC ultradian blocks, optional solar anchors, polar regime, and coordinate inputs", async () => {
    apiMock.schedulePreferences.mockResolvedValueOnce({
      preferences: { ...preferences, latitude: 47.3769, longitude: 8.5417 },
    });
    apiMock.scheduleWeek
      .mockResolvedValueOnce({
        ...week,
        ultradian_days: [
          {
            day: "2026-06-15",
            solar_day: {
              day: "2026-06-15",
              time_zone: "Europe/Zurich",
              latitude_deg: 47.3769,
              longitude_deg: 8.5417,
              regime: "normal",
              solar_noon: "2026-06-15T13:26:00+02:00",
              sunrise: "2026-06-15T05:29:00+02:00",
              sunset: "2026-06-15T21:24:00+02:00",
              daylight_minutes: 955,
              declination_deg: 23.3,
              equation_of_time_minutes: -0.3,
              model: "meeus_noaa_zenith_90_833",
            },
            brac_blocks: [
              {
                cycle_index: 1,
                phase: "focus",
                start: "2026-06-15T07:00:00+02:00",
                end: "2026-06-15T08:10:00+02:00",
                duration_minutes: 70,
                solar_window: "morning_light",
              },
              {
                cycle_index: 1,
                phase: "recovery",
                start: "2026-06-15T08:10:00+02:00",
                end: "2026-06-15T08:30:00+02:00",
                duration_minutes: 20,
                solar_window: "morning_light",
              },
              {
                cycle_index: 0,
                phase: "wind_down",
                start: "2026-06-15T22:00:00+02:00",
                end: "2026-06-15T23:00:00+02:00",
                duration_minutes: 60,
                solar_window: "evening_after_sunset",
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        ...week,
        ultradian_days: [
          {
            day: "2026-06-22",
            solar_day: {
              day: "2026-06-22",
              time_zone: "Europe/Oslo",
              latitude_deg: 69.6492,
              longitude_deg: 18.9553,
              regime: "polar_day",
              solar_noon: "2026-06-22T12:46:00+02:00",
              sunrise: null,
              sunset: null,
              daylight_minutes: 1440,
              declination_deg: 23.4,
              equation_of_time_minutes: -1.8,
              model: "meeus_noaa_zenith_90_833",
            },
            brac_blocks: [],
          },
        ],
      })
      .mockResolvedValueOnce({
        ...week,
        ultradian_days: [{ day: "2026-06-29", solar_day: null, brac_blocks: [] }],
      });

    const user = userEvent.setup();
    render(<SchedulePage />);
    const summary = await screen.findByTestId("brac-day-summary");
    expect(summary.textContent).toContain("Apparent sunrise");
    expect(summary.textContent).toContain("07:00–08:10");
    expect(summary.textContent).toContain("Cycle 1 Focus");
    expect(summary.textContent).toContain("Cycle 1 Recovery");
    expect(summary.textContent).toContain("22:00–23:00");
    expect(summary.textContent).toContain("Wind-down");

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(screen.getByTestId("brac-day-summary").textContent).toContain("Polar day");
    });

    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => {
      expect(screen.getByTestId("brac-day-summary").textContent).toContain("Solar coordinates not set");
    });

    // Toggling Show 90-minute BRAC rhythm off sends includeBrac: false and hides the timetable.
    apiMock.scheduleWeek.mockResolvedValueOnce({ ...week, ultradian_days: [] });
    await user.click(screen.getByLabelText("Show 90-minute BRAC rhythm"));
    await waitFor(() => {
      expect(apiMock.scheduleWeek).toHaveBeenCalledWith(week.week_start, { includeBrac: false });
      expect(screen.queryByTestId("ultradian-timetable")).not.toBeInTheDocument();
    });

    // Unpaired latitude without longitude shows an inline error before calling save.
    const latInput = screen.getByLabelText("Latitude");
    const lonInput = screen.getByLabelText("Longitude");
    fireEvent.change(latInput, { target: { value: "40.7128" } });
    fireEvent.change(lonInput, { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Save and build week" }));
    expect(screen.getByRole("alert").textContent).toMatch(/both latitude and longitude/i);

    fireEvent.change(lonInput, { target: { value: "-74.0060" } });
    fireEvent.change(latInput, { target: { value: "" } });
    fireEvent.change(lonInput, { target: { value: "" } });
  });

  it("preserves the requested next week when toggling BRAC while navigation is still in flight", async () => {
    const weekNov23 = {
      ...week,
      week_start: "2026-11-23",
      week_end: "2026-11-29",
    };
    const weekNov30WithBrac = {
      ...week,
      week_start: "2026-11-30",
      week_end: "2026-12-06",
    };
    const weekNov30NoBrac = {
      ...weekNov30WithBrac,
      ultradian_days: [],
    };

    let resolveNext!: (value: typeof weekNov30WithBrac) => void;
    let resolveToggle!: (value: typeof weekNov30NoBrac) => void;
    const nextPromise = new Promise<typeof weekNov30WithBrac>((resolve) => {
      resolveNext = resolve;
    });
    const togglePromise = new Promise<typeof weekNov30NoBrac>((resolve) => {
      resolveToggle = resolve;
    });

    apiMock.schedulePreferences.mockResolvedValue({ preferences });
    apiMock.scheduleWeek
      .mockResolvedValueOnce(weekNov23)
      .mockImplementationOnce(() => nextPromise)
      .mockImplementationOnce(() => togglePromise);

    const user = userEvent.setup();
    render(<SchedulePage />);
    expect(await screen.findByText(/2026-11-23/)).toBeInTheDocument();

    // Start navigating to 2026-11-30, then toggle BRAC off before that request resolves.
    await user.click(screen.getByRole("button", { name: "Next" }));
    await user.click(screen.getByLabelText("Show 90-minute BRAC rhythm"));

    expect(apiMock.scheduleWeek).toHaveBeenNthCalledWith(2, "2026-11-30");
    expect(apiMock.scheduleWeek).toHaveBeenNthCalledWith(3, "2026-11-30", { includeBrac: false });

    // Resolve the newer toggle response first, then the slower superseded navigation response.
    resolveToggle(weekNov30NoBrac);
    await waitFor(() => {
      expect(screen.getByText(/2026-11-30/)).toBeInTheDocument();
      expect(screen.queryByTestId("ultradian-timetable")).not.toBeInTheDocument();
    });

    resolveNext(weekNov30WithBrac);
    await Promise.resolve();
    expect(screen.getByText(/2026-11-30/)).toBeInTheDocument();
    expect(screen.queryByTestId("ultradian-timetable")).not.toBeInTheDocument();
  });
});
