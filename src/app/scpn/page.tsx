// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — SCPN physics core: drive the live UPDE engine, watch the 16 coupled
// layers phase-lock (the Kuramoto order parameter), and read the entrainment
// audio mapping and SEC Lyapunov coherence the engine derives. Real computation
// only — the active backend (Rust UPDE or Python fallback) is shown as-is, and
// metrics the backend does not provide are marked unavailable, never faked.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  api,
  isScpnAudio,
  isScpnSec,
  type ScpnAudio,
  type ScpnLayer,
  type ScpnSec,
} from "@/lib/api";
import { AppHeader } from "@/components/AppHeader";

interface ScpnView {
  backend: string;
  hasRust: boolean;
  theta: number[];
  rGlobal: number;
  stepCount: number;
  audio: ScpnAudio | null;
  sec: ScpnSec | null;
  layers: ScpnLayer[];
}

/** Resolve the audio call, folding an unavailability marker or error to null. */
async function readAudio(): Promise<ScpnAudio | null> {
  return api
    .scpnAudio()
    .then((a) => (isScpnAudio(a) ? a : null))
    .catch(() => null);
}

/** Resolve the SEC call, folding an unavailability marker or 501 to null. */
async function readSec(): Promise<ScpnSec | null> {
  return api
    .scpnSec()
    .then((s) => (isScpnSec(s) ? s : null))
    .catch(() => null);
}

/** The state that changes as the simulation advances (phases, coherence, mappings). */
async function readDynamic() {
  const [st, audio, sec] = await Promise.all([api.scpnState(), readAudio(), readSec()]);
  return {
    theta: st.theta,
    rGlobal: st.r_global,
    stepCount: st.step_count,
    audio,
    sec,
  };
}

function coherenceTone(r: number): string {
  if (r >= 0.85) return "text-emerald-400";
  if (r >= 0.5) return "text-amber-400";
  return "text-muted";
}

/** Kuramoto phase wheel: each layer is a point on the unit circle at its phase,
 *  and the mean resultant vector's length is the order parameter. */
function PhaseWheel({ theta, rGlobal }: { theta: number[]; rGlobal: number }) {
  const pts = theta.map((a) => ({ x: Math.cos(a), y: -Math.sin(a) }));
  const cx = pts.reduce((s, p) => s + p.x, 0) / (pts.length || 1);
  const cy = pts.reduce((s, p) => s + p.y, 0) / (pts.length || 1);
  return (
    <svg
      viewBox="-1.2 -1.2 2.4 2.4"
      className="h-48 w-48"
      role="img"
      aria-label="SCPN layer phases on the unit circle"
    >
      <circle cx={0} cy={0} r={1} fill="none" stroke="currentColor" strokeWidth={0.01} className="text-border" />
      <line
        x1={0}
        y1={0}
        x2={cx}
        y2={cy}
        stroke="currentColor"
        strokeWidth={0.03}
        className={coherenceTone(rGlobal)}
      />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={0.06} className="fill-accent" />
      ))}
    </svg>
  );
}

function stat(value: string, label: string, tone = "") {
  return (
    <div className="rounded-lg border border-border bg-surface px-3 py-2">
      <p className={`font-mono text-sm ${tone}`}>{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

const BAND_TONE: Record<string, string> = {
  delta: "text-sky-400",
  theta: "text-violet-400",
  alpha: "text-emerald-400",
  beta: "text-amber-400",
  gamma: "text-red-400",
};

export default function ScpnPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [dt, setDt] = useState(0.01);
  const [fieldPressure, setFieldPressure] = useState(0.1);
  const [noiseAmplitude, setNoiseAmplitude] = useState(0.05);
  const [nSteps, setNSteps] = useState(50);
  const [view, setView] = useState<ScpnView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dtRef = useRef(dt);
  const fpRef = useRef(fieldPressure);
  const noiseRef = useRef(noiseAmplitude);

  useEffect(() => {
    dtRef.current = dt;
    fpRef.current = fieldPressure;
    noiseRef.current = noiseAmplitude;
  }, [dt, fieldPressure, noiseAmplitude]);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  const init = useCallback(
    () =>
      api
        .scpnInit(dtRef.current, fpRef.current, noiseRef.current)
        .then(async (info) => {
          const [dyn, layersResp] = await Promise.all([readDynamic(), api.scpnLayers()]);
          setView({
            backend: info.backend,
            hasRust: info.has_rust,
            layers: layersResp.layers,
            ...dyn,
          });
          setError(null);
        })
        .catch((e) =>
          setError(e instanceof Error ? e.message : "Could not start the SCPN engine"),
        ),
    [],
  );

  useEffect(() => {
    if (!user) return;
    void init();
  }, [user, init]);

  const reinitialise = async () => {
    setBusy(true);
    try {
      await init();
    } finally {
      setBusy(false);
    }
  };

  const step = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.scpnStep(nSteps);
      const dyn = await readDynamic();
      setView((prev) => (prev ? { ...prev, ...dyn } : prev));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not advance the engine");
    } finally {
      setBusy(false);
    }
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
        <h2 className="text-xl font-semibold">SCPN physics core</h2>
        <p className="mt-1 text-sm text-muted">
          The live UPDE engine integrates sixteen coupled layers. Watch them phase-lock
          — the order parameter rises towards 1 as coherence builds — and read the beat
          frequency and SEC Lyapunov coherence the engine derives from that state. Step
          the solver and the phases move for real.
        </p>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {!view ? (
          !error && <p className="mt-6 text-sm text-muted">Starting the engine…</p>
        ) : (
          <>
            <div className="mt-4 flex items-center gap-2 text-[11px] text-muted">
              <span className="rounded-full border border-border px-2 py-0.5 font-mono">
                {view.hasRust ? "Rust UPDE engine" : view.backend}
              </span>
              <span>step {view.stepCount}</span>
            </div>

            {/* Phase wheel + headline coherence */}
            <div className="mt-4 flex flex-wrap items-center gap-6 rounded-xl border border-border bg-surface p-5">
              <div className="text-accent">
                <PhaseWheel theta={view.theta} rGlobal={view.rGlobal} />
              </div>
              <div>
                <p className={`font-mono text-5xl ${coherenceTone(view.rGlobal)}`}>
                  {view.rGlobal.toFixed(3)}
                </p>
                <p className="text-xs uppercase tracking-wide text-muted">
                  Order parameter (coherence)
                </p>
                {view.audio?.theurgic_mode && (
                  <p className="mt-2 text-xs text-emerald-400">Theurgic mode — fully locked</p>
                )}
              </div>
            </div>

            {/* Audio mapping */}
            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                Entrainment mapping
              </h3>
              {view.audio ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {stat(`${view.audio.beat_hz.toFixed(2)} Hz`, "Beat")}
                  {stat(
                    view.audio.brainwave_band,
                    "Band",
                    BAND_TONE[view.audio.brainwave_band] ?? "",
                  )}
                  {stat(`${(view.audio.entrainment_intensity * 100).toFixed(0)}%`, "Intensity")}
                  {stat(`${view.audio.spatial_angle_deg.toFixed(0)}°`, "Spatial angle")}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  Audio mapping is not available on this backend.
                </p>
              )}
            </section>

            {/* SEC */}
            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                SEC — Lyapunov coherence
              </h3>
              {view.sec ? (
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {stat(view.sec.coherence_score.toFixed(3), "Coherence score")}
                  {stat(view.sec.v.toFixed(3), "Functional V")}
                  {stat(view.sec.dv_dt.toFixed(4), "dV/dt")}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted">
                  The SEC functional is only available on the Rust engine.
                </p>
              )}
            </section>

            {/* Controls */}
            <section className="mt-6 rounded-xl border border-border bg-surface p-5">
              <Slider label="Field pressure" min={0} max={2} step={0.05} value={fieldPressure} onChange={setFieldPressure} />
              <Slider label="Noise" min={0} max={0.5} step={0.01} value={noiseAmplitude} onChange={setNoiseAmplitude} />
              <Slider label="Timestep dt" min={0.001} max={0.05} step={0.001} value={dt} onChange={setDt} format={(v) => v.toFixed(3)} />
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => void reinitialise()}
                  disabled={busy}
                  className="rounded-full border border-border px-5 py-2 text-sm hover:border-accent disabled:opacity-60"
                >
                  Re-initialise
                </button>
                <label className="flex items-center gap-2 text-sm text-muted">
                  <span>steps</span>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={nSteps}
                    onChange={(e) => setNSteps(Math.max(1, Number(e.target.value) || 1))}
                    aria-label="Steps to advance"
                    className="w-20 rounded-lg border border-border bg-bg px-2 py-1 font-mono text-sm"
                  />
                </label>
                <button
                  onClick={() => void step()}
                  disabled={busy}
                  className="rounded-full bg-gradient-to-r from-accent to-accent-2 px-6 py-2 text-sm font-medium text-white disabled:opacity-60"
                >
                  {busy ? "Running…" : "Step solver"}
                </button>
              </div>
            </section>

            {/* Layer catalogue */}
            <section className="mt-6">
              <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                The sixteen layers
              </h3>
              <div className="mt-3 overflow-hidden rounded-xl border border-border">
                <table className="w-full text-sm">
                  <tbody>
                    {view.layers.map((l) => (
                      <tr key={l.layer} className="border-b border-border last:border-0">
                        <td className="px-3 py-1.5 font-mono text-xs text-muted">{l.layer}</td>
                        <td className="px-3 py-1.5">{l.name}</td>
                        <td className="px-3 py-1.5 text-right font-mono text-xs">
                          {l.frequency_hz.toFixed(3)} Hz
                        </td>
                        <td className="px-3 py-1.5 text-right">
                          <span className={`text-xs ${BAND_TONE[l.band] ?? "text-muted"}`}>
                            {l.band}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
  format,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (v: number) => void;
  format?: (v: number) => string;
}) {
  return (
    <label className="mt-2 flex items-center gap-3 text-sm text-muted first:mt-0">
      <span className="w-28 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={label}
        className="flex-1 accent-accent"
      />
      <span className="w-12 text-right font-mono">{format ? format(value) : value.toFixed(2)}</span>
    </label>
  );
}
