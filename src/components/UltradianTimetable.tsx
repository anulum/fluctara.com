// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Reusable 90-minute BRAC ultradian and solar daylight timetable
"use client";

import { useMemo, useState } from "react";
import type { AudioScheduleSolarDay, AudioScheduleUltradianDay } from "@/lib/api";

/** Display options for the 90-minute BRAC ultradian and apparent solar daylight timetable. */
export interface UltradianTimetableProps {
  /** Whether to offer all 7 days with interactive day tabs or focus on today only. */
  mode: "week" | "today";
  /** Account IANA time zone used for formatting all local wall-clock times. */
  timeZone: string;
  /** Server-computed ultradian day plans (up to 7 local calendar days). */
  ultradianDays: AudioScheduleUltradianDay[];
  /** Optional section heading override. */
  title?: string;
}

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function formatLocalClock(iso: string, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date(iso));
  } catch {
    return iso.slice(11, 16);
  }
}

function todayLocalIso(timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fall back to UTC ISO date below when Intl rejects the time zone.
  }
  return new Date().toISOString().slice(0, 10);
}

function formatDayTabLabel(isoDay: string): string {
  const [y, m, d] = isoDay.split("-").map((v) => Number(v));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return isoDay;
  const weekday = WEEKDAYS_SHORT[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
  return `${weekday} ${isoDay}`;
}

function formatDaylightDuration(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
}

function describeSolarDay(solar: AudioScheduleSolarDay | null, timeZone: string): string {
  if (!solar) {
    return "Solar coordinates not set — add paired latitude and longitude in Schedule preferences for apparent sunrise, solar noon, and sunset.";
  }
  const noon = formatLocalClock(solar.solar_noon, timeZone);
  if (solar.regime === "normal" && solar.sunrise && solar.sunset) {
    const sunrise = formatLocalClock(solar.sunrise, timeZone);
    const sunset = formatLocalClock(solar.sunset, timeZone);
    return `Apparent sunrise ${sunrise} · Solar noon ${noon} · Apparent sunset ${sunset} (${formatDaylightDuration(solar.daylight_minutes)} daylight)`;
  }
  if (solar.regime === "polar_day") {
    return `Polar day — continuous apparent daylight · Solar noon ${noon}`;
  }
  return `Polar night — sun remains below apparent horizon · Solar noon ${noon}`;
}

function phaseLabel(phase: "focus" | "recovery" | "wind_down", cycleIndex: number): string {
  if (phase === "focus") return `Cycle ${cycleIndex} Focus`;
  if (phase === "recovery") return `Cycle ${cycleIndex} Recovery`;
  return "Wind-down";
}

function phaseBadgeStyle(phase: "focus" | "recovery" | "wind_down"): string {
  if (phase === "focus") return "border-accent/40 bg-accent/10 text-foreground";
  if (phase === "recovery") return "border-emerald-500/40 bg-emerald-500/10 text-foreground";
  return "border-indigo-400/40 bg-indigo-400/10 text-foreground";
}

/**
 * Displays complete waking-day Kleitman 90-minute BRAC focus, recovery, and wind-down blocks
 * paired with apparent local solar anchors (90.833-degree apparent horizon zenith).
 */
export function UltradianTimetable({
  mode,
  timeZone,
  ultradianDays,
  title = "90-minute BRAC ultradian rhythm & solar daylight",
}: UltradianTimetableProps) {
  const defaultDay = useMemo(() => {
    if (ultradianDays.length === 0) return "";
    if (mode === "today") {
      const localToday = todayLocalIso(timeZone);
      return ultradianDays.find((d) => d.day === localToday)?.day ?? ultradianDays[0].day;
    }
    return ultradianDays[0].day;
  }, [mode, timeZone, ultradianDays]);

  const [selectedDay, setSelectedDay] = useState<string>("");

  const activeDay = useMemo(() => {
    if (ultradianDays.length === 0) return null;
    if (mode === "week" && selectedDay) {
      const matched = ultradianDays.find((d) => d.day === selectedDay);
      if (matched) return matched;
    }
    return ultradianDays.find((d) => d.day === defaultDay) ?? ultradianDays[0];
  }, [mode, selectedDay, defaultDay, ultradianDays]);

  if (!activeDay) return null;

  return (
    <section
      className="mt-6 rounded-xl border border-border bg-surface p-5"
      aria-label={title}
      data-testid="ultradian-timetable"
      data-mode={mode}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="font-mono text-xs text-muted">{timeZone}</span>
      </div>
      <p className="mt-1 text-xs text-muted">
        Complete waking-day Kleitman 90-minute focus, recovery, and wind-down blocks in {timeZone}.
      </p>

      {mode === "week" && ultradianDays.length > 1 && (
        <div
          role="tablist"
          aria-label="Ultradian timetable day"
          className="mt-3 flex flex-wrap gap-1.5"
        >
          {ultradianDays.map((dayPlan) => {
            const isSelected = dayPlan.day === activeDay.day;
            return (
              <button
                key={dayPlan.day}
                type="button"
                role="tab"
                aria-selected={isSelected}
                data-testid={`brac-day-tab-${dayPlan.day}`}
                onClick={() => setSelectedDay(dayPlan.day)}
                className={`min-h-9 rounded-full border px-3 py-1 font-mono text-xs transition-colors ${
                  isSelected
                    ? "border-accent bg-accent/15 font-semibold text-foreground"
                    : "border-border bg-surface-2 text-muted hover:text-foreground"
                }`}
              >
                {formatDayTabLabel(dayPlan.day)}
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-3 space-y-2 text-xs" data-testid="brac-day-summary" data-day={activeDay.day}>
        <p className="font-medium text-foreground" data-testid="brac-solar-summary">
          {formatDayTabLabel(activeDay.day)} · {describeSolarDay(activeDay.solar_day, timeZone)}
        </p>

        {activeDay.brac_blocks.length === 0 ? (
          <p className="rounded-lg border border-border/70 bg-background/40 px-3 py-2 text-muted">
            No BRAC blocks scheduled for {activeDay.day} (skipped because wake or sleep falls on a
            nonexistent local daylight-saving transition time, or the waking span is empty).
          </p>
        ) : (
          <ul
            className="grid gap-1.5 sm:grid-cols-2"
            data-testid="brac-block-list"
            aria-label={`BRAC blocks for ${activeDay.day}`}
          >
            {activeDay.brac_blocks.map((blk, idx) => (
              <li
                key={`${activeDay.day}-${blk.phase}-${blk.cycle_index}-${idx}`}
                data-testid="brac-block-item"
                data-phase={blk.phase}
                className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 font-mono text-xs ${phaseBadgeStyle(blk.phase)}`}
              >
                <span>
                  {formatLocalClock(blk.start, timeZone)}–{formatLocalClock(blk.end, timeZone)}{" "}
                  <strong className="font-sans font-medium">
                    {phaseLabel(blk.phase, blk.cycle_index)}
                  </strong>
                </span>
                <span className="whitespace-nowrap text-[11px] text-muted">
                  {blk.duration_minutes}m · {blk.solar_window.replace(/_/g, " ")}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
