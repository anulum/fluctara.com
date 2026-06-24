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
import { pacSignal } from "@/lib/pac-signal";

const SAMPLE_RATE = 256;
const WINDOW = 1024;

function prettyMode(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
}

function couplingColor(strength: number): string {
  if (strength >= 0.6) return "text-emerald-400";
  if (strength >= 0.3) return "text-amber-400";
  return "text-red-400";
}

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

  useEffect(() => {
    couplingRef.current = coupling;
  }, [coupling]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const measure = useCallback(
    async (theta: number, gamma: number) => {
      setError(null);
      setMeasuring(true);
      try {
        const signal = pacSignal({
          thetaHz: theta,
          gammaHz: gamma,
          coupling: couplingRef.current,
          sampleRate: SAMPLE_RATE,
          count: WINDOW,
        });
        // The gamma band must be wide enough to include the theta-spaced
        // modulation sidebands (40±θ Hz) or the coupling is filtered out — so the
        // half-bandwidth has to exceed the theta frequency, not the default 2 Hz.
        const r = await api.measurePac(signal, SAMPLE_RATE, theta, gamma, theta + 4);
        setResult(r);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Measurement failed");
      } finally {
        setMeasuring(false);
      }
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
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load modes"));
    return () => {
      active = false;
    };
  }, [user, measure]);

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
          demo signal below; raise the coupling and watch the modulation index and
          coupling strength rise. Pick a mode to target its theta/gamma pair.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {/* Result */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className={`font-mono text-3xl ${result ? couplingColor(result.coupling_strength) : ""}`}>
              {result ? `${(result.coupling_strength * 100).toFixed(0)}%` : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Coupling strength
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-4">
            <p className="font-mono text-3xl">
              {result ? result.modulation_index.toFixed(3) : "—"}
            </p>
            <p className="text-[10px] uppercase tracking-wide text-muted">
              Modulation index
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
              onChange={(e) => setCoupling(Number(e.target.value))}
              onMouseUp={() => void measure(thetaHz, gammaHz)}
              onTouchEnd={() => void measure(thetaHz, gammaHz)}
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
