// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — SCPN physics core: drive either the classic 16-layer UPDE solver or
// the data-compiled conduction-delayed Kuramoto-Sakaguchi-PRC v1.0.0 network,
// inspect real phase trajectories, subnetwork order parameters, metastability,
// entrainment audio mappings, and SEC Lyapunov readings with full provenance.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { onWithdrawal, refusedForChoice } from "@/lib/privacy-choice";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import {
  api,
  isScpnAudio,
  isScpnSec,
  type ScpnAudio,
  type ScpnCompiledObjective,
  type ScpnLayer,
  type ScpnSec,
  type ScpnTopologySummary,
} from "@/lib/api";
import { decimalScpnSeed } from "@/lib/scpn-contracts";
import { AppHeader } from "@/components/AppHeader";

type EngineMode = "upde" | "compiled";

interface ScpnView {
  mode: EngineMode;
  backend: string;
  hasRust: boolean;
  theta: number[];
  rGlobal: number;
  stepCount: number;
  rTarget: number | null;
  rCluster: number | null;
  metastability: number | null;
  meanCouplingK: number | null;
  programSha256: string | null;
  seedDecimal: string | null;
  passportSha256: string | null;
  modelName: string | null;
  modelVersion: string | null;
  calibrated: boolean | null;
  illustrative: boolean | null;
  audio: ScpnAudio | null;
  sec: ScpnSec | null;
  topology: ScpnTopologySummary | null;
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

/** Resolve live Vietoris-Rips topology, folding unavailability to null. */
async function readTopology(): Promise<ScpnTopologySummary | null> {
  return api.scpnTopology().catch(() => null);
}

/** Read dynamic state (phases, coherence, subnetwork observables, mappings). */
async function readDynamic() {
  const [st, audio, sec, topology] = await Promise.all([
    api.scpnState(),
    readAudio(),
    readSec(),
    readTopology(),
  ]);
  return {
    theta: st.theta,
    rGlobal: st.r_global,
    stepCount: st.step_count,
    rTarget: st.r_target ?? null,
    rCluster: st.r_cluster ?? null,
    metastability: st.metastability ?? null,
    meanCouplingK: st.mean_coupling_k ?? null,
    audio,
    sec,
    topology,
  };
}

function coherenceTone(r: number): string {
  if (r >= 0.85) return "text-emerald-400";
  if (r >= 0.5) return "text-amber-400";
  return "text-muted";
}

function parseOptionalNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseOptionalSeedDecimal(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return decimalScpnSeed(trimmed);
}

/** Kuramoto phase wheel: each node is a point on the unit circle at its phase. */
function PhaseWheel({ theta, rGlobal }: { theta: number[]; rGlobal: number }) {
  const pts = theta.map((a) => ({ x: Math.cos(a), y: -Math.sin(a) }));
  const denom = pts.length > 0 ? pts.length : 1;
  const cx = pts.reduce((s, p) => s + p.x, 0) / denom;
  const cy = pts.reduce((s, p) => s + p.y, 0) / denom;
  return (
    <svg
      viewBox="-1.2 -1.2 2.4 2.4"
      className="h-48 w-48"
      role="img"
      aria-label="SCPN layer phases on the unit circle"
    >
      <circle
        cx={0}
        cy={0}
        r={1}
        fill="none"
        stroke="currentColor"
        strokeWidth={0.01}
        className="text-border"
      />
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

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Explain both ways to continue without changing a privacy choice on the user's behalf. */
function CalibrationChoice() {
  return (
    <>
      To use your frequencies, allow biometric processing in{" "}
      <Link href="/privacy" className="underline">Privacy</Link>
      {" "}or clear both fields and compile again.
    </>
  );
}

/** Interactive SCPN physics-core screen supporting classic UPDE and compiled Kuramoto v1. */
export default function ScpnPage() {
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

  return <ScpnContent key={user.id} />;
}

function ScpnContent() {
  const [mode, setMode] = useState<EngineMode>("upde");
  const [dt, setDt] = useState(0.01);
  const [fieldPressure, setFieldPressure] = useState(0.1);
  const [noiseAmplitude, setNoiseAmplitude] = useState(0.05);
  const [compiledDt, setCompiledDt] = useState(0.001);
  const [structuralGain, setStructuralGain] = useState(1.2);
  const [objective, setObjective] = useState<ScpnCompiledObjective>("phase_synchronisation");
  const [iafInput, setIafInput] = useState("");
  const [respiratoryInput, setRespiratoryInput] = useState("");
  const [seedInput, setSeedInput] = useState("42");
  const [nSteps, setNSteps] = useState(50);
  const [view, setView] = useState<ScpnView | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<React.ReactNode>(null);
  const dtRef = useRef(dt);
  const fpRef = useRef(fieldPressure);
  const noiseRef = useRef(noiseAmplitude);
  const opEpochRef = useRef(0);

  useEffect(() => {
    dtRef.current = dt;
    fpRef.current = fieldPressure;
    noiseRef.current = noiseAmplitude;
  }, [dt, fieldPressure, noiseAmplitude]);

  const initUpde = useCallback(async (epoch: number): Promise<void> => {
    try {
      const info = await api.scpnInit(dtRef.current, fpRef.current, noiseRef.current);
      const [dyn, layersResp] = await Promise.all([readDynamic(), api.scpnLayers("upde")]);
      if (opEpochRef.current !== epoch) return;
      setView({
        mode: "upde",
        backend: info.backend,
        hasRust: info.has_rust,
        programSha256: null,
        seedDecimal: null,
        passportSha256: null,
        modelName: null,
        modelVersion: null,
        calibrated: null,
        illustrative: null,
        layers: layersResp.layers,
        ...dyn,
      });
      setError(null);
    } catch (e) {
      if (opEpochRef.current !== epoch) return;
      setError(errorMessage(e, "Could not initialise the SCPN engine"));
    } finally {
      if (opEpochRef.current === epoch) setBusy(false);
    }
  }, []);

  const runBusyUpde = async (): Promise<void> => {
    const epoch = ++opEpochRef.current;
    setBusy(true);
    await initUpde(epoch);
  };

  const compileKuramoto = async (
    nextObjective: ScpnCompiledObjective = objective,
  ): Promise<void> => {
    const epoch = ++opEpochRef.current;
    setBusy(true);
    try {
      const seedDecimal = parseOptionalSeedDecimal(seedInput);
      const iaf = parseOptionalNumber(iafInput);
      const breathing = parseOptionalNumber(respiratoryInput);
      if (iaf !== null || breathing !== null) {
        const decisions = await api.privacyConsents();
        if (opEpochRef.current !== epoch) return;
        if (!decisions.some((choice) =>
          choice.purpose_id === "PUR-BIOMETRIC" && choice.granted && choice.state === "granted"
        )) {
          setError(<CalibrationChoice />);
          return;
        }
      }
      const compiled = await api.scpnCompile({
        objective: nextObjective,
        dt_s: compiledDt,
        ...(seedDecimal !== undefined ? { seed_decimal: seedDecimal } : {}),
        structural_gain: structuralGain,
        noise_sigma: noiseAmplitude,
        iaf_hz: iaf,
        respiratory_resonance_hz: breathing,
      });
      const [sec, topology, layersResp] = await Promise.all([
        readSec(),
        readTopology(),
        api.scpnLayers("compiled"),
      ]);
      if (opEpochRef.current !== epoch) return;
      setView({
        mode: "compiled",
        backend: compiled.backend,
        hasRust: compiled.has_rust,
        theta: compiled.snapshot.theta,
        rGlobal: compiled.snapshot.r_global,
        stepCount: compiled.snapshot.step_count,
        rTarget: compiled.snapshot.r_target ?? null,
        rCluster: compiled.snapshot.r_cluster ?? null,
        metastability: compiled.snapshot.metastability ?? null,
        meanCouplingK: compiled.snapshot.mean_coupling_k ?? null,
        programSha256: compiled.program_sha256,
        seedDecimal: compiled.seed_decimal,
        passportSha256: compiled.passport_sha256,
        modelName: compiled.model_name,
        modelVersion: compiled.model_version,
        calibrated: compiled.calibrated,
        illustrative: compiled.illustrative,
        audio: compiled.audio_mapping,
        sec,
        topology,
        layers: layersResp.layers,
      });
      setError(null);
    } catch (e) {
      if (opEpochRef.current !== epoch) return;
      setError(
        refusedForChoice(e, "PUR-BIOMETRIC")
          ? <CalibrationChoice />
          : errorMessage(e, "Could not compile the SCPN program"),
      );
    } finally {
      if (opEpochRef.current === epoch) setBusy(false);
    }
  };

  useEffect(() => {
    const epoch = ++opEpochRef.current;
    void initUpde(epoch);
    return () => {
      opEpochRef.current += 1;
    };
  }, [initUpde]);

  useEffect(
    () => onWithdrawal("PUR-BIOMETRIC", () => {
      setIafInput("");
      setRespiratoryInput("");
      if (mode === "compiled" || view?.mode === "compiled") {
        setMode("upde");
        setView(null);
        setError(null);
        setBusy(true);
        void initUpde(++opEpochRef.current);
      }
    }),
    [initUpde, mode, view?.mode],
  );

  const switchMode = async (target: EngineMode) => {
    setMode(target);
    if (target === "compiled") {
      await compileKuramoto(objective);
    } else {
      await runBusyUpde();
    }
  };

  const reinitialise = async () => {
    if (mode === "compiled") {
      await compileKuramoto(objective);
      return;
    }
    await runBusyUpde();
  };

  const step = async () => {
    const epoch = ++opEpochRef.current;
    setBusy(true);
    setError(null);
    try {
      await api.scpnStep(nSteps);
      const dyn = await readDynamic();
      if (opEpochRef.current !== epoch) return;
      setView((prev) => ({ ...prev!, ...dyn }));
    } catch (e) {
      if (opEpochRef.current !== epoch) return;
      setError(errorMessage(e, "Could not step the SCPN solver"));
    } finally {
      if (opEpochRef.current === epoch) setBusy(false);
    }
  };

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-6 py-8">
        <h2 className="text-xl font-semibold">SCPN physics core</h2>
        <p className="mt-1 text-sm text-muted">
          Drive either the classic sixteen-layer UPDE solver or the data-compiled
          conduction-delayed Kuramoto-Sakaguchi-PRC network. Step the solver to observe real
          phase trajectories, subnetwork order parameters, audio mappings, and SEC Lyapunov
          readings.
        </p>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Solver model">
          <button
            type="button"
            onClick={() => void switchMode("upde")}
            disabled={busy}
            aria-pressed={mode === "upde"}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              mode === "upde" ? "border-accent text-accent" : "border-border text-muted"
            }`}
          >
            Classic 16-layer UPDE
          </button>
          <button
            type="button"
            onClick={() => void switchMode("compiled")}
            disabled={busy}
            aria-pressed={mode === "compiled"}
            className={`rounded-full border px-4 py-1.5 text-xs font-medium ${
              mode === "compiled" ? "border-accent text-accent" : "border-border text-muted"
            }`}
          >
            Compiled Kuramoto-Sakaguchi-PRC
          </button>
        </div>

        {error && (
          <p role="alert" className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {!view ? (
          !error && <p className="mt-6 text-sm text-muted">Starting the engine…</p>
        ) : (
          <>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-muted">
              <span className="rounded-full border border-border px-2 py-0.5 font-mono">
                {view.mode === "compiled"
                  ? view.hasRust
                    ? "Rust CompiledKuramotoV1"
                    : view.backend
                  : view.hasRust
                    ? "Rust UPDE engine"
                    : view.backend}
              </span>
              {view.programSha256 && (
                <span
                  title={view.programSha256}
                  className="rounded-full border border-border px-2 py-0.5 font-mono"
                >
                  {view.modelName} v{view.modelVersion} · sha256:{view.programSha256.slice(0, 12)}…
                </span>
              )}
              {view.calibrated !== null && (
                <span
                  title={
                    view.passportSha256
                      ? `passport sha256:${view.passportSha256}`
                      : "No server-verified calibration passport attached"
                  }
                  className="rounded-full border border-border px-2 py-0.5"
                >
                  {view.calibrated ? "Server-verified calibration" : "User-entered / default anchors"}
                </span>
              )}
              {view.seedDecimal && (
                <span className="rounded-full border border-border px-2 py-0.5 font-mono">
                  seed:{view.seedDecimal}
                </span>
              )}
              {view.illustrative !== null && (
                <span className="rounded-full border border-border px-2 py-0.5">
                  {view.illustrative ? "Illustrative connectome prior" : "Empirical structural prior"}
                </span>
              )}
              <span>step {view.stepCount}</span>
            </div>

            {view.mode === "compiled" && (
              <p className="mt-3 rounded-lg border border-border bg-surface px-3 py-2 text-xs text-muted">
                Mathematical coupled-oscillator simulation only; model synchronisation or cluster
                desynchronisation metrics do not measure neural tissue or establish clinical
                effects.
              </p>
            )}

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

            {view.mode === "compiled" && (
              <section className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Compiled subnetwork observables
                </h3>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {stat((view.rTarget ?? 0).toFixed(3), "Target order R_S")}
                  {stat((view.rCluster ?? 0).toFixed(3), "Cluster order R_C")}
                  {stat((view.metastability ?? 0).toFixed(4), "Metastability")}
                  {stat(`${(view.meanCouplingK ?? 0).toFixed(3)} rad/s`, "Mean coupling K")}
                </div>
              </section>
            )}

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

            {/* Topological persistence (Vietoris-Rips H0/H1 + Phi_E) */}
            {view.topology && (
              <section className="mt-6">
                <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                  <h3 className="font-sans text-sm font-semibold uppercase tracking-wide text-muted">
                    Vietoris-Rips topology (H0 / H1 &amp; Φ_E)
                  </h3>
                  <span className="rounded-full border border-border px-2 py-0.5 text-muted">
                    {view.topology.evidence_tier}
                  </span>
                  <span className="rounded-full border border-amber-500/40 px-2 py-0.5 text-amber-400">
                    {view.topology.research_status}
                  </span>
                  {view.topology.truncated_by_budget && (
                    <span className="rounded-full border border-amber-500/50 bg-amber-500/10 px-2 py-0.5 text-amber-300">
                      Partial — H1 withheld
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-muted">
                  Mathematical summary ({view.topology.cloud_source}, n={view.topology.point_count});
                  not consciousness detection.
                  {view.topology.truncated_by_budget &&
                    " H1 loop metrics were withheld because triangle reduction reached the time budget."}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {stat(
                    view.topology.phi_e === null ? "Withheld" : view.topology.phi_e.toFixed(3),
                    "Φ_E proxy",
                  )}
                  {stat(
                    view.topology.h1_max_lifetime === null
                      ? "Withheld"
                      : view.topology.h1_max_lifetime.toFixed(3),
                    "H1 max bar",
                  )}
                  {stat(
                    `${view.topology.h0_count} / ${view.topology.h1_count === null ? "—" : view.topology.h1_count}`,
                    "H0 / H1 bars",
                  )}
                  {stat(
                    `${view.topology.elapsed_ms.toFixed(2)} ms`,
                    view.topology.within_budget
                      ? `Within ${view.topology.budget_ms.toFixed(1)} ms`
                      : `Capped (${view.topology.budget_ms.toFixed(1)} ms)`,
                  )}
                </div>
                <PersistenceBarcode topology={view.topology} />
              </section>
            )}

            {/* Controls */}
            <section className="mt-6 rounded-xl border border-border bg-surface p-5">
              {mode === "upde" ? (
                <>
                  <Slider
                    label="Field pressure"
                    min={0}
                    max={2}
                    step={0.05}
                    value={fieldPressure}
                    onChange={setFieldPressure}
                  />
                  <Slider
                    label="Noise"
                    min={0}
                    max={0.5}
                    step={0.01}
                    value={noiseAmplitude}
                    onChange={setNoiseAmplitude}
                  />
                  <Slider
                    label="Timestep dt"
                    min={0.001}
                    max={0.05}
                    step={0.001}
                    value={dt}
                    onChange={setDt}
                    format={(v) => v.toFixed(3)}
                  />
                </>
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      <span>Objective</span>
                      <select
                        aria-label="Compiled objective"
                        value={objective}
                        onChange={(e) => setObjective(e.target.value as ScpnCompiledObjective)}
                        className="rounded-lg border border-border bg-bg px-2 py-1.5 text-sm text-text"
                      >
                        <option value="phase_synchronisation">Phase synchronisation</option>
                        <option value="cluster_desynchronisation">Cluster desynchronisation</option>
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      <span>Seed (uint64)</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        placeholder="42 default"
                        aria-label="Seed (uint64)"
                        value={seedInput}
                        onChange={(e) => setSeedInput(e.target.value)}
                        className="rounded-lg border border-border bg-bg px-2 py-1.5 font-mono text-sm text-text"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      <span>User-entered IAF anchor (Hz)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="10.0 default"
                        aria-label="User-entered IAF anchor (Hz)"
                        value={iafInput}
                        onChange={(e) => setIafInput(e.target.value)}
                        className="rounded-lg border border-border bg-bg px-2 py-1.5 font-mono text-sm text-text"
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-muted">
                      <span>User-entered breathing anchor (Hz)</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.10 default"
                        aria-label="User-entered breathing anchor (Hz)"
                        value={respiratoryInput}
                        onChange={(e) => setRespiratoryInput(e.target.value)}
                        className="rounded-lg border border-border bg-bg px-2 py-1.5 font-mono text-sm text-text"
                      />
                    </label>
                  </div>
                  <p className="mt-2 text-[11px] text-muted">
                    Entering either frequency requires biometric consent. Leave both fields blank
                    to use the available defaults. Only a recorded Calibration Passport can verify
                    personal calibration.
                  </p>
                  <Slider
                    label="Structural gain"
                    min={0.1}
                    max={5}
                    step={0.1}
                    value={structuralGain}
                    onChange={setStructuralGain}
                  />
                  <Slider
                    label="Noise"
                    min={0}
                    max={1}
                    step={0.05}
                    value={noiseAmplitude}
                    onChange={setNoiseAmplitude}
                  />
                  <Slider
                    label="Compiled dt"
                    min={0.0005}
                    max={0.01}
                    step={0.0005}
                    value={compiledDt}
                    onChange={setCompiledDt}
                    format={(v) => v.toFixed(4)}
                  />
                </>
              )}

              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => void reinitialise()}
                  disabled={busy}
                  className="rounded-full border border-border px-5 py-2 text-sm hover:border-accent disabled:opacity-60"
                >
                  {mode === "compiled" ? "Compile program" : "Re-initialise"}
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
                {view.mode === "compiled" ? "Compiled network nodes" : "The sixteen layers"}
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

function PersistenceBarcode({ topology }: { topology: ScpnTopologySummary }) {
  const h1 = topology.h1_bars.slice(0, 6);
  const bars = [...h1, ...topology.h0_bars.slice(0, 6)];
  if (!bars.length) return null;
  const maxD = bars.reduce((m, b) => Math.max(m, b.death), 1e-6);
  return (
    <svg
      viewBox={`0 0 240 ${bars.length * 10 + 8}`}
      className="mt-3 w-full rounded-lg border border-border bg-surface p-2"
      role="img"
      aria-label={
        topology.truncated_by_budget
          ? "Vietoris-Rips H0 persistence barcode (H1 withheld due to budget cap)"
          : "Vietoris-Rips H0 and H1 persistence barcode"
      }
    >
      {bars.map((b, i) => {
        const x1 = (b.birth / maxD) * 224 + 8;
        const y = i * 10 + 8;
        return (
          <line
            key={i}
            x1={x1}
            y1={y}
            x2={Math.max(x1 + 2, (b.death / maxD) * 224 + 8)}
            y2={y}
            stroke="currentColor"
            strokeWidth={4}
            strokeLinecap="round"
            className={i < h1.length ? "text-amber-400" : "text-accent/70"}
          />
        );
      })}
    </svg>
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
