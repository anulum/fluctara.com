// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Calendar export tests
import { describe, expect, it } from "vitest";
import type { AudioScheduleWeek } from "@/lib/api";
import { weeklyCalendar } from "./audio-schedule";

const week: AudioScheduleWeek = {
  week_start: "2026-09-21",
  time_zone: "Europe/Zurich",
  slots: [{
    id: "2026-09-21:focus",
    goal: "focus",
    start: "2026-09-21T09:00:00+02:00",
    end: "2026-09-21T09:25:00+02:00",
    remind_at: "2026-09-21T08:50:00+02:00",
    basis: "usual wake time",
    shortened: false,
  }],
  rules: [],
  signals: { hrv_declining: null, rhr_rising: null, high_activity: null },
  disclaimer: "Personal planning only",
  reminder_delivery: "Import the calendar file",
  evaluation_route: "/experiments",
};

describe("weeklyCalendar", () => {
  it("exports a valid UTC event and a real ten-minute display alarm", () => {
    const calendar = weeklyCalendar(week, new Date("2026-09-19T00:00:00Z"));
    expect(calendar).toContain("DTSTART:20260921T070000Z\r\n");
    expect(calendar).toContain("DTEND:20260921T072500Z\r\n");
    expect(calendar).toContain("TRIGGER:-PT10M\r\n");
    expect(calendar).toContain("UID:2026-09-21:focus@schedule.fluctara.local\r\n");
    expect(calendar).not.toContain("hrv");
    expect(calendar.split("\r\n").every((line) => line.length <= 75)).toBe(true);
  });

  it("rejects malformed reminder timing", () => {
    expect(() => weeklyCalendar({
      ...week,
      slots: [{ ...week.slots[0], remind_at: "2026-09-21T10:00:00+02:00" }],
    })).toThrow("Invalid reminder interval");
  });
});
