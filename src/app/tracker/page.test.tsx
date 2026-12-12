// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the tracker screen
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announceWithdrawal } from "@/lib/privacy-choice";
import type { Observation, ObservationTrend, ObservationType, TrackerDay } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  checkBiometricCollection: vi.fn(),
  observationTypes: vi.fn(),
  recordObservation: vi.fn(),
  trackerToday: vi.fn(),
  observationTrend: vi.fn(),
  deleteObservation: vi.fn(),
  scheduleWeek: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import TrackerPage from "./page";

const TYPES: ObservationType[] = [
  {
    type: "mood",
    name: "Mood",
    kind: "measure",
    unit: "rating 0-10",
    minimum: 0,
    maximum: 10,
    direction: "higher_is_better",
  },
  {
    type: "stress",
    name: "Stress",
    kind: "measure",
    unit: "rating 0-10",
    minimum: 0,
    maximum: 10,
    direction: "lower_is_better",
  },
  {
    type: "meal",
    name: "Meal",
    kind: "event",
    unit: "",
    minimum: null,
    maximum: null,
    direction: "neutral",
  },
];

const ENTRY: Observation = {
  id: "obs_1",
  type: "mood",
  kind: "measure",
  unit: "rating 0-10",
  value: 7,
  started_at: "2026-09-16T08:30:00+02:00",
  ended_at: null,
  recorded_at: "2026-09-16T08:30:01+02:00",
  provenance: "self_report",
  source: "",
  consent_id: null,
  consent_basis: "entered by the account holder",
  note: "",
};

const FROM_JOURNAL: Observation = {
  ...ENTRY,
  id: "mood_journal:m1:mood",
  value: 6,
  projected_from: {
    record: "mood_journal",
    entry_id: "m1",
    route: "/api/v1/therapy/mood/entries",
  },
};

const IMPORTED: Observation = {
  ...ENTRY,
  id: "obs_2",
  type: "hrv_rmssd",
  unit: "ms",
  value: 44,
  provenance: "connected_app",
  source: "oura",
  consent_id: "con_1",
  consent_basis: "consent con_1",
};

const DAY: TrackerDay = {
  time_zone: "Europe/Bratislava",
  day_start: "2026-09-16T00:00:00+02:00",
  day_end: "2026-09-17T00:00:00+02:00",
  count: 3,
  by_type: { mood: [ENTRY, FROM_JOURNAL], hrv_rmssd: [IMPORTED] },
};

const TREND: ObservationTrend = {
  type: "mood",
  unit: "rating 0-10",
  direction: "higher_is_better",
  trend: "improving",
  change_pct: 12.5,
  sample_size: 4,
  basis: "least-squares fit over the account's own recorded observations",
};

beforeEach(() => {
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.checkBiometricCollection.mockReset().mockResolvedValue({ allowed: true });
  apiMock.observationTypes.mockResolvedValue({ types: TYPES, limits: {} });
  apiMock.trackerToday.mockResolvedValue(DAY);
  apiMock.observationTrend.mockResolvedValue(TREND);
  apiMock.recordObservation.mockResolvedValue(ENTRY);
  apiMock.deleteObservation.mockResolvedValue({ deleted: true, observation_id: "obs_1" });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("Tracker", () => {
  it("keeps imports available when the choice is missing or offline and retries explicitly", async () => {
    apiMock.trackerToday.mockResolvedValue({ ...DAY, count: 1, by_type: { hrv_rmssd: [IMPORTED] } });
    apiMock.checkBiometricCollection.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({});
    render(<TrackerPage />);
    expect(await screen.findByText(/Recording is paused/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).toBeNull();
    await userEvent.click(screen.getByText("Check again"));
    expect(await screen.findByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByText("from a connected app")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Check again"));
    expect(await screen.findByLabelText("Value")).toHaveValue(6);
    expect(apiMock.recordObservation).not.toHaveBeenCalled();
  });

  it("checks again before transmission and discards both draft fields on denial", async () => {
    render(<TrackerPage />);
    await userEvent.type(await screen.findByLabelText("Note"), "private");
    await userEvent.clear(screen.getByLabelText("Value"));
    await userEvent.type(screen.getByLabelText("Value"), "9");
    apiMock.checkBiometricCollection.mockResolvedValueOnce({ allowed: false });
    await userEvent.click(screen.getByText("Record"));
    expect(apiMock.recordObservation).not.toHaveBeenCalled();
    await userEvent.click(await screen.findByText("Check again"));
    expect(await screen.findByLabelText("Note")).toHaveValue("");
    expect(screen.getByLabelText("Value")).toHaveValue(6);
    apiMock.recordObservation.mockRejectedValueOnce(new Error(JSON.stringify({
      code: "privacy_choice_required", purpose: "PUR-BIOMETRIC",
    })));
    await userEvent.click(screen.getByText("Record"));
    expect(await screen.findByText(/allow biometric processing/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Note")).toBeNull();
  });

  it.each(["allow", "offline", "saved", "failed"])(
    "ignores a late %s answer after withdrawal",
    async (outcome) => {
      let finish!: () => void;
      const pending = new Promise((resolve, reject) => {
        finish = () => {
          if (outcome === "offline" || outcome === "failed") reject(new Error("late"));
          else resolve(outcome === "allow" ? { allowed: true } : ENTRY);
        };
      });
      render(<TrackerPage />);
      await screen.findByLabelText("Note");
      const saving = outcome === "saved" || outcome === "failed";
      if (saving) apiMock.recordObservation.mockReturnValueOnce(pending);
      else apiMock.checkBiometricCollection.mockReturnValueOnce(pending);
      await userEvent.click(screen.getByText("Record"));
      expect(screen.getByText("Saving…")).toBeDisabled();
      announceWithdrawal("PUR-BIOMETRIC");
      await screen.findByText(/allow biometric processing/);
      await act(async () => { finish(); });
      expect(screen.queryByLabelText("Note")).toBeNull();
      expect(screen.queryByText("late")).toBeNull();
      expect(screen.getByText(/allow biometric processing/)).toBeInTheDocument();
      expect(apiMock.recordObservation).toHaveBeenCalledTimes(saving ? 1 : 0);
      expect(apiMock.trackerToday).toHaveBeenCalledTimes(2);
    },
  );

  it("renders a single projected event without a value when the optional schedule is unavailable", async () => {
    const schedule = apiMock.scheduleWeek;
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions").mockImplementationOnce(() => {
      throw new RangeError("Unavailable local time zone");
    });
    try {
      Reflect.deleteProperty(apiMock, "scheduleWeek");
      apiMock.trackerToday.mockResolvedValueOnce({
        ...DAY, count: 1, by_type: { practice: [{
          ...FROM_JOURNAL, type: "practice", value: null,
          projected_from: { ...FROM_JOURNAL.projected_from, record: "practice_journal" },
        }] },
      });
      apiMock.observationTrend.mockResolvedValueOnce({
        ...TREND, trend: "pending", sample_size: 1, projected_entries: 1, change_pct: null,
      });
      render(<TrackerPage />);
      expect(await screen.findByText("kept elsewhere")).toBeInTheDocument();
      expect(screen.getByText(/1 entry, 1 from your mood journal/)).toBeInTheDocument();
      expect(screen.getByText("pending")).toBeInTheDocument();
      expect(apiMock.trackerToday).toHaveBeenCalledWith("UTC");
      expect(screen.queryByRole("button", { name: /^Delete / })).toBeNull();
    } finally {
      apiMock.scheduleWeek = schedule;
      zone.mockRestore();
    }
  });

  it("keeps diary projections independent from late schedule errors on account change", async () => {
    let fail!: (error: Error) => void;
    apiMock.scheduleWeek.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }))
      .mockRejectedValueOnce(new Error("No schedule"));
    const zone = vi.spyOn(Intl.DateTimeFormat.prototype, "resolvedOptions");
    zone.mockReturnValueOnce({ ...Intl.DateTimeFormat().resolvedOptions(), timeZone: "" });
    try {
      const { rerender } = render(<TrackerPage />);
      await screen.findByText("from your mood journal");
      expect(apiMock.trackerToday).toHaveBeenCalledWith("UTC");
      authState.user = { id: "new", display_name: "Second", email: "two@example.org" };
      apiMock.trackerToday.mockResolvedValueOnce({ ...DAY, count: 0, by_type: {} });
      rerender(<TrackerPage />);
      await act(async () => { fail(new Error("Old schedule")); });
      expect(screen.queryByText("from your mood journal")).toBeNull();
      expect(screen.getByText("Nothing recorded yet today.")).toBeInTheDocument();
    } finally {
      zone.mockRestore();
    }
  });

  it("drops the journal and its trend immediately when another tab withdraws", async () => {
    apiMock.observationTrend.mockResolvedValueOnce({ ...TREND, projected_entries: 3 });
    render(<TrackerPage />);
    await screen.findByText(/3 from your mood journal/);
    apiMock.trackerToday.mockResolvedValueOnce({ ...DAY, count: 1, by_type: { hrv_rmssd: [IMPORTED] } });
    announceWithdrawal("PUR-BIOMETRIC");
    await waitFor(() => expect(apiMock.trackerToday).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("from a connected app")).toBeInTheDocument();
    expect(screen.queryByText("you entered this")).toBeNull();
    expect(screen.queryByText(/from your mood journal/)).toBeNull();
    expect(screen.queryByLabelText("Value")).toBeNull();
  });

  it("offers only the types that carry a value", async () => {
    render(<TrackerPage />);
    await waitFor(() => expect(apiMock.observationTypes).toHaveBeenCalled());
    const options = await screen.findAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual([
      "Mood (rating 0-10)",
      "Stress (rating 0-10)",
    ]);
  });

  it("asks for today in the browser's own time zone", async () => {
    render(<TrackerPage />);
    await waitFor(() => expect(apiMock.trackerToday).toHaveBeenCalled());
    const asked = apiMock.trackerToday.mock.calls[0][0] as string;
    expect(asked).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  });

  it("shows where each value came from", async () => {
    render(<TrackerPage />);
    expect(await screen.findByText("you entered this")).toBeInTheDocument();
    expect(await screen.findByText("from a connected app")).toBeInTheDocument();
  });

  it("records what the person entered, timed now", async () => {
    const user = userEvent.setup();
    render(<TrackerPage />);
    await screen.findByLabelText("Value");
    await user.clear(screen.getByLabelText("Value"));
    await user.type(screen.getByLabelText("Value"), "8");
    await user.type(screen.getByLabelText("Note"), "after a walk");
    await user.click(screen.getByRole("button", { name: "Record" }));

    await waitFor(() => expect(apiMock.recordObservation).toHaveBeenCalled());
    const body = apiMock.recordObservation.mock.calls[0][0] as Record<string, unknown>;
    expect(body.type).toBe("mood");
    expect(body.value).toBe(8);
    expect(body.note).toBe("after a walk");
    expect(String(body.started_at)).toMatch(/Z$|[+-]\d\d:\d\d$/);
  });

  it("reports a trend with what it rests on", async () => {
    render(<TrackerPage />);
    expect(await screen.findByText("improving")).toBeInTheDocument();
    expect(await screen.findByText(/least-squares fit/)).toBeInTheDocument();
    expect(await screen.findByText(/4 entries/)).toBeInTheDocument();
  });

  it("keeps the screen usable when there is no trend yet", async () => {
    apiMock.observationTrend.mockRejectedValue(new Error("nope"));
    render(<TrackerPage />);
    await waitFor(() => expect(apiMock.trackerToday).toHaveBeenCalled());
    expect(screen.queryByText(/least-squares fit/)).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Record" })).toBeInTheDocument();
  });

  it("does not offer to delete an entry it cannot delete", async () => {
    render(<TrackerPage />);
    await screen.findByText("you entered this");
    expect(await screen.findByText("from your mood journal")).toBeInTheDocument();
    expect(await screen.findByText("edit it there")).toBeInTheDocument();
    // One deletable entry is shown for each row the tracker owns, and none for the journal's.
    const deletes = screen.getAllByRole("button", { name: /^Delete / });
    expect(deletes).toHaveLength(2);
  });

  it("says how much of a trend came from the journal", async () => {
    apiMock.observationTrend.mockResolvedValue({ ...TREND, projected_entries: 3 });
    render(<TrackerPage />);
    expect(await screen.findByText(/3 from your mood journal/)).toBeInTheDocument();
  });

  it("deletes an entry and reloads the day", async () => {
    const user = userEvent.setup();
    render(<TrackerPage />);
    const button = await screen.findByRole("button", { name: "Delete mood entry" });
    await user.click(button);
    await waitFor(() => expect(apiMock.deleteObservation).toHaveBeenCalledWith("obs_1"));
    expect(apiMock.trackerToday).toHaveBeenCalledTimes(2);
  });

  it("says what failed instead of showing an empty day", async () => {
    apiMock.trackerToday.mockRejectedValue(new Error("network down"));
    render(<TrackerPage />);
    expect(await screen.findByText("network down")).toBeInTheDocument();
  });

  it("sends a person with no session to the login screen", async () => {
    authState.user = null;
    render(<TrackerPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });

  it("discards a slower trend response and error after switching observation types", async () => {
    let resolveSlowMood!: (v: ObservationTrend) => void;
    const slowMoodTrend = new Promise<ObservationTrend>((r) => {
      resolveSlowMood = r;
    });
    const stressTrend: ObservationTrend = {
      type: "stress",
      unit: "rating 0-10",
      direction: "lower_is_better",
      trend: "declining",
      change_pct: -8.0,
      sample_size: 5,
      basis: "least-squares fit over the account's own recorded observations",
    };
    apiMock.observationTrend
      .mockReturnValueOnce(slowMoodTrend)
      .mockResolvedValueOnce(stressTrend);

    const user = userEvent.setup();
    render(<TrackerPage />);
    await screen.findByRole("option", { name: "Stress (rating 0-10)" });
    await user.selectOptions(screen.getByLabelText("Observation type"), "stress");
    expect(await screen.findByText("declining")).toBeInTheDocument();

    await act(async () => {
      resolveSlowMood(TREND);
      await slowMoodTrend;
    });
    expect(screen.getByText("declining")).toBeInTheDocument();
    expect(screen.queryByText("improving")).not.toBeInTheDocument();

    // Now ensure a slower rejection for stress cannot surface after switching back to mood.
    let rejectSlowDay!: (e: Error) => void;
    const failingDay = new Promise<TrackerDay>((_res, rej) => {
      rejectSlowDay = rej;
    });
    apiMock.trackerToday.mockReturnValueOnce(failingDay).mockResolvedValueOnce(DAY);
    apiMock.observationTrend.mockResolvedValueOnce(TREND).mockResolvedValueOnce(stressTrend);

    await user.selectOptions(screen.getByLabelText("Observation type"), "mood");
    await user.selectOptions(screen.getByLabelText("Observation type"), "stress");
    expect(await screen.findByText("declining")).toBeInTheDocument();

    await act(async () => {
      rejectSlowDay(new Error("stale mood failure"));
      await failingDay.catch(() => {});
    });
    expect(screen.queryByText("stale mood failure")).not.toBeInTheDocument();
  });

  it("refreshes the newly selected measure if switched while saving an entry", async () => {
    let resolveSave!: (v: Observation) => void;
    const pendingSave = new Promise<Observation>((r) => {
      resolveSave = r;
    });
    const stressTrend: ObservationTrend = {
      type: "stress",
      unit: "rating 0-10",
      direction: "lower_is_better",
      trend: "falling",
      change_pct: -5.0,
      sample_size: 3,
      basis: "least-squares fit over the account's own recorded observations",
    };
    apiMock.recordObservation.mockReturnValueOnce(pendingSave);
    apiMock.observationTrend.mockImplementation((type: string) =>
      Promise.resolve(type === "stress" ? stressTrend : TREND),
    );

    const user = userEvent.setup();
    render(<TrackerPage />);
    await screen.findByText("improving");

    await user.click(screen.getByRole("button", { name: "Record" }));
    await user.selectOptions(screen.getByLabelText("Observation type"), "stress");
    expect(await screen.findByText("falling")).toBeInTheDocument();

    await act(async () => {
      resolveSave(ENTRY);
      await pendingSave;
    });
    // The post-save refresh must ask for stress (current selection), not revert to mood.
    expect(await screen.findByText("falling")).toBeInTheDocument();
    expect(screen.queryByText("improving")).not.toBeInTheDocument();
  });

  it("discards stale observationTypes responses and errors after switching accounts", async () => {
    let resolveTypes1!: (v: { types: ObservationType[]; limits: Record<string, unknown> }) => void;
    const pendingTypes1 = new Promise<{ types: ObservationType[]; limits: Record<string, unknown> }>(
      (r) => {
        resolveTypes1 = r;
      },
    );
    const user2Types: ObservationType[] = [
      {
        type: "focus",
        name: "Focus",
        kind: "measure",
        unit: "rating 0-10",
        minimum: 0,
        maximum: 10,
        direction: "higher_is_better",
      },
    ];
    apiMock.observationTypes
      .mockReturnValueOnce(pendingTypes1)
      .mockResolvedValueOnce({ types: user2Types, limits: {} });

    const { rerender } = render(<TrackerPage />);
    authState.user = { id: "2", email: "b@c.d", display_name: "Other" };
    rerender(<TrackerPage />);
    expect(await screen.findByRole("option", { name: "Focus (rating 0-10)" })).toBeInTheDocument();

    await act(async () => {
      resolveTypes1({ types: TYPES, limits: {} });
      await pendingTypes1;
    });
    expect(screen.getByRole("option", { name: "Focus (rating 0-10)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Mood (rating 0-10)" })).not.toBeInTheDocument();

    // Also discard a stale observationTypes rejection after switching accounts again.
    let rejectTypes2!: (e: Error) => void;
    const failingTypes2 = new Promise<{ types: ObservationType[]; limits: Record<string, unknown> }>(
      (_res, rej) => {
        rejectTypes2 = rej;
      },
    );
    apiMock.observationTypes
      .mockReturnValueOnce(failingTypes2)
      .mockResolvedValueOnce({ types: user2Types, limits: {} });
    authState.user = { id: "3", email: "c@d.e", display_name: "Third" };
    rerender(<TrackerPage />);
    authState.user = { id: "4", email: "d@e.f", display_name: "Fourth" };
    rerender(<TrackerPage />);
    expect(await screen.findByRole("option", { name: "Focus (rating 0-10)" })).toBeInTheDocument();

    await act(async () => {
      rejectTypes2(new Error("stale types error"));
      await failingTypes2.catch(() => {});
    });
    expect(screen.queryByText("stale types error")).not.toBeInTheDocument();
  });

  it("uses fallback messages when API calls reject with non-Error values", async () => {
    apiMock.observationTypes.mockRejectedValueOnce("bad-types");
    apiMock.trackerToday.mockResolvedValueOnce(DAY);
    const first = render(<TrackerPage />);
    expect(await screen.findByText("Could not load what can be recorded")).toBeInTheDocument();
    first.unmount();

    apiMock.observationTypes.mockRejectedValueOnce(new Error("types offline"));
    apiMock.trackerToday.mockResolvedValueOnce(DAY);
    const firstErr = render(<TrackerPage />);
    expect(await screen.findByText("types offline")).toBeInTheDocument();
    firstErr.unmount();

    apiMock.observationTypes.mockResolvedValueOnce({ types: TYPES, limits: {} });
    apiMock.trackerToday.mockRejectedValueOnce("bad-day");
    const second = render(<TrackerPage />);
    expect(await screen.findByText("Could not load your tracker")).toBeInTheDocument();
    second.unmount();

    // Also cover record and delete failures (both Error and non-Error rejections).
    apiMock.observationTypes.mockResolvedValue({ types: TYPES, limits: {} });
    apiMock.trackerToday.mockResolvedValue(DAY);
    apiMock.observationTrend.mockResolvedValue(TREND);
    apiMock.recordObservation
      .mockRejectedValueOnce(new Error("record denied"))
      .mockRejectedValueOnce("bad-record");
    apiMock.deleteObservation
      .mockRejectedValueOnce(new Error("delete denied"))
      .mockRejectedValueOnce("bad-delete");

    const user = userEvent.setup();
    render(<TrackerPage />);
    await screen.findByText("you entered this");

    await user.click(screen.getByRole("button", { name: "Record" }));
    expect(await screen.findByText("record denied")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Record" }));
    expect(await screen.findByText("Could not record that")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete mood entry" }));
    expect(await screen.findByText("delete denied")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete mood entry" }));
    expect(await screen.findByText("Could not delete that entry")).toBeInTheDocument();
  });

  it("displays today's 90-minute BRAC timetable alongside tracker observations", async () => {
    apiMock.observationTypes.mockResolvedValue({ types: TYPES, limits: {} });
    apiMock.trackerToday.mockResolvedValue(DAY);
    apiMock.observationTrend.mockResolvedValue(TREND);
    apiMock.scheduleWeek.mockResolvedValue({
      week_start: "2026-06-15",
      time_zone: "Europe/Bratislava",
      reminder_delivery: "calendar_export",
      disclaimer: "Optional.",
      evaluation_route: "/experiments",
      slots: [],
      rules: [],
      signals: { hrv_declining: null, rhr_rising: null, high_activity: null },
      ultradian_days: [
        {
          day: "2026-06-15",
          solar_day: null,
          brac_blocks: [
            {
              cycle_index: 1,
              phase: "focus",
              start: "2026-06-15T07:00:00+02:00",
              end: "2026-06-15T08:30:00+02:00",
              duration_minutes: 90,
              solar_window: "morning_daylight",
            },
            {
              cycle_index: 0,
              phase: "wind_down",
              start: "2026-06-15T22:00:00+02:00",
              end: "2026-06-15T23:00:00+02:00",
              duration_minutes: 60,
              solar_window: "after_sunset",
            },
          ],
        },
      ],
    });

    render(<TrackerPage />);
    const timetable = await screen.findByTestId("ultradian-timetable");
    expect(timetable).toHaveAttribute("data-mode", "today");
    expect(timetable.textContent).toContain("07:00–08:30");
    expect(timetable.textContent).toContain("22:00–23:00");
    expect(timetable.textContent).toContain("Wind-down");
  });
});
