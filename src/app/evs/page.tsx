// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — EVS dashboard: feed a (demo or device) EEG stream to the real
// Entrainment Verification Score engine and watch the live score, band-power
// rise over baseline, and the end-of-session A–F grade.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, type EVSSnapshot, type EVSSessionSummary } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";

const TICK_MS = 400;
const TRACE_LEN = 80;

const BANDS = [
  { label: "Delta", hz: 2 },
  { label: "Theta", hz: 6 },
  { label: "Alpha", hz: 10 },
  { label: "Beta", hz: 20 },
  { label: "Gamma", hz: 40 },
] as const;

function scoreColor(score: number): string {
  if (score >= 60) return "text-emerald-400";
  if (score >= 40) return "text-amber-400";
  return "text-red-400";
}

function gradeColor(grade: string): string {
  if (grade === "A" || grade === "B") return "text-emerald-400";
  if (grade === "C") return "text-amber-400";
  return "text-red-400";
}

/** Inline sparkline of the EVS score trace (0–100). */
function Trace({ data }: { data: number[] }) {
  if (data.length < 2) {
    return <p className="text-sm text-muted">Waiting for samples…</p>;
  }
  const w = 100;
  const h = 30;
  const pts = data
    .map((v, i) => {
      const x = (i / (data.length - 1)) * w;
      const y = h - (Math.max(0, Math.min(100, v)) / 100) * h;
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="none"
      className="h-20 w-full"
      role="img"
      aria-label="EVS score trace"
    >
      <polyline
        points={pts}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.2}
        className="text-accent"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

function EVSContent() {
  const [targetHz, setTargetHz] = useState(10);
  const [actualHz, setActualHz] = useState(10);
  const [running, setRunning] = useState(false);
  const [starting, setStarting] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [snapshot, setSnapshot] = useState<EVSSnapshot | null>(null);
  const [trace, setTrace] = useState<number[]>([]);
  const [summary, setSummary] = useState<EVSSessionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const stepRef = useRef(0);
  const actualRef = useRef(actualHz);
  const busyRef = useRef(false);
  const runEpochRef = useRef(0);

  useEffect(() => {
    actualRef.current = actualHz;
  }, [actualHz]);

  const teardown = useCallback(() => {
    runEpochRef.current += 1;
    busyRef.current = false;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  // One tick: the server makes and scores one second of demo EEG at the current "actual"
  // frequency; only the frequency and the step number are sent.
  const tick = useCallback(async () => {
    if (busyRef.current) return; // never overlap requests
    const epoch = runEpochRef.current;
    busyRef.current = true;
    try {
      stepRef.current += 1;
      const { snapshot: snap } = await api.evsDemoStep(actualRef.current, stepRef.current);
      if (epoch !== runEpochRef.current) return;
      setError(null);
      if (snap) {
        setSnapshot(snap);
        setTrace((t) => [...t, snap.evs_score].slice(-TRACE_LEN));
      }
    } catch (e) {
      if (epoch !== runEpochRef.current) return;
      setError(e instanceof Error ? e.message : "Sample failed");
    } finally {
      if (epoch === runEpochRef.current) {
        busyRef.current = false;
      }
    }
  }, []);

  const start = useCallback(async () => {
    teardown();
    const epoch = runEpochRef.current;
    setError(null);
    setSummary(null);
    setSnapshot(null);
    setTrace([]);
    setStarting(true);
    stepRef.current = 0;
    try {
      // The server resets the demonstration scorer and gives it a synthetic resting baseline
      // with a weak target rhythm, so the score measures a genuine rise once the session runs.
      await api.evsDemoStart(targetHz);
      if (epoch !== runEpochRef.current) return;
      setRunning(true);
      timerRef.current = setInterval(() => void tick(), TICK_MS);
    } catch (e) {
      if (epoch !== runEpochRef.current) return;
      setError(e instanceof Error ? e.message : "Could not start session");
    } finally {
      if (epoch === runEpochRef.current) {
        setStarting(false);
      }
    }
  }, [targetHz, teardown, tick]);

  const stop = useCallback(async () => {
    teardown();
    const stopEpoch = runEpochRef.current;
    setRunning(false);
    setStarting(false);
    setStopping(true);
    try {
      const { summary: s } = await api.evsDemoStop();
      if (stopEpoch !== runEpochRef.current) return;
      setSummary(s);
    } catch (e) {
      if (stopEpoch !== runEpochRef.current) return;
      setError(e instanceof Error ? e.message : "Could not stop session");
    } finally {
      if (stopEpoch === runEpochRef.current) {
        setStopping(false);
      }
    }
  }, [teardown]);

  const score = snapshot?.evs_score ?? 0;
  const bands = snapshot?.band_powers_relative;

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Entrainment Verification Score</h2>
        <p className="mt-1 text-sm text-muted">
          The EVS engine measures how strongly your brain tracks the target
          frequency — the rise in target-band power over your resting baseline. Below,
          the server generates a demo EEG signal and scores it; dial the “actual”
          frequency toward or away from the target and watch the real score respond.
          Nothing from your body is sent. Connect a device on the Devices screen to
          feed your own EEG.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {/* Live score */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className={`font-mono text-3xl ${scoreColor(score)}`}>
              {score.toFixed(1)}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              EVS score / 100
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-3xl">
              {snapshot?.is_verified ? "✓" : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {snapshot?.is_verified ? "Verified" : "Not verified"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-3xl">
              {snapshot ? `${(snapshot.peak_alignment * 100).toFixed(0)}%` : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Peak alignment
            </p>
          </div>
        </div>

        {/* Trace */}
        <div className="mt-4 rounded-xl border border-border bg-surface p-4">
          <p className="mb-1 text-[10px] uppercase tracking-wide text-muted">
            Live EVS trace
          </p>
          <Trace data={trace} />
        </div>

        {/* Secondary metrics */}
        {snapshot && (
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Confidence", value: `${(snapshot.confidence * 100).toFixed(0)}%` },
              { label: "Signal quality", value: `${(snapshot.signal_quality * 100).toFixed(0)}%` },
              { label: "Band rise", value: `${(1 + snapshot.relative_increase).toFixed(1)}×` },
              { label: "Spectral peak", value: `${snapshot.spectral_peak_hz.toFixed(1)} Hz` },
            ].map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-border bg-surface px-3 py-2"
              >
                <p className="font-mono text-sm">{m.value}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted">
                  {m.label}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Band powers */}
        {bands && (
          <div className="mt-4 rounded-xl border border-border bg-surface p-4">
            <p className="mb-3 text-[10px] uppercase tracking-wide text-muted">
              Relative band power
            </p>
            <div className="space-y-2">
              {(["delta", "theta", "alpha", "beta", "gamma"] as const).map((b) => (
                <div key={b} className="flex items-center gap-3">
                  <span className="w-14 text-xs capitalize text-muted">{b}</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-border">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
                      style={{ width: `${Math.min(100, bands[b] * 100)}%` }}
                    />
                  </div>
                  <span className="w-10 text-right font-mono text-xs">
                    {(bands[b] * 100).toFixed(0)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Controls */}
        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <p className="mb-2 text-[10px] uppercase tracking-wide text-muted">
            Target frequency — {bandForBeat(targetHz)}
          </p>
          <div className="flex flex-wrap gap-2">
            {BANDS.map((b) => (
              <button
                key={b.label}
                onClick={() => {
                  setTargetHz(b.hz);
                  setActualHz(b.hz);
                }}
                disabled={running || starting || stopping}
                className={`rounded-full px-3 py-1 text-xs ${
                  targetHz === b.hz
                    ? "bg-accent/20 text-accent"
                    : "border border-border text-muted"
                } disabled:opacity-50`}
              >
                {b.label} {b.hz}Hz
              </button>
            ))}
          </div>

          <label className="mt-5 flex items-center gap-3 text-sm text-muted">
            <span className="w-32 shrink-0">Actual brain Hz</span>
            <input
              type="range"
              min={2}
              max={45}
              step={0.5}
              value={actualHz}
              onChange={(e) => setActualHz(Number(e.target.value))}
              aria-label="Actual brain frequency"
              className="flex-1 accent-accent"
            />
            <span className="w-16 text-right font-mono">{actualHz.toFixed(1)} Hz</span>
          </label>

          <div className="mt-5">
            <button
              onClick={() => (running ? void stop() : void start())}
              disabled={starting || stopping}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {running
                ? "Stop & grade session"
                : starting
                  ? "Starting…"
                  : stopping
                    ? "Stopping…"
                    : "Start measuring"}
            </button>
          </div>
        </div>

        {/* Session summary */}
        {summary && (
          <section className="mt-8 rounded-xl border border-border bg-surface p-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Session grade
              </h3>
              <span className={`font-mono text-4xl ${gradeColor(summary.verification_grade)}`}>
                {summary.verification_grade}
              </span>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "Avg score", value: summary.avg_evs_score.toFixed(1) },
                { label: "Peak score", value: summary.peak_evs_score.toFixed(1) },
                { label: "Time verified", value: `${summary.time_verified_pct.toFixed(0)}%` },
                { label: "Duration", value: `${summary.total_duration_s.toFixed(0)}s` },
              ].map((m) => (
                <div key={m.label} className="rounded-lg border border-border px-3 py-2">
                  <p className="font-mono text-sm">{m.value}</p>
                  <p className="text-[10px] uppercase tracking-wide text-muted">
                    {m.label}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

/**
 * Render the Entrainment Verification Score dashboard isolated per authenticated account.
 *
 * @returns The user-keyed EVS workspace, or a loading placeholder while auth hydrates or redirects.
 */
export default function EVSPage() {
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

  return <EVSContent key={user.id} />;
}
