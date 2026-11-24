// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Rewards: the player's level, XP progress to the next level, coins,
// practice streak and the opt-in leaderboard. The server holds every counter and
// no request from this screen changes XP or coins; they are earned from the
// server-measured time of completed sessions, and the copy says how.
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
} from "@/lib/api";

const DISPLAY_NAME_MAX = 32;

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
 * coin and streak counters, and opt-in leaderboard participation controls.
 */
export default function RewardsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [progress, setProgress] = useState<GamificationProgress | null>(null);
  const [levels, setLevels] = useState<LevelThreshold[]>([]);
  const [board, setBoard] = useState<LeaderboardPage | null>(null);
  const [participation, setParticipation] = useState<LeaderboardParticipation | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [participationError, setParticipationError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const participationEpochRef = useRef(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    participationEpochRef.current += 1;
    Promise.all([
      api.gamificationProgress(),
      api.gamificationLevels(),
      api.gamificationLeaderboard(10),
      api.leaderboardParticipation(),
    ])
      .then(([p, l, lb, part]) => {
        if (loadEpochRef.current !== epoch) return;
        setError(null);
        setParticipationError(null);
        setSaving(false);
        setProgress(p);
        setLevels(l.levels);
        setBoard(lb);
        setParticipation(part);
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

  const join = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    changeParticipation(() => api.joinLeaderboard(displayName));
  };

  useEffect(() => {
    if (!user) return;
    load();
    return () => {
      loadEpochRef.current += 1;
      participationEpochRef.current += 1;
    };
  }, [user, load]);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const view = progress ? levelProgress(progress, levels) : null;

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
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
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
                <div className="text-right text-sm text-muted">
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
                <p className="mt-2 text-sm text-red-400">{participationError}</p>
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
