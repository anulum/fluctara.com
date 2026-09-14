// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the COSMIC Moon view.

import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LunationCalendar } from "@/lib/cosmic-sky-api";
import { SNAPSHOT, deferred } from "./sky-fixtures";

const skyApi = vi.hoisted(() => ({ sky: vi.fn(), lunations: vi.fn() }));
vi.mock("@/lib/cosmic-sky-api", () => ({ cosmicSkyApi: skyApi }));

import { LUNATION_LOOK, MoonView, monthLabel } from "./MoonView";

const CALENDAR: LunationCalendar = {
  start: "2026-03-31T22:00:00Z",
  end: "2026-06-29T22:00:00Z",
  lunations: [
    { kind: "full_moon", moment: "2026-04-02T02:12:30Z" },
    { kind: "new_moon", moment: "2026-04-17T11:52:32Z" },
    { kind: "first_quarter", moment: "2026-04-30T23:30:00Z" },
    { kind: "last_quarter", moment: "2026-05-09T21:10:57Z" },
  ],
  ephemeris: SNAPSHOT.ephemeris,
  disclaimer: "Lunation disclaimer.",
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(Date.UTC(2026, 2, 31, 22, 0));
  skyApi.sky.mockReset().mockResolvedValue(SNAPSHOT);
  skyApi.lunations.mockReset().mockResolvedValue(CALENDAR);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("MoonView", () => {
  it("shows the current phase and the calendar grouped by month in the chosen zone", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoonView />);
    await waitFor(() =>
      expect(skyApi.lunations).toHaveBeenCalledWith("2026-03-31T22:00:00+00:00", 90),
    );
    expect(skyApi.sky).toHaveBeenCalledWith({ at: "2026-03-31T22:00:00+00:00", includeMinor: false });
    await user.selectOptions(screen.getByLabelText("Time zone"), "UTC");
    expect(await screen.findByRole("heading", { name: "April 2026" })).toBeInTheDocument();
    expect(screen.getByText("Waxing crescent")).toBeInTheDocument();
    expect(screen.getByText("Thu, 2 Apr 2026, 02:12")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "May 2026" })).toBeInTheDocument();
    expect(screen.getByText("Lunation disclaimer.")).toBeInTheDocument();
    // In Bratislava the late-April first quarter falls on 1 May.
    await user.selectOptions(screen.getByLabelText("Time zone"), "Europe/Bratislava");
    expect(screen.getByText("Fri, 1 May 2026, 01:30")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Look ahead"), "365");
    await waitFor(() => expect(skyApi.lunations).toHaveBeenLastCalledWith(expect.any(String), 365));
  });

  it("links the current phase to its Learn entry", async () => {
    const learn = vi.fn();
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoonView onLearn={learn} />);
    await user.click(await screen.findByRole("button", { name: "Learn about this phase" }));
    expect(learn).toHaveBeenCalledWith("lunar_phase:waxing_crescent");
  });

  it("shows the window chosen last even when an earlier answer is slower", async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoonView />);
    await screen.findByRole("heading", { name: "April 2026" });
    const slow = deferred<LunationCalendar>();
    const failing = deferred<LunationCalendar>();
    skyApi.lunations
      .mockReturnValueOnce(slow.promise)
      .mockResolvedValueOnce({ ...CALENDAR, lunations: [] })
      .mockReturnValueOnce(failing.promise)
      .mockResolvedValueOnce({ ...CALENDAR, lunations: [] });
    await user.selectOptions(screen.getByLabelText("Look ahead"), "30");
    await waitFor(() => expect(skyApi.lunations).toHaveBeenLastCalledWith(expect.any(String), 30));
    await user.selectOptions(screen.getByLabelText("Look ahead"), "180");
    expect(await screen.findByText("No principal phase in this window.")).toBeInTheDocument();
    await act(async () => slow.resolve(CALENDAR));
    expect(screen.getByText("No principal phase in this window.")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Look ahead"), "30");
    await waitFor(() => expect(skyApi.lunations).toHaveBeenLastCalledWith(expect.any(String), 30));
    await user.selectOptions(screen.getByLabelText("Look ahead"), "90");
    await waitFor(() => expect(skyApi.lunations).toHaveBeenLastCalledWith(expect.any(String), 90));
    await act(async () => failing.reject(new Error("late failure")));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says when a window holds no principal phase", async () => {
    skyApi.lunations.mockResolvedValueOnce({ ...CALENDAR, lunations: [] });
    render(<MoonView />);
    expect(await screen.findByText("No principal phase in this window.")).toBeInTheDocument();
  });

  it("reports failures and retries", async () => {
    skyApi.lunations.mockRejectedValueOnce(new Error("lunations down"));
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<MoonView />);
    expect(await screen.findByRole("alert")).toHaveTextContent("lunations down");
    skyApi.sky.mockRejectedValueOnce("opaque");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load the Moon");
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});

describe("helpers", () => {
  it("names months and draws each principal phase", () => {
    expect(monthLabel("2026-04-30T23:30:00Z", "Europe/Bratislava")).toBe("May 2026");
    expect(LUNATION_LOOK.full_moon.illumination).toBe(1);
    expect(LUNATION_LOOK.last_quarter.waxing).toBe(false);
  });
});
