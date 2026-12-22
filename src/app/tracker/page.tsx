// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Personal tracker: record how you feel and what your body did,
// see today in your own time zone, and how one measure has moved over your own
// records. Every value shows where it came from.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { onWithdrawal, refusedForChoice } from "@/lib/privacy-choice";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import { UltradianTimetable } from "@/components/UltradianTimetable";
import {
  api,
  type Observation,
  type AudioScheduleWeek,
  type ObservationTrend,
  type ObservationType,
  type TrackerDay,
} from "@/lib/api";

/** How a value's origin is shown, so a typed number is never mistaken for a measured one. */
const PROVENANCE_LABEL: Record<Observation["provenance"], string> = {
  self_report: "you entered this",
  device: "from a device",
  connected_app: "from a connected app",
  session: "measured during a session",
};

/** Where an entry lives when the tracker only shows it. */
const OWNED_ELSEWHERE: Record<string, string> = {
  mood_journal: "from your mood journal",
};

/** Plain words for a trend, keeping the direction the API already applied. */
const TREND_LABEL: Record<string, string> = {
  improving: "improving",
  declining: "declining",
  rising: "rising",
  falling: "falling",
  stable: "steady",
  insufficient_data: "not enough entries yet",
};

/** Resolve the browser’s day boundary, including minimal Intl environments. */
function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Render the signed-in person's observations, local-day entries and trend. */
export default function TrackerPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }

  return <Tracker key={user.id} />;
}

/** Keep projections and the associated trend scoped to the active account. */
function Tracker() {
  const [types, setTypes] = useState<ObservationType[]>([]);
  const [selected, setSelected] = useState<string>("mood");
  const [value, setValue] = useState<number>(6);
  const [note, setNote] = useState<string>("");
  const [day, setDay] = useState<TrackerDay | null>(null);
  const [trend, setTrend] = useState<ObservationTrend | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [access, setAccess] = useState<"checking" | "allowed" | "denied" | "offline">("checking");
  const admissionRef = useRef(0);
  const [scheduleWeek, setScheduleWeek] = useState<Pick<AudioScheduleWeek, "time_zone" | "ultradian_days"> | null>(null);
  const scheduleEpochRef = useRef(0);
  const typesEpochRef = useRef(0);
  const refreshEpochRef = useRef(0);
  const selectedRef = useRef<string>("mood");

  const timeZone = useMemo(() => localTimeZone(), []);
  const measures = useMemo(() => types.filter((t) => t.kind === "measure"), [types]);
  const current = useMemo(
    () => measures.find((t) => t.type === selected) ?? null,
    [measures, selected],
  );

  const refresh = useCallback(
    (type: string) => {
      const epoch = ++refreshEpochRef.current;
      return Promise.all([api.trackerToday(timeZone), api.observationTrend(type).catch(() => null)])
        .then(([today, moved]) => {
          if (refreshEpochRef.current !== epoch) return;
          setDay(today);
          setTrend(moved);
        })
        .catch((err) => {
          if (refreshEpochRef.current !== epoch) return;
          setError(err instanceof Error ? err.message : "Could not load your tracker");
        });
    },
    [timeZone],
  );

  useEffect(() => {
    if (typeof api.scheduleWeek !== "function") return;
    const epoch = ++scheduleEpochRef.current;
    Promise.resolve(api.scheduleWeek(undefined, { includeBrac: true }))
      .then((loaded) => {
        if (scheduleEpochRef.current === epoch && loaded) {
          setScheduleWeek({ time_zone: loaded.time_zone, ultradian_days: loaded.ultradian_days });
        }
      })
      .catch(() => {
        if (scheduleEpochRef.current === epoch) setScheduleWeek(null);
      });
    return () => {
      scheduleEpochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    const epoch = ++typesEpochRef.current;
    api
      .observationTypes()
      .then((answer) => {
        if (typesEpochRef.current !== epoch) return;
        setTypes(answer.types);
      })
      .catch((err) => {
        if (typesEpochRef.current !== epoch) return;
        setError(err instanceof Error ? err.message : "Could not load what can be recorded");
      });
    return () => {
      typesEpochRef.current += 1;
    };
  }, []);

  useEffect(() => {
    selectedRef.current = selected;
    void refresh(selected);
    return () => {
      refreshEpochRef.current += 1;
    };
  }, [selected, refresh]);

  /** Discard the draft and old projections before asking for the remaining imports. */
  const clear = useCallback((reason: "offline" | "denied") => {
    admissionRef.current += 1;
    setAccess(reason);
    setValue(6);
    setNote("");
    setBusy(false);
    setError(null);
    setDay(null);
    setTrend(null);
    void refresh(selectedRef.current);
  }, [refresh]);

  /** A decision contains no tracker input. Only a current affirmative answer permits a write. */
  const permitted = useCallback(async (epoch: number) => {
    try {
      const result = await api.checkBiometricCollection();
      if (epoch !== admissionRef.current) return false;
      if (result.allowed === true) return true;
      clear("denied");
    } catch {
      if (epoch === admissionRef.current) clear("offline");
    }
    return false;
  }, [clear]);

  /** Check on entry and let a returning user retry without navigating away. */
  const checkAccess = useCallback(async (retry = false) => {
    const epoch = ++admissionRef.current;
    if (await permitted(epoch) && epoch === admissionRef.current) {
      setAccess("allowed");
      if (retry) void refresh(selectedRef.current);
    }
  }, [permitted, refresh]);

  useEffect(() => {
    const stop = onWithdrawal("PUR-BIOMETRIC", () => clear("denied"));
    void checkAccess();
    return () => {
      stop();
      admissionRef.current += 1;
    };
  }, [checkAccess, clear]);

  /** Check again before transmission and ignore a late save from an earlier decision. */
  const record = useCallback(async () => {
    const epoch = ++admissionRef.current;
    setError(null);
    setBusy(true);
    try {
      if (!(await permitted(epoch)) || admissionRef.current !== epoch) return;
      await api.recordObservation({
        type: selected,
        started_at: new Date().toISOString(),
        value,
        note: note.trim(),
      });
      if (admissionRef.current !== epoch) return;
      setNote("");
      await refresh(selectedRef.current);
    } catch (err) {
      if (admissionRef.current !== epoch) return;
      if (refusedForChoice(err, "PUR-BIOMETRIC")) return clear("denied");
      setError(err instanceof Error ? err.message : "Could not record that");
    } finally {
      if (admissionRef.current === epoch) setBusy(false);
    }
  }, [selected, value, note, refresh, clear, permitted]);

  const remove = useCallback(
    async (id: string) => {
      setError(null);
      try {
        await api.deleteObservation(id);
        await refresh(selectedRef.current);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not delete that entry");
      }
    },
    [refresh],
  );

  const todayEntries = day ? Object.values(day.by_type).flat() : [];

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-2xl px-6 py-8">
        <h2 className="text-xl font-semibold">Tracker</h2>
        <p className="mt-1 text-sm text-muted">
          What you record here is yours. Every entry keeps where it came from, and your day runs
          on your own clock ({timeZone}).
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="block text-sm">
            <span className="text-muted">What are you recording?</span>
            <select
              value={selected}
              onChange={(e) => {
                setError(null);
                selectedRef.current = e.target.value;
                setSelected(e.target.value);
              }}
              aria-label="Observation type"
              className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
            >
              {measures.map((type) => (
                <option key={type.type} value={type.type}>
                  {type.name} ({type.unit})
                </option>
              ))}
            </select>
          </label>

          {access !== "allowed" ? (
            <div className="mt-4 text-sm">
              <p role="status">
                {access === "checking" && "Checking your privacy choice…"}
                {access === "offline" && "Could not check your privacy choice. Recording is paused."}
                {access === "denied" && (
                  <>To record a value or note, allow biometric processing in{" "}
                    <Link className="underline" href="/privacy">Privacy</Link>.
                    Withdrawing permission deletes your manual entries. Imports have separate controls.</>
                )}
              </p>
              {access !== "checking" && (
                <button
                  className="mt-3 underline"
                  onClick={() => {
                    setAccess("checking");
                    void checkAccess(true);
                  }}
                >
                  Check again
                </button>
              )}
            </div>
          ) : (
            <>
              <label className="mt-4 block text-sm">
                <span className="flex justify-between text-muted">
                  <span>Value</span>
                  <span className="font-mono text-foreground">{value}</span>
                </span>
                <input
                  type="number"
                  value={value}
                  min={current?.minimum ?? undefined}
                  max={current?.maximum ?? undefined}
                  step="any"
                  onChange={(e) => setValue(Number(e.target.value))}
                  aria-label="Value"
                  className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 font-mono text-foreground"
                />
                {current && current.minimum !== null && current.maximum !== null && (
                  <span className="mt-1 block text-xs text-muted">
                    {current.minimum}–{current.maximum} {current.unit}
                  </span>
                )}
              </label>

              <label className="mt-4 block text-sm">
                <span className="text-muted">Note (optional)</span>
                <input
                  type="text"
                  value={note}
                  maxLength={500}
                  onChange={(e) => setNote(e.target.value)}
                  aria-label="Note"
                  className="mt-1 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-foreground"
                />
              </label>

              <button
                onClick={() => void record()}
                disabled={busy}
                className="mt-5 rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? "Saving…" : "Record"}
              </button>
            </>
          )}
        </section>

        {trend && (
          <section className="mt-6 rounded-xl border border-border bg-surface p-5">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              {current?.name ?? trend.type}
            </h3>
            <p className="mt-2 text-lg">
              {TREND_LABEL[trend.trend] ?? trend.trend}
              {trend.change_pct !== null && trend.sample_size >= 2 && (
                <span className="ml-2 font-mono text-sm text-muted">
                  {trend.change_pct > 0 ? "+" : ""}
                  {trend.change_pct}%
                </span>
              )}
            </p>
            <p className="mt-1 text-xs text-muted">
              {trend.sample_size} {trend.sample_size === 1 ? "entry" : "entries"}
              {trend.projected_entries ? `, ${trend.projected_entries} from your mood journal` : ""}
              {" · "}
              {trend.basis}
            </p>
          </section>
        )}

        <section className="mt-8">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Today{day ? ` · ${day.count}` : ""}
          </h3>
          {todayEntries.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing recorded yet today.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {todayEntries.map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-2 text-sm"
                >
                  <span className="font-mono text-xs text-muted">
                    {entry.started_at.slice(11, 16)}
                  </span>
                  <span className="flex-1 font-mono text-xs">
                    {entry.type}
                    {entry.value !== null ? ` ${entry.value} ${entry.unit}` : ""}
                  </span>
                  <span className="text-xs text-muted">
                    {entry.projected_from
                      ? (OWNED_ELSEWHERE[entry.projected_from.record] ?? "kept elsewhere")
                      : PROVENANCE_LABEL[entry.provenance]}
                  </span>
                  {entry.projected_from ? (
                    <span className="text-xs text-muted">edit it there</span>
                  ) : (
                    <button
                      onClick={() => void remove(entry.id)}
                      aria-label={`Delete ${entry.type} entry`}
                      className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:text-foreground"
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {scheduleWeek?.ultradian_days && scheduleWeek.ultradian_days.length > 0 && (
          <UltradianTimetable
            mode="today"
            timeZone={scheduleWeek.time_zone}
            ultradianDays={scheduleWeek.ultradian_days}
            title="Today's 90-minute BRAC & solar timing"
          />
        )}
      </main>
    </div>
  );
}
