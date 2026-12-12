// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personal audio schedule
"use client";

import { onWithdrawal } from "@/lib/privacy-choice";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { UltradianTimetable } from "@/components/UltradianTimetable";
import { api, type AudioSchedulePreferences, type AudioScheduleWeek } from "@/lib/api";
import { weeklyCalendar } from "@/lib/audio-schedule";
import { useAuth } from "@/lib/auth";

const RULE_NAMES: Record<keyof AudioSchedulePreferences["rules"], string> = {
  quiet_hours: "Respect quiet hours",
  focus: "Place a focus slot after waking",
  wind_down: "End a wind-down slot before sleep",
  hrv_caution: "Shorten slots after a lower personal HRV trend",
  rhr_caution: "Shorten slots after a higher personal resting-heart-rate trend",
  activity_caution: "Shorten slots after a high step-count day",
};

function defaultPreferences(): AudioSchedulePreferences {
  let timeZone = "UTC";
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    // UTC remains a valid named IANA zone if the browser cannot resolve one.
  }
  return {
    time_zone: timeZone,
    wake_time: "07:00",
    sleep_time: "23:00",
    quiet_start: "23:00",
    quiet_end: "07:00",
    goals: ["focus", "wind_down"],
    meq_score: null,
    reminder_minutes: 10,
    rules: {
      quiet_hours: true,
      focus: true,
      wind_down: true,
      hrv_caution: false,
      rhr_caution: false,
      activity_caution: false,
    },
  };
}

function adjacentMonday(monday: string, weeks: number): string {
  const day = new Date(`${monday}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + weeks * 7);
  return day.toISOString().slice(0, 10);
}

/** Account-owned schedule editor and weekly calendar reminder export. */
export default function SchedulePage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) return <div className="flex-1 p-8 text-muted">Loading…</div>;

  return <ScheduleEditor key={user.id} />;
}

/** Keep preferences and derived calendar data within a single account. */
function ScheduleEditor() {
  const [preferences, setPreferences] = useState<AudioSchedulePreferences>(defaultPreferences);
  const [saved, setSaved] = useState(false);
  const [week, setWeek] = useState<AudioScheduleWeek | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [includeBrac, setIncludeBrac] = useState(true);
  const includeBracRef = useRef(true);
  const requestedWeekStartRef = useRef<string | null>(null);
  const weekEpochRef = useRef(0);

  const planRequestedRef = useRef<{ monday?: string } | null>(null);

  /** Only the latest build may enable an export, even across a withdrawal in another tab. */
  const build = useCallback(async (epoch: number, ...args: Parameters<typeof api.scheduleWeek>) => {
    planRequestedRef.current = { monday: args[0] };
    const loaded = await api.scheduleWeek(...args);
    if (weekEpochRef.current !== epoch) return;
    planRequestedRef.current = { monday: loaded.week_start };
    requestedWeekStartRef.current = null;
    setWeek(loaded);
  }, []);

  useEffect(() => onWithdrawal("PUR-BIOMETRIC", () => {
    if (!planRequestedRef.current) return;
    const epoch = ++weekEpochRef.current;
    setWeek(null);
    setError(null);
    const { monday } = planRequestedRef.current;
    void build(epoch, monday, { includeBrac: includeBracRef.current }).catch(() => {
      if (weekEpochRef.current === epoch) setError("Could not rebuild your week after withdrawal.");
    });
  }), [build]);

  useEffect(() => {
    const epoch = ++weekEpochRef.current;
    api.schedulePreferences()
      .then(async ({ preferences: existing }) => {
        if (weekEpochRef.current !== epoch) return;
        if (existing) {
          setPreferences(existing);
          setSaved(true);
          await build(epoch);
        }
      })
      .catch((cause: unknown) => {
        if (weekEpochRef.current === epoch) {
          setError(cause instanceof Error ? cause.message : "Could not load schedule");
        }
      });
    return () => {
      weekEpochRef.current += 1;
    };
  }, [build]);

  /** Persist the new preferences before requesting a fresh plan. */
  async function save() {
    const hasLat = typeof preferences.latitude === "number" && Number.isFinite(preferences.latitude);
    const hasLon = typeof preferences.longitude === "number" && Number.isFinite(preferences.longitude);
    if (hasLat !== hasLon) {
      setError("Enter both latitude and longitude together, or leave both blank.");
      return;
    }
    const epoch = ++weekEpochRef.current;
    requestedWeekStartRef.current = null;
    planRequestedRef.current = null;
    setWeek(null);
    setBusy(true);
    setError(null);
    try {
      const updated = await api.saveSchedulePreferences(preferences);
      if (weekEpochRef.current !== epoch) return;
      setPreferences(updated);
      setSaved(true);
      await (includeBracRef.current ? build(epoch) : build(epoch, undefined, { includeBrac: false }));
    } catch (cause) {
      if (weekEpochRef.current === epoch) {
        setError(cause instanceof Error ? cause.message : "Could not save schedule");
      }
    } finally {
      setBusy(false);
    }
  }

  /** Retire the displayed plan when removing schedule preferences. */
  async function erase() {
    const epoch = ++weekEpochRef.current;
    requestedWeekStartRef.current = null;
    planRequestedRef.current = null;
    setWeek(null);
    setBusy(true);
    setError(null);
    try {
      await api.deleteSchedulePreferences();
      if (weekEpochRef.current !== epoch) return;
      setSaved(false);
      setWeek(null);
      setPreferences(defaultPreferences());
    } catch (cause) {
      if (weekEpochRef.current === epoch) {
        setError(cause instanceof Error ? cause.message : "Could not delete schedule");
      }
    } finally {
      setBusy(false);
    }
  }

  /** Navigate relative to the latest request while another week may still be loading. */
  async function changeWeek(displayed: string, offset: number) {
    const baseWeekStart = requestedWeekStartRef.current ?? displayed;
    const epoch = ++weekEpochRef.current;
    const monday = adjacentMonday(baseWeekStart, offset);
    requestedWeekStartRef.current = monday;
    setError(null);
    try {
      await (includeBracRef.current ? build(epoch, monday) : build(epoch, monday, { includeBrac: false }));
    } catch (cause) {
      if (weekEpochRef.current === epoch) {
        requestedWeekStartRef.current = null;
        planRequestedRef.current = { monday: displayed };
        setError(cause instanceof Error ? cause.message : "Could not load week");
      }
    }
  }

  /** Rebuild the requested week with the chosen timing overlay. */
  async function toggleBrac(displayed: string, nextEnabled: boolean) {
    includeBracRef.current = nextEnabled;
    setIncludeBrac(nextEnabled);
    const targetWeekStart = requestedWeekStartRef.current ?? displayed;
    const epoch = ++weekEpochRef.current;
    setError(null);
    try {
      await build(epoch, targetWeekStart, { includeBrac: nextEnabled });
    } catch (cause) {
      if (weekEpochRef.current === epoch) {
        requestedWeekStartRef.current = null;
        planRequestedRef.current = { monday: displayed };
        setError(cause instanceof Error ? cause.message : "Could not update BRAC rhythm");
      }
    }
  }

  /** Export only the currently rendered plan. */
  function exportCalendar(plan: AudioScheduleWeek) {
    try {
      const blob = new Blob([weeklyCalendar(plan)], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `fluctara-schedule-${plan.week_start}.ics`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not export calendar");
    }
  }

  const editPreferences = (update: (current: AudioSchedulePreferences) => AudioSchedulePreferences) => {
    weekEpochRef.current += 1;
    requestedWeekStartRef.current = null;
    planRequestedRef.current = null;
    setPreferences(update);
    setWeek(null);
  };
  const setTime = (key: "wake_time" | "sleep_time" | "quiet_start" | "quiet_end", value: string) =>
    editPreferences((current) => ({ ...current, [key]: value }));

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-xl font-semibold">Personal audio schedule</h1>
        <p className="mt-2 text-sm text-muted">
          An optional listening plan based on times you choose. Nothing plays automatically.
          No clinical benefit is implied.
        </p>
        {error && <p role="alert" className="mt-4 rounded-lg border border-red-500 p-3 text-red-400">{error}</p>}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5" aria-label="Schedule preferences">
          <h2 className="font-semibold">Your timing preferences</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {([
              ["wake_time", "Usual wake time"], ["sleep_time", "Usual sleep time"],
              ["quiet_start", "Quiet hours start"], ["quiet_end", "Quiet hours end"],
            ] as const).map(([key, label]) => (
              <label key={key} className="block text-sm">
                <span className="text-muted">{label}</span>
                <input aria-label={label} type="time" value={preferences[key].slice(0, 5)}
                  onChange={(event) => setTime(key, event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
              </label>
            ))}
            <label className="block text-sm">
              <span className="text-muted">IANA time zone</span>
              <input aria-label="IANA time zone" value={preferences.time_zone}
                onChange={(event) => editPreferences((current) => ({ ...current, time_zone: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
            </label>
            <label className="block text-sm">
              <span className="text-muted">MEQ score (optional, 16–86)</span>
              <input aria-label="MEQ score" type="number" min={16} max={86}
                value={preferences.meq_score ?? ""}
                onChange={(event) => editPreferences((current) => ({
                  ...current, meq_score: event.target.value ? Number(event.target.value) : null,
                }))}
                className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Calendar reminder (minutes before)</span>
              <input aria-label="Reminder minutes" type="number" min={0} max={60}
                value={preferences.reminder_minutes}
                onChange={(event) => editPreferences((current) => ({
                  ...current, reminder_minutes: Number(event.target.value),
                }))}
                className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Latitude (optional, -90 to 90 for solar timing)</span>
              <input aria-label="Latitude" type="number" step="0.0001" min={-90} max={90}
                value={preferences.latitude ?? ""}
                onChange={(event) => editPreferences((current) => ({
                  ...current, latitude: event.target.value ? Number(event.target.value) : null,
                }))}
                className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
            </label>
            <label className="block text-sm">
              <span className="text-muted">Longitude (optional, -180 to 180 for solar timing)</span>
              <input aria-label="Longitude" type="number" step="0.0001" min={-180} max={180}
                value={preferences.longitude ?? ""}
                onChange={(event) => editPreferences((current) => ({
                  ...current, longitude: event.target.value ? Number(event.target.value) : null,
                }))}
                className="mt-1 block w-full rounded-lg border border-border bg-surface-2 p-2" />
            </label>
          </div>
          <fieldset className="mt-5">
            <legend className="font-medium">Goals</legend>
            {(["focus", "wind_down"] as const).map((goal) => (
              <label key={goal} className="mt-2 mr-5 inline-flex items-center gap-2 text-sm">
                <input type="checkbox" checked={preferences.goals.includes(goal)}
                  onChange={(event) => editPreferences((current) => ({
                    ...current,
                    goals: event.target.checked
                      ? [...current.goals, goal]
                      : current.goals.filter((item) => item !== goal),
                  }))} />
                {goal === "focus" ? "Focus" : "Wind-down"}
              </label>
            ))}
          </fieldset>
          <fieldset className="mt-5">
            <legend className="font-medium">Switchable planning rules</legend>
            {(Object.keys(RULE_NAMES) as (keyof AudioSchedulePreferences["rules"])[]).map((key) => (
              <label key={key} className="mt-2 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={preferences.rules[key]}
                  onChange={(event) => editPreferences((current) => ({
                    ...current, rules: { ...current.rules, [key]: event.target.checked },
                  }))} />
                {RULE_NAMES[key]}
              </label>
            ))}
          </fieldset>
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" disabled={busy || preferences.goals.length === 0} onClick={() => void save()}
              className="rounded-lg bg-accent px-4 py-2 text-background disabled:opacity-50">Save and build week</button>
            {saved && <button type="button" disabled={busy} onClick={() => void erase()}
              className="rounded-lg border border-border px-4 py-2 disabled:opacity-50">Delete my schedule</button>}
          </div>
          {saved && !week && <p className="mt-3 text-sm text-muted">Save your changes to rebuild the plan before exporting reminders.</p>}
        </section>

        {week && <section className="mt-6 rounded-xl border border-border bg-surface p-5" aria-label="Weekly plan">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-semibold">Week of {week.week_start}</h2>
            <div className="flex gap-2">
              <button type="button" onClick={() => void changeWeek(week.week_start, -1)} className="rounded border border-border px-3 py-1">Previous</button>
              <button type="button" onClick={() => void changeWeek(week.week_start, 1)} className="rounded border border-border px-3 py-1">Next</button>
            </div>
          </div>
          <p className="mt-2 text-sm text-muted">{week.disclaimer}</p>
          <ul className="mt-4 space-y-3">
            {week.slots.map((slot) => (
              <li key={slot.id} className="rounded-lg border border-border bg-surface-2 p-3 text-sm">
                <strong>{slot.goal === "focus" ? "Focus" : "Wind-down"}</strong>
                <span className="ml-2">{new Intl.DateTimeFormat(undefined, {
                  timeZone: week.time_zone, weekday: "short", month: "short", day: "numeric",
                  hour: "2-digit", minute: "2-digit",
                }).format(new Date(slot.start))}</span>
                <p className="mt-1 text-muted">Basis: {slot.basis}{slot.shortened ? "; shortened by your enabled caution rule" : ""}</p>
              </li>
            ))}
          </ul>
          {week.slots.length === 0 && <p className="mt-4 text-sm text-muted">No slots fit your goals and quiet hours this week.</p>}
          <div className="mt-5 flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background/40 px-4 py-2.5 text-sm">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                aria-label="Show 90-minute BRAC rhythm"
                checked={includeBrac}
                onChange={(event) => void toggleBrac(week.week_start, event.target.checked)}
              />
              <span>Show 90-minute BRAC rhythm &amp; solar daylight timetable</span>
            </label>
          </div>
          {includeBrac && week.ultradian_days && week.ultradian_days.length > 0 && (
            <UltradianTimetable
              mode="week"
              timeZone={week.time_zone}
              ultradianDays={week.ultradian_days}
            />
          )}
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer">Why these slots?</summary>
            <ul className="mt-2 space-y-1 text-muted">
              {week.rules.map((rule) => <li key={rule.id}>
                {RULE_NAMES[rule.id as keyof typeof RULE_NAMES] ?? rule.id}: {rule.enabled ? (rule.applied ? "on" : "no recent data") : "off"}. {rule.basis}
              </li>)}
            </ul>
          </details>
          <div className="mt-5 flex flex-wrap items-center gap-4 text-sm">
            <button type="button" onClick={() => exportCalendar(week)} disabled={week.slots.length === 0}
              className="rounded-lg border border-border px-4 py-2 disabled:opacity-50">Export calendar reminders (.ics)</button>
            <Link href="/experiments" className="underline">Evaluate with a personal study</Link>
          </div>
          <p className="mt-2 text-xs text-muted">{week.reminder_delivery} Re-export after changing this plan. Studies require their own safety checks and do not start automatically.</p>
        </section>}
      </main>
    </div>
  );
}
