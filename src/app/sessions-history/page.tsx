// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session history: the caller's own past entrainment sessions and,
// for any with captured telemetry, a replay of the recorded Entrainment
// Verification Score over time. Owner-scoped server-side; no fabricated data —
// a session with no recording says so rather than drawing an empty graph.
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { onWithdrawal } from "@/lib/privacy-choice";
import { useAuth } from "@/lib/auth";
import {
  api,
  type RecordingSample,
  type SessionRecording,
  type SessionSummary,
} from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";

function formatWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return m > 0 ? `${m}m ${rem}s` : `${rem}s`;
}

const GRADE_TONE: Record<string, string> = {
  A: "text-emerald-400",
  B: "text-emerald-400",
  C: "text-amber-400",
  D: "text-amber-400",
  F: "text-red-400",
};

function mean(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Per-recording aggregates derived once from the captured samples. */
function summarise(rec: SessionRecording) {
  const scores = rec.samples
    .map((s) => s.evs_score)
    .filter((v): v is number => v !== null);
  const hrs = rec.samples
    .map((s) => s.heart_rate)
    .filter((v): v is number => v !== null);
  const verified = rec.samples.filter((s) => s.evs_verified).length;
  return {
    peak: scores.length ? Math.max(...scores) : null,
    avg: mean(scores),
    meanHr: mean(hrs),
    verifiedPct: rec.sample_count > 0 ? (verified / rec.sample_count) * 100 : 0,
  };
}

/** A dependency-free SVG trace of the EVS score across the session. */
function EvsTrace({ samples, duration }: { samples: RecordingSample[]; duration: number }) {
  const points = samples.filter((s) => s.evs_score !== null);
  if (points.length < 2 || duration <= 0) {
    return (
      <p className="text-sm text-muted">Not enough score samples to draw a trace.</p>
    );
  }
  const path = points
    .map((s) => {
      const x = (s.t_s / duration) * 100;
      const y = 40 - ((s.evs_score as number) / 100) * 40;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      className="h-32 w-full"
      role="img"
      aria-label="EVS score over the session"
    >
      <polyline
        points={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.8}
        className="text-accent"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function stat(value: string, label: string) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <p className="font-mono text-sm">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

/** Render the signed-in user's completed sessions and on-demand EVS telemetry replay. */
export default function SessionsHistoryPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  // A successful withdrawal removes recordings and scores but preserves session rows.
  // Discard the entire replay before reading the retained history again.
  useEffect(() => onWithdrawal("PUR-BIOMETRIC", () => setRevision((n) => n + 1)), []);

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return <AccountHistory key={`${user.id}:${revision}`} />;
}

/** Keep selections, telemetry and pending operations within one verified account. */
function AccountHistory() {
  const [sessions, setSessions] = useState<SessionSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [recording, setRecording] = useState<SessionRecording | null>(null);
  const [loadingRec, setLoadingRec] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const loadEpochRef = useRef(0);
  const replayEpochRef = useRef(0);
  const selectedRef = useRef<string | null>(null);

  const load = useCallback(() => {
    const epoch = ++loadEpochRef.current;
    return api
      .listSessions(50)
      .then((rows) => {
        if (loadEpochRef.current !== epoch) return;
        setSessions(rows);
        setError(null);
      })
      .catch((e) => {
        if (loadEpochRef.current !== epoch) return;
        setError(failureText(e, "Could not load sessions"));
      });
  }, []);

  useEffect(() => {
    void load();
    return () => {
      loadEpochRef.current += 1;
      replayEpochRef.current += 1;
    };
  }, [load]);

  const openReplay = async (id: string) => {
    const epoch = ++replayEpochRef.current;
    selectedRef.current = id;
    setSelected(id);
    setRecording(null);
    setError(null);
    setLoadingRec(true);
    try {
      const rec = await api.sessionRecording(id);
      if (replayEpochRef.current !== epoch) return;
      setRecording(rec);
    } catch (e) {
      if (replayEpochRef.current !== epoch) return;
      setError(failureText(e, "Could not load the recording"));
    } finally {
      if (replayEpochRef.current === epoch) {
        setLoadingRec(false);
      }
    }
  };

  const remove = async (id: string) => {
    try {
      await api.deleteSession(id);
      setSessions((prev) => (prev ? prev.filter((s) => s.id !== id) : prev));
      if (selectedRef.current === id) {
        replayEpochRef.current += 1;
        selectedRef.current = null;
        setSelected(null);
        setRecording(null);
        setLoadingRec(false);
      }
    } catch (e) {
      setError(failureText(e, "Could not delete the session"));
    }
  };

  const agg = recording ? summarise(recording) : null;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Session history</h2>
        <p className="mt-1 text-sm text-muted">
          Your own completed sessions, newest first. Open one with captured telemetry
          to replay how your Entrainment Verification Score moved through it. The list goes
          back as far as your plan shows; older sessions stay stored and are in your data export.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {sessions === null ? (
          !error && <p className="mt-6 text-sm text-muted">Loading…</p>
        ) : sessions.length === 0 ? (
          <p className="mt-6 text-sm text-muted">
            No sessions yet — your completed sessions will appear here.
          </p>
        ) : (
          <ul className="mt-6 space-y-3">
            {sessions.map((s) => (
              <li
                key={s.id}
                className={`rounded-xl border bg-surface p-4 ${
                  selected === s.id ? "border-accent" : "border-border"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium">
                      {s.protocol_id ?? "Session"}
                    </p>
                    <p className="mt-0.5 font-mono text-xs text-muted">
                      {formatWhen(s.created_at)} · {formatDuration(s.duration_s)}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {s.evs_grade && (
                      <span
                        className={`font-mono text-lg ${
                          GRADE_TONE[s.evs_grade] ?? "text-muted"
                        }`}
                      >
                        {s.evs_grade}
                      </span>
                    )}
                    {s.evs_avg !== null && (
                      <span className="font-mono text-xs text-muted">
                        avg {s.evs_avg.toFixed(0)}
                      </span>
                    )}
                    <button
                      onClick={() => void openReplay(s.id)}
                      className="rounded-full border border-border px-3 py-1 text-xs hover:border-accent"
                    >
                      Replay
                    </button>
                    <button
                      onClick={() => void remove(s.id)}
                      aria-label={`Delete session ${s.protocol_id ?? s.id}`}
                      className="rounded-full border border-border px-3 py-1 text-xs text-muted hover:text-red-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {selected === s.id && (
                  <div className="mt-4 border-t border-border pt-4">
                    {loadingRec ? (
                      <p className="text-sm text-muted">Loading recording…</p>
                    ) : !recording || recording.sample_count === 0 ? (
                      <p className="text-sm text-muted">
                        No telemetry was recorded for this session.
                      </p>
                    ) : (
                      <>
                        <EvsTrace
                          samples={recording.samples}
                          duration={recording.duration_s}
                        />
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                          {stat(String(recording.sample_count), "Samples")}
                          {stat(
                            agg?.peak !== null && agg?.peak !== undefined
                              ? agg.peak.toFixed(0)
                              : "—",
                            "Peak EVS",
                          )}
                          {stat(
                            agg?.avg !== null && agg?.avg !== undefined
                              ? agg.avg.toFixed(0)
                              : "—",
                            "Avg EVS",
                          )}
                          {stat(`${(agg?.verifiedPct ?? 0).toFixed(0)}%`, "Verified")}
                        </div>
                        {agg?.meanHr !== null && agg?.meanHr !== undefined && (
                          <p className="mt-2 font-mono text-xs text-muted">
                            Mean heart rate {agg.meanHr.toFixed(0)} bpm
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
