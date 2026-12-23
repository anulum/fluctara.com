// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Biometrics: live HRV and EEG analysis from the real biometrics
// engine (RMSSD/SDNN/LF·HF, delta–gamma band powers, peak frequency, artifacts).
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, type EEGBandPowers, type HRVMetrics } from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";
import { ObservationWorkspace } from "@/components/biometrics/ObservationWorkspace";

const TICK_MS = 1200;
const BANDS = ["delta", "theta", "alpha", "beta", "gamma"] as const;

const STATE_COLOR: Record<string, string> = {
  DeepRelaxation: "text-emerald-400",
  Relaxation: "text-emerald-400",
  Balanced: "text-accent",
  MildStress: "text-amber-400",
  Stress: "text-red-400",
  HighStress: "text-red-400",
};

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <p className="font-mono text-sm">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

function BiometricsWorkspace() {
  const [running, setRunning] = useState(false);
  const [coherence, setCoherence] = useState(0.65);
  const [brainHz, setBrainHz] = useState(10);
  const [hrv, setHrv] = useState<HRVMetrics | null>(null);
  const [bufferLen, setBufferLen] = useState(0);
  const [band, setBand] = useState<EEGBandPowers | null>(null);
  const [peakHz, setPeakHz] = useState<number | null>(null);
  const [artifact, setArtifact] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const tickRef = useRef(0);
  // Set by Start, cleared only by a step the server answered, so a failed first step still restarts.
  const restartRef = useRef(false);
  const coherenceRef = useRef(coherence);
  const brainHzRef = useRef(brainHz);
  const busyRef = useRef(false);
  const runEpochRef = useRef(0);

  useEffect(() => {
    coherenceRef.current = coherence;
  }, [coherence]);
  useEffect(() => {
    brainHzRef.current = brainHz;
  }, [brainHz]);

  const teardown = useCallback(() => {
    runEpochRef.current += 1;
    busyRef.current = false;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => () => teardown(), [teardown]);

  const tick = useCallback(async () => {
    if (busyRef.current) return;
    const epoch = runEpochRef.current;
    busyRef.current = true;
    try {
      tickRef.current += 1;
      // The server makes this step's R-R interval and EEG window from the settings alone,
      // so the lab sends no reading and needs no biometric choice.
      const step = await api.bioDemoStep({
        coherence: coherenceRef.current,
        step: tickRef.current,
        brain_hz: brainHzRef.current,
        restart: restartRef.current,
      });
      if (epoch !== runEpochRef.current) return;
      restartRef.current = false;
      setError(null);
      setBufferLen(step.buffer_len);
      setHrv(step.hrv);
      setBand(step.band_powers);
      setPeakHz(step.peak_hz);
      setArtifact(step.has_artifact);
    } catch (e) {
      if (epoch !== runEpochRef.current) return;
      setError(failureText(e, "Analysis failed"));
    } finally {
      if (epoch === runEpochRef.current) {
        busyRef.current = false;
      }
    }
  }, []);

  const start = useCallback(() => {
    teardown();
    setError(null);
    tickRef.current = 0;
    restartRef.current = true;
    setRunning(true);
    timerRef.current = setInterval(() => void tick(), TICK_MS);
  }, [teardown, tick]);

  const stop = useCallback(() => {
    teardown();
    setRunning(false);
  }, [teardown]);

  const maxBand = band
    ? Math.max(band.delta, band.theta, band.alpha, band.beta, band.gamma, 1e-9)
    : 1;

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h1 className="text-2xl font-semibold">Biometrics</h1>
        <p className="mt-1 text-sm text-muted">
          Review your retained observations and an optional, clearly synthetic acquisition replay.
          No connected-device measurement or hardware qualification is asserted here.
        </p>

        <ObservationWorkspace />

        <h2 className="mt-10 text-xl font-semibold">Synthetic HRV and EEG simulation lab</h2>
        <p className="mt-1 text-sm text-muted">The controls below set how the server generates artificial R-R
          intervals and EEG samples for the existing analysis engine. Nothing from your body is sent;
          the results are not observations of you, are not retained as health records, and cannot
          establish a clinical or device claim.</p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {/* HRV */}
        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              Heart-rate variability
            </h3>
            {hrv && (
              <span className={`text-sm font-medium ${STATE_COLOR[hrv.state] ?? "text-accent"}`}>
                {hrv.state.replace(/([A-Z])/g, " $1").trim()}
              </span>
            )}
          </div>

          {hrv ? (
            <>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-border p-4">
                  <p className="font-mono text-3xl">{hrv.mean_hr_bpm.toFixed(0)}</p>
                  <p className="text-[10px] uppercase tracking-wide text-muted">HR bpm</p>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <p className="font-mono text-3xl">{hrv.rmssd_ms.toFixed(0)}</p>
                  <p className="text-[10px] uppercase tracking-wide text-muted">RMSSD ms</p>
                </div>
                <div className="rounded-xl border border-border p-4">
                  <p className="font-mono text-3xl">{hrv.coherence_score.toFixed(0)}</p>
                  <p className="text-[10px] uppercase tracking-wide text-muted">Coherence</p>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Metric label="SDNN ms" value={hrv.sdnn_ms.toFixed(0)} />
                <Metric label="LF/HF" value={hrv.lf_hf_ratio.toFixed(2)} />
                <Metric label="Stress idx" value={hrv.stress_index.toFixed(0)} />
                <Metric label="Recovery" value={hrv.recovery_index.toFixed(0)} />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {running
                ? `Warming up… buffering intervals (${bufferLen}).`
                : "Start synthetic R-R analysis."}
            </p>
          )}
        </section>

        {/* EEG */}
        <section className="mt-6 rounded-xl border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              EEG spectrum
            </h3>
            <div className="flex items-center gap-2 text-xs">
              {peakHz != null && (
                <span className="font-mono text-muted">peak {peakHz.toFixed(1)} Hz</span>
              )}
              {artifact != null && (
                <span
                  className={`rounded-full px-2 py-0.5 ${
                    artifact ? "bg-red-500/15 text-red-400" : "bg-emerald-500/15 text-emerald-400"
                  }`}
                >
                  {artifact ? "artifact" : "clean"}
                </span>
              )}
            </div>
          </div>

          {band ? (
            <div className="mt-4 space-y-2">
              {BANDS.map((b) => (
                <div key={b} className="flex items-center gap-3">
                  <span
                    className={`w-14 text-xs capitalize ${
                      band.dominant.toLowerCase() === b ? "text-accent" : "text-muted"
                    }`}
                  >
                    {b}
                  </span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-border">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-accent to-accent-2"
                      style={{ width: `${Math.min(100, (band[b] / maxBand) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-3 text-sm text-muted">
              {running ? "Analysing synthetic EEG…" : "Start synthetic EEG analysis."}
            </p>
          )}
        </section>

        {/* Controls */}
        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="flex items-center gap-3 text-sm text-muted">
            <span className="w-32 shrink-0">HRV coherence</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={coherence}
              onChange={(e) => setCoherence(Number(e.target.value))}
              aria-label="HRV coherence"
              className="flex-1 accent-accent"
            />
            <span className="w-10 text-right font-mono">{Math.round(coherence * 100)}%</span>
          </label>
          <label className="mt-4 flex items-center gap-3 text-sm text-muted">
            <span className="w-32 shrink-0">EEG brain Hz</span>
            <input
              type="range"
              min={2}
              max={45}
              step={0.5}
              value={brainHz}
              onChange={(e) => setBrainHz(Number(e.target.value))}
              aria-label="EEG brain frequency"
              className="flex-1 accent-accent"
            />
            <span className="w-16 text-right font-mono">{brainHz.toFixed(1)} Hz</span>
          </label>
          <div className="mt-5">
            <button
              onClick={() => (running ? stop() : start())}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white"
            >
              {running ? "Stop simulation" : "Start synthetic analysis"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}

/** Reset every ephemeral signal and private observation on an account switch. */
export default function BiometricsPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);
  if (!hydrated || !user) {
    return <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>;
  }
  return <BiometricsWorkspace key={user.id} />;
}
