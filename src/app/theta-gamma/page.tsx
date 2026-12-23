// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Theta–gamma coupling: measure real phase-amplitude coupling (the
// mechanism behind memory binding) on a demo signal, across named modes.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, type PACResult, type ThetaGammaMode } from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";


function prettyMode(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

/** Format a Tort (2010) 18-bin KL-divergence Modulation Index on its true [0, 1] scale. */
function formatTortMi(mi: number): string {
  if (!Number.isFinite(mi) || mi <= 0) return "0.0000";
  if (mi < 0.0001) return mi.toFixed(6);
  if (mi < 0.1) return mi.toPrecision(4);
  return mi.toFixed(4);
}

/**
 * Classify a 4-second Tort MI readout against the analytic demo depths and
 * finite-sample noise floor (1024-sample white noise: median ~0.0014, p95 ~0.0027;
 * demo c = 0.5 -> ~0.0029, c = 0.75 -> ~0.0055, c = 1.0 -> ~0.0083).
 */
function couplingBand(mi: number): { label: string; colorClass: string } {
  if (mi >= 0.005) {
    return { label: "Strong (above noise floor)", colorClass: "text-emerald-400" };
  }
  if (mi >= 0.0025) {
    return { label: "Moderate (near/above p95 noise)", colorClass: "text-amber-400" };
  }
  return { label: "Near noise floor", colorClass: "text-muted" };
}

/** How long the coupling control must rest before its new value is measured. */
const COUPLING_REST_MS = 300;

export default function ThetaGammaPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [modes, setModes] = useState<Record<string, ThetaGammaMode>>({});
  const [mode, setMode] = useState<string | null>(null);
  const [thetaHz, setThetaHz] = useState(6);
  const [gammaHz, setGammaHz] = useState(40);
  const [coupling, setCoupling] = useState(0.8);
  const [result, setResult] = useState<PACResult | null>(null);
  const [measuring, setMeasuring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const couplingRef = useRef(coupling);
  const restTimer = useRef<number | undefined>(undefined);
  const latestMeasurement = useRef(0);

  useEffect(() => {
    couplingRef.current = coupling;
  }, [coupling]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const measure = useCallback(
    async (theta: number, gamma: number) => {
      window.clearTimeout(restTimer.current);
      const measurement = ++latestMeasurement.current;
      setError(null);
      setMeasuring(true);
      let answer: PACResult | null = null;
      let failure: string | null = null;
      try {
        // The server makes the coupled demo signal and measures it with bands wide enough for
        // the theta-spaced sidebands; only the frequencies and the coupling are sent.
        answer = await api.measureDemoPac(theta, gamma, couplingRef.current);
      } catch (e) {
        failure = e instanceof Error ? e.message : "Measurement failed";
      }
      // A late answer to an earlier setting must not replace the one to the present setting.
      if (measurement !== latestMeasurement.current) return;
      if (answer) setResult(answer);
      setError(failure);
      setMeasuring(false);
    },
    [],
  );

  // Load the mode catalogue and take a first measurement on the default mode.
  useEffect(() => {
    if (!user) return;
    let active = true;
    api
      .thetaGammaModes()
      .then(({ modes: m }) => {
        if (!active) return;
        setModes(m);
        const first = Object.keys(m)[0];
        if (first) {
          setMode(first);
          setThetaHz(m[first].theta_hz);
          setGammaHz(m[first].gamma_hz);
          void measure(m[first].theta_hz, m[first].gamma_hz);
        }
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : "Could not load modes");
      });
    return () => {
      active = false;
    };
  }, [user, measure]);

  useEffect(() => () => window.clearTimeout(restTimer.current), []);

  // A pointer, the keyboard and assistive technology all end in a change event, so one rule serves them.
  const moveCoupling = (value: number) => {
    setCoupling(value);
    window.clearTimeout(restTimer.current);
    restTimer.current = window.setTimeout(() => void measure(thetaHz, gammaHz), COUPLING_REST_MS);
  };

  const selectMode = (key: string) => {
    const m = modes[key];
    if (!m) return;
    setMode(key);
    setThetaHz(m.theta_hz);
    setGammaHz(m.gamma_hz);
    void measure(m.theta_hz, m.gamma_hz);
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">Theta–gamma coupling</h2>
        <p className="mt-1 text-sm text-muted">
          Phase–amplitude coupling — gamma bursts riding theta peaks — is the
          neural mechanism that binds memories. The engine measures it for real on a
          demo signal the server generates; raise the coupling and watch the modulation
          index and coupling strength rise. Nothing from your body is sent. Pick a mode
          to target its theta/gamma pair.
        </p>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {/* Result */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p
              className={`font-mono text-3xl ${
                result ? couplingBand(result.modulation_index).colorClass : ""
              }`}
            >
              {result ? formatTortMi(result.modulation_index) : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Tort MI (18-bin KL)
            </p>
            {result && (
              <p className="mt-1 text-xs text-muted">
                {couplingBand(result.modulation_index).label}
              </p>
            )}
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-3xl">
              {result
                ? result.raw_mvl !== undefined
                  ? result.raw_mvl.toFixed(4)
                  : formatTortMi(result.coupling_strength)
                : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              {result?.raw_mvl !== undefined ? "Raw MVL (Canolty)" : "Coupling strength"}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-3xl">
              {result ? `${result.preferred_phase.toFixed(2)}` : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Preferred phase (rad)
            </p>
          </div>
        </div>

        <p className="mt-3 text-xs text-muted">
          Scale-invariant Tort et al. (2010) 18-bin KL Modulation Index in [0, 1]. Four-second
          coupled demo envelopes span ~0.0009 (25% drive) to ~0.0083 (100% drive); finite-length
          4 s uncoupled white noise has median ~0.0014 (95th percentile ~0.0027).
        </p>

        {result && (
          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border bg-surface px-3 py-2">
              <p className="font-mono text-sm">{result.theta_power.toFixed(2)}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted">Theta power</p>
            </div>
            <div className="rounded-lg border border-border bg-surface px-3 py-2">
              <p className="font-mono text-sm">{result.gamma_power.toFixed(2)}</p>
              <p className="text-[10px] uppercase tracking-wide text-muted">Gamma power</p>
            </div>
          </div>
        )}

        {/* Modes */}
        <section className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Coupling modes
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {Object.entries(modes).map(([key, m]) => (
              <button
                key={key}
                onClick={() => selectMode(key)}
                className={`rounded-xl border p-3 text-left ${
                  mode === key ? "border-accent bg-accent/10" : "border-border bg-surface"
                }`}
              >
                <p className="text-sm font-medium">{prettyMode(key)}</p>
                <p className="mt-0.5 font-mono text-xs text-muted">
                  θ {m.theta_hz} Hz · γ {m.gamma_hz} Hz · {m.duration_min} min
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Controls */}
        <div className="mt-6 rounded-xl border border-border bg-surface p-5">
          <label className="flex items-center gap-3 text-sm text-muted">
            <span className="w-32 shrink-0">Coupling drive</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={coupling}
              onChange={(e) => moveCoupling(Number(e.target.value))}
              aria-label="Coupling drive"
              className="flex-1 accent-accent"
            />
            <span className="w-10 text-right font-mono">{Math.round(coupling * 100)}%</span>
          </label>
          <div className="mt-4">
            <button
              onClick={() => void measure(thetaHz, gammaHz)}
              disabled={measuring}
              className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2.5 text-sm font-medium text-white disabled:opacity-60"
            >
              {measuring ? "Measuring…" : "Measure coupling"}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
