// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for UltradianTimetable (full waking-day 90-minute BRAC + solar anchors)
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { AudioScheduleUltradianDay } from "@/lib/api";
import { UltradianTimetable } from "./UltradianTimetable";

afterEach(cleanup);

function buildFullDay(day: string, regime: "normal" | "polar_day" = "normal"): AudioScheduleUltradianDay {
  return {
    day,
    solar_day: {
      day,
      time_zone: "Europe/Bratislava",
      latitude_deg: regime === "polar_day" ? 78.22 : 48.1486,
      longitude_deg: regime === "polar_day" ? 15.63 : 17.1077,
      regime,
      solar_noon: `${day}T12:00:00+01:00`,
      sunrise: regime === "normal" ? `${day}T06:30:00+01:00` : null,
      sunset: regime === "normal" ? `${day}T17:30:00+01:00` : null,
      daylight_minutes: regime === "normal" ? 660 : 1440,
      declination_deg: -7.5,
      equation_of_time_minutes: -12.1,
      model: "noaa_meeus_apparent_90.833",
    },
    brac_blocks: [
      { cycle_index: 1, phase: "focus", start: `${day}T07:00:00+01:00`, end: `${day}T08:30:00+01:00`, duration_minutes: 90, solar_window: "morning_daylight" },
      { cycle_index: 1, phase: "recovery", start: `${day}T08:30:00+01:00`, end: `${day}T08:50:00+01:00`, duration_minutes: 20, solar_window: "morning_daylight" },
      { cycle_index: 2, phase: "focus", start: `${day}T08:50:00+01:00`, end: `${day}T10:20:00+01:00`, duration_minutes: 90, solar_window: "morning_daylight" },
      { cycle_index: 2, phase: "recovery", start: `${day}T10:20:00+01:00`, end: `${day}T10:40:00+01:00`, duration_minutes: 20, solar_window: "morning_daylight" },
      { cycle_index: 3, phase: "focus", start: `${day}T10:40:00+01:00`, end: `${day}T12:10:00+01:00`, duration_minutes: 90, solar_window: "solar_noon" },
      { cycle_index: 3, phase: "recovery", start: `${day}T12:10:00+01:00`, end: `${day}T12:30:00+01:00`, duration_minutes: 20, solar_window: "afternoon_daylight" },
      { cycle_index: 4, phase: "focus", start: `${day}T12:30:00+01:00`, end: `${day}T14:00:00+01:00`, duration_minutes: 90, solar_window: "afternoon_daylight" },
      { cycle_index: 4, phase: "recovery", start: `${day}T14:00:00+01:00`, end: `${day}T14:20:00+01:00`, duration_minutes: 20, solar_window: "afternoon_daylight" },
      { cycle_index: 0, phase: "wind_down", start: `${day}T22:00:00+01:00`, end: `${day}T23:00:00+01:00`, duration_minutes: 60, solar_window: "after_sunset" },
    ],
  };
}

describe("UltradianTimetable", () => {
  it("renders all waking-day blocks without truncating at 6 and supports 7-day tab switching", () => {
    const days: AudioScheduleUltradianDay[] = [
      buildFullDay("2026-03-02"),
      buildFullDay("2026-03-03", "polar_day"),
      { day: "2026-03-08", solar_day: null, brac_blocks: [] },
    ];

    render(
      <UltradianTimetable
        mode="week"
        timeZone="Europe/Bratislava"
        ultradianDays={days}
      />,
    );

    // Monday displays all 9 blocks including evening wind-down (22:00-23:00) and apparent solar anchors.
    expect(screen.getAllByTestId("brac-block-item")).toHaveLength(9);
    expect(screen.getByTestId("brac-solar-summary").textContent).toMatch(
      /Apparent sunrise 06:30 .* Solar noon 12:00 .* Apparent sunset 17:30/,
    );
    expect(screen.getByText(/22:00–23:00/)).toBeInTheDocument();
    expect(screen.getByText("Wind-down")).toBeInTheDocument();

    // Switching to Tuesday displays polar day regime.
    fireEvent.click(screen.getByTestId("brac-day-tab-2026-03-03"));
    expect(screen.getByTestId("brac-day-summary")).toHaveAttribute("data-day", "2026-03-03");
    expect(screen.getByTestId("brac-solar-summary").textContent).toMatch(/Polar day/i);

    // Switching to skipped DST day displays clear empty notice.
    fireEvent.click(screen.getByTestId("brac-day-tab-2026-03-08"));
    expect(screen.getByText(/No BRAC blocks scheduled for 2026-03-08/i)).toBeInTheDocument();
  });

  it("renders single-day mode without a week tablist", () => {
    render(
      <UltradianTimetable
        mode="today"
        timeZone="Europe/Bratislava"
        ultradianDays={[buildFullDay("2026-03-02")]}
        title="Today's 90-minute BRAC & solar timing"
      />,
    );
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getAllByTestId("brac-block-item")).toHaveLength(9);
  });
});
