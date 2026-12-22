// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Rewards: the player's level, XP progress to the next level, coins,
// local-timezone practice streak with non-punitive rest days, and the opt-in leaderboard.
"use client";

import { type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type GamificationProgress,
  type LeaderboardPage,
  type LeaderboardParticipation,
  type LevelThreshold,
  type StreakPreferences,
} from "@/lib/api";

const DISPLAY_NAME_MAX = 32;

const COMMON_TIME_ZONES: readonly string[] = [
  "UTC",
  "America/Los_Angeles",
  "America/New_York",
  "Europe/London",
  "Europe/Bratislava",
  "Asia/Tokyo",
  "Pacific/Auckland",
];

type RestDayOffset = -1 | 0 | 1;

function parseIsoUtcDate(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1));
}

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const dt = parseIsoUtcDate(isoDate);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  const y = String(dt.getUTCFullYear()).padStart(4, "0");
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function isoWeekKey(isoDate: string): string {
  const dt = parseIsoUtcDate(isoDate);
  const dayNum = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((dt.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function describeTimeZoneSource(prefs: StreakPreferences): string {
  if (prefs.time_zone_source === "account") return "Following account time zone";
  if (prefs.time_zone_source === "rewards") {
    return prefs.account_time_zone
      ? `Rewards override (account: ${prefs.account_time_zone})`
      : "Rewards override";
  }
  if (prefs.time_zone_source === "schedule") return "Following schedule time zone";
  return "Default (UTC)";
}

interface LevelView {
  pct: number;
  intoLevel: number;
  span: number;
}

function levelProgress(
  progress: GamificationProgress,
  levels: LevelThreshold[],
): LevelView {
  const current = levels.find((l) => l.level === progress.level);
  if (!current || current.xp_to_next <= 0) {
    return { pct: 100, intoLevel: 0, span: 0 };
  }
  const intoLevel = progress.xp - current.xp_required;
  const pct = Math.min(100, Math.round((intoLevel / current.xp_to_next) * 100));
  return { pct, intoLevel, span: current.xp_to_next };
}

/**
 * Render the authenticated rewards screen with server-recorded level progress,
 * local-timezone streak boundaries, non-punitive rest-day controls, and opt-in leaderboard.
 */
export default function RewardsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return <AccountRewards key={user.id} />;
}

/** Keep balances, streak controls and unpublished leaderboard drafts with their owner. */
function AccountRewards() {
  const [progress, setProgress] = useState<GamificationProgress | null>(null);
  const [levels, setLevels] = useState<LevelThreshold[]>([]);
  const [board, setBoard] = useState<LeaderboardPage | null>(null);
  const [participation, setParticipation] = useState<LeaderboardParticipation | null>(null);
  const [streakPrefs, setStreakPrefs] = useState<StreakPreferences | null>(null);
  const [restDayOffset, setRestDayOffset] = useState<RestDayOffset>(0);
  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [streakBusy, setStreakBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [participationError, setParticipationError] = useState<string | null>(null);
  const [streakError, setStreakError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const participationEpochRef = useRef(0);
  const streakEpochRef = useRef(0);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    participationEpochRef.current += 1;
    streakEpochRef.current += 1;
    Promise.all([
      api.gamificationProgress(),
      api.gamificationLevels(),
      api.gamificationLeaderboard(10),
      api.leaderboardParticipation(),
      api.streakSettings(),
    ])
      .then(([p, l, lb, part, streak]) => {
        if (loadEpochRef.current !== epoch) return;
        setError(null);
        setParticipationError(null);
        setStreakError(null);
        setSaving(false);
        setStreakBusy(false);
        setProgress(p);
        setLevels(l.levels);
        setBoard(lb);
        setParticipation(part);
        setStreakPrefs(streak);
        setRestDayOffset(0);
      })
      .catch((e) => {
        if (loadEpochRef.current !== epoch) return;
        setError(e instanceof Error ? e.message : "Could not load rewards");
      });
  }, []);

  const changeParticipation = (action: () => Promise<LeaderboardParticipation>) => {
    const epoch = ++participationEpochRef.current;
    loadEpochRef.current += 1;
    setSaving(true);
    setParticipationError(null);
    action()
      .then((part) => {
        if (participationEpochRef.current !== epoch) return;
        setParticipation(part);
        setDisplayName("");
        return api.gamificationLeaderboard(10).then((lb) => {
          if (participationEpochRef.current !== epoch) return;
          setBoard(lb);
        });
      })
      .catch((e) => {
        if (participationEpochRef.current !== epoch) return;
        setParticipationError(e instanceof Error ? e.message : "Could not update the leaderboard");
      })
      .finally(() => {
        if (participationEpochRef.current === epoch) {
          setSaving(false);
        }
      });
  };

  const updateTimeZone = (timeZone: string | null) => {
    const epoch = ++streakEpochRef.current;
    setStreakBusy(true);
    setStreakError(null);
    api
      .setStreakTimeZone(timeZone)
      .then((updated) => {
        if (streakEpochRef.current !== epoch) return;
        setStreakPrefs(updated);
        setProgress((prev) =>
          prev
            ? { ...prev, streak_days: updated.streak_days, streak_best: updated.streak_best }
            : prev,
        );
      })
      .catch((e) => {
        if (streakEpochRef.current !== epoch) return;
        setStreakError(e instanceof Error ? e.message : "Could not update streak settings");
      })
      .finally(() => {
        if (streakEpochRef.current === epoch) setStreakBusy(false);
      });
  };

  const takeRestDay = (day: string) => {
    const epoch = ++streakEpochRef.current;
    setStreakBusy(true);
    setStreakError(null);
    api
      .recordStreakRestDay(day)
      .then((outcome) => {
        if (streakEpochRef.current !== epoch) return;
        setStreakPrefs(outcome.streak);
        setProgress(outcome.progress);
      })
      .catch((e) => {
        if (streakEpochRef.current !== epoch) return;
        setStreakError(e instanceof Error ? e.message : "Could not record rest day");
      })
      .finally(() => {
        if (streakEpochRef.current === epoch) setStreakBusy(false);
      });
  };

  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    changeParticipation(() => api.joinLeaderboard(displayName));
  };

  useEffect(() => {
    load();
    return () => {
      loadEpochRef.current += 1;
      participationEpochRef.current += 1;
      streakEpochRef.current += 1;
    };
  }, [load]);

  const view = progress ? levelProgress(progress, levels) : null;
  const timeZoneOptions = (() => {
    const zones = new Set<string>(COMMON_TIME_ZONES);
    if (streakPrefs?.account_time_zone) zones.add(streakPrefs.account_time_zone);
    if (streakPrefs?.time_zone) zones.add(streakPrefs.time_zone);
    return Array.from(zones);
  })();
  const yesterdayIso = streakPrefs ? shiftIsoDate(streakPrefs.current_local_day, -1) : "";
  const todayIso = streakPrefs?.current_local_day ?? "";
  const tomorrowIso = streakPrefs ? shiftIsoDate(streakPrefs.current_local_day, 1) : "";
  const selectedRestDay = streakPrefs
    ? shiftIsoDate(streakPrefs.current_local_day, restDayOffset)
    : "";
  const selectedRestDayRecorded = Boolean(
    streakPrefs && streakPrefs.rest_days.includes(selectedRestDay),
  );
  const selectedWeekRestCount = (() => {
    if (!streakPrefs || !selectedRestDay) return 0;
    const selectedWeek = isoWeekKey(selectedRestDay);
    if (selectedWeek === isoWeekKey(streakPrefs.current_local_day)) {
      return streakPrefs.rest_days_used_this_week;
    }
    return streakPrefs.rest_days.filter((day) => isoWeekKey(day) === selectedWeek).length;
  })();
  const restDayLimitReached = Boolean(
    streakPrefs && selectedWeekRestCount >= streakPrefs.rest_days_per_week_limit,
  );
  const restDayButtonLabel = selectedRestDayRecorded
    ? "Rest day recorded"
    : restDayOffset === -1
      ? "Apply grace rest day"
      : restDayOffset === 1
        ? "Plan rest day"
        : "Take rest day";

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Rewards</h2>
        <p className="mt-1 text-sm text-muted">
          Your level, XP, coins and streak as the server records them. Sessions earn 10 XP per
          minute and a coin per 5 minutes, up to 4 hours a day, timed by when the server received
          their start and stop.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {progress && view && (
          <>
            <section className="mt-6 rounded-xl border border-border bg-surface p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted">Level</p>
                  <p className="font-mono text-3xl">{progress.level}</p>
                </div>
                <div className="text-end text-sm text-muted">
                  <p>
                    <span className="font-mono text-foreground">{progress.coins}</span> coins
                  </p>
                  <p>
                    🔥 <span className="font-mono text-foreground">{progress.streak_days}</span> day
                    streak{" "}
                    <span className="text-xs">(best {progress.streak_best})</span>
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <div className="flex justify-between text-xs text-muted">
                  <span>{progress.xp} XP</span>
                  <span>
                    {view.span > 0
                      ? `${view.intoLevel} / ${view.span} to level ${progress.level + 1}`
                      : "Max level"}
                  </span>
                </div>
                <div
                  className="mt-1 h-2 overflow-hidden rounded-full bg-surface-2"
                  role="progressbar"
                  aria-valuenow={view.pct}
                  aria-label="Level progress"
                >
                  <div
                    className="h-full bg-gradient-to-r from-accent to-accent-2"
                    style={{ width: `${view.pct}%` }}
                  />
                </div>
              </div>

              <p className="mt-4 text-sm text-muted">
                {progress.sessions_completed} session
                {progress.sessions_completed === 1 ? "" : "s"} completed ·{" "}
                {progress.listening_minutes} min ·{" "}
                {progress.achievements.length} achievement
                {progress.achievements.length === 1 ? "" : "s"} earned
              </p>

              {streakPrefs && (
                <div className="mt-5 border-t border-border pt-4 text-sm">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <label className="min-w-0 flex-1 text-xs text-muted">
                      Streak time zone ({streakPrefs.current_local_day} ·{" "}
                      {describeTimeZoneSource(streakPrefs)})
                      <select
                        aria-label="Streak time zone"
                        value={streakPrefs.time_zone}
                        disabled={streakBusy}
                        onChange={(e) => updateTimeZone(e.target.value)}
                        className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-foreground"
                      >
                        {timeZoneOptions.map((tz) => (
                          <option key={tz} value={tz}>
                            {tz}
                          </option>
                        ))}
                      </select>
                    </label>
                    {streakPrefs.time_zone_source === "rewards" && (
                      <button
                        type="button"
                        disabled={streakBusy}
                        onClick={() => updateTimeZone(null)}
                        className="min-h-11 rounded-lg border border-border px-3 py-2 text-xs font-medium disabled:opacity-50"
                      >
                        {streakPrefs.account_time_zone
                          ? "Use account time zone"
                          : "Use inherited time zone"}
                      </button>
                    )}
                  </div>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
                    <label className="min-w-0 flex-1 text-xs text-muted">
                      Rest or grace day
                      <select
                        aria-label="Rest day"
                        value={String(restDayOffset)}
                        disabled={streakBusy}
                        onChange={(e) =>
                          setRestDayOffset(Number(e.target.value) as RestDayOffset)
                        }
                        className="mt-1 block min-h-11 w-full rounded-lg border border-border bg-surface-2 px-3 py-2 text-sm text-foreground"
                      >
                        <option value="-1">Yesterday (grace — {yesterdayIso})</option>
                        <option value="0">Today ({todayIso})</option>
                        <option value="1">Tomorrow (planned — {tomorrowIso})</option>
                      </select>
                    </label>
                    <button
                      type="button"
                      disabled={streakBusy || selectedRestDayRecorded || restDayLimitReached}
                      onClick={() => takeRestDay(selectedRestDay)}
                      className="min-h-11 rounded-lg border border-border px-4 py-2 text-xs font-medium disabled:opacity-50"
                    >
                      {restDayButtonLabel}
                    </button>
                  </div>
                  <p className="mt-2 text-xs text-muted">
                    Rest days preserve streak continuity without adding XP or active days (
                    {streakPrefs.rest_days_used_this_week} / {streakPrefs.rest_days_per_week_limit}{" "}
                    used this week).
                    {streakPrefs.rest_days.length > 0 && (
                      <> Recorded: {streakPrefs.rest_days.slice(-5).join(", ")}.</>
                    )}
                  </p>
                  {streakError && (
                    <p role="alert" className="mt-2 text-xs text-red-400">
                      {streakError}
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="mt-8">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Leaderboard
              </h3>
              <p className="mt-1 text-sm text-muted">
                Only people who choose to take part appear, under the name they pick.
              </p>

              {participation?.participating ? (
                <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                  <span>
                    You appear as <span className="font-medium">{participation.display_name}</span>
                  </span>
                  <button
                    type="button"
                    className="rounded-lg border border-border px-3 py-1"
                    disabled={saving}
                    onClick={() => changeParticipation(api.leaveLeaderboard)}
                  >
                    Leave leaderboard
                  </button>
                </div>
              ) : (
                <form className="mt-3 flex gap-2 text-sm" onSubmit={join}>
                  <label className="sr-only" htmlFor="leaderboard-name">
                    Display name
                  </label>
                  <input
                    id="leaderboard-name"
                    className="flex-1 rounded-lg border border-border bg-surface px-3 py-1"
                    placeholder="Display name"
                    maxLength={DISPLAY_NAME_MAX}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                  />
                  <button
                    type="submit"
                    className="rounded-lg border border-accent px-3 py-1"
                    disabled={saving || displayName.trim().length < 2}
                  >
                    Join leaderboard
                  </button>
                </form>
              )}
              {participationError && (
                <p role="alert" className="mt-2 text-sm text-red-400">{participationError}</p>
              )}

              {!board || board.leaderboard.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No one has joined yet.</p>
              ) : (
                <ol className="mt-3 space-y-2">
                  {board.leaderboard.map((row, i) => (
                    <li
                      key={`${row.rank}-${i}`}
                      className={`flex items-center justify-between rounded-lg border px-4 py-2 text-sm ${
                        row.is_you ? "border-accent bg-surface-2" : "border-border bg-surface"
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <span className="font-mono text-muted">#{row.rank}</span>
                        <span>{row.is_you ? "You" : row.display_name}</span>
                      </span>
                      <span className="font-mono">{row.xp} XP</span>
                    </li>
                  ))}
                </ol>
              )}
              {board?.you && !board.leaderboard.some((row) => row.is_you) && (
                <p className="mt-2 text-sm text-muted">
                  Your rank: <span className="font-mono">#{board.you.rank}</span> of {board.total}
                </p>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
