// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the tracker screen
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Observation, ObservationTrend, ObservationType, TrackerDay } from "@/lib/api";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  observationTypes: vi.fn(),
  recordObservation: vi.fn(),
  trackerToday: vi.fn(),
  observationTrend: vi.fn(),
  deleteObservation: vi.fn(),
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
});
