// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Rewards: the player's level, XP progress to the next level, coins,
// practice streak and standing on the global leaderboard. XP and coins are
// awarded server-side as sessions complete; this screen reads that state.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { AppHeader } from "@/components/AppHeader";
import {
  api,
  type GamificationProgress,
  type LeaderboardEntry,
  type LevelThreshold,
} from "@/lib/api";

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

export default function RewardsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  const [progress, setProgress] = useState<GamificationProgress | null>(null);
  const [levels, setLevels] = useState<LevelThreshold[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const load = useCallback(() => {
    Promise.all([
      api.gamificationProgress(),
      api.gamificationLevels(),
      api.gamificationLeaderboard(10),
    ])
      .then(([p, l, lb]) => {
        setProgress(p);
        setLevels(l.levels);
        setLeaderboard(lb.leaderboard);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load rewards"));
  }, []);

  useEffect(() => {
    if (user) load();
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
          XP and coins are earned as you complete sessions and keep a daily streak.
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
                {progress.achievements.length} achievement
                {progress.achievements.length === 1 ? "" : "s"} earned
              </p>
            </section>

            <section className="mt-8">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Leaderboard
              </h3>
              {leaderboard.length === 0 ? (
                <p className="mt-3 text-sm text-muted">No scores yet.</p>
              ) : (
                <ol className="mt-3 space-y-2">
                  {leaderboard.map((row, i) => {
                    const isMe = row.user_id === progress.user_id;
                    return (
                      <li
                        key={`${row.user_id}-${row.score_type}`}
                        className={`flex items-center justify-between rounded-lg border px-4 py-2 text-sm ${
                          isMe ? "border-accent bg-surface-2" : "border-border bg-surface"
                        }`}
                      >
                        <span className="flex items-center gap-3">
                          <span className="font-mono text-muted">#{i + 1}</span>
                          <span className="font-mono text-xs">
                            {isMe ? "You" : row.user_id.slice(0, 8)}
                          </span>
                        </span>
                        <span className="font-mono">{Math.round(row.value)}</span>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
