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
import { failureText } from "@/lib/failure-text";
import { CouplingReadout } from "./CouplingReadout";

function prettyMode(key: string): string {
  return key.replace(/_/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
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
        failure = failureText(e, "Measurement failed");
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
        /* v8 ignore else -- @preserve The modes endpoint lists every member of the nonempty CouplingMode enum. */
        if (first) {
          setMode(first);
          setThetaHz(m[first].theta_hz);
          setGammaHz(m[first].gamma_hz);
          void measure(m[first].theta_hz, m[first].gamma_hz);
        }
      })
      .catch((e) => {
        if (active) setError(failureText(e, "Could not load modes"));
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

  const selectMode = (key: string, m: ThetaGammaMode) => {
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

        <CouplingReadout result={result} />

        {/* Modes */}
        <section className="mt-6">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Coupling modes
          </h3>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {Object.entries(modes).map(([key, m]) => (
              <button
                key={key}
                onClick={() => selectMode(key, m)}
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
