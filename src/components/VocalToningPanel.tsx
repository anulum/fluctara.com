// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local vocal toning and Bhramari vagal humming biofeedback panel
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EvidencePill } from "@/components/EvidencePill";
import {
  clampVocalTargetHz,
  isVocalBiofeedbackSupported,
  startVocalBiofeedbackSession,
  VOCAL_PITCH_PRESETS,
  VOCAL_TARGET_RANGE_HZ,
  type VocalBiofeedbackRuntimeHooks,
  type VocalBiofeedbackSession,
  type VocalBiofeedbackTelemetry,
} from "@/lib/sensors/vocal-biofeedback";

/** Props for the local-only vocal toning and Bhramari humming biofeedback panel. */
export interface VocalToningPanelProps {
  /** Optional runtime hooks for deterministic testing. */
  runtimeHooks?: VocalBiofeedbackRuntimeHooks;
  /** Optional callback receiving each validated telemetry tick. */
  onTelemetry?: (telemetry: VocalBiofeedbackTelemetry) => void;
}

function buildResonanceRingPath(coherence: number, errorCents: number): string {
  const pts: string[] = [];
  const lobes = 6;
  const amp = 3 + coherence * 11;
  const phase = (Math.max(-60, Math.min(60, errorCents)) / 60) * 0.9;
  for (let i = 0; i <= 72; i += 1) {
    const a = (i / 72) * Math.PI * 2;
    const r = 42 + amp * Math.cos(lobes * a + phase) * (0.4 + 0.6 * coherence);
    const x = (64 + r * Math.cos(a)).toFixed(1);
    const y = (64 + r * Math.sin(a)).toFixed(1);
    pts.push(`${i === 0 ? "M" : "L"}${x} ${y}`);
  }
  return `${pts.join(" ")} Z`;
}

/**
 * Local-only WebAssembly vocal toning and Bhramari humming biofeedback workspace.
 *
 * Processes microphone audio strictly on-device (`55–600 Hz` YIN + Boersma HNR +
 * local jitter), badges cultural reference pitches (`136.1 Hz`) with `cultural_tradition`,
 * drives an isoluminant cymatic resonance ring, and offers a bounded companion drone.
 */
export function VocalToningPanel({ runtimeHooks, onTelemetry }: VocalToningPanelProps) {
  const supported = isVocalBiofeedbackSupported(runtimeHooks);
  const [targetHz, setTargetHz] = useState(136.1);
  const [droneOn, setDroneOn] = useState(false);
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<VocalBiofeedbackTelemetry | null>(null);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const sessionRef = useRef<VocalBiofeedbackSession | null>(null);
  const onTelemetryRef = useRef(onTelemetry);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  const teardown = useCallback(async () => {
    abortRef.current?.abort();
    abortRef.current = null;
    const s = sessionRef.current;
    sessionRef.current = null;
    if (mountedRef.current) {
      setActive(false);
      setBusy(false);
      setDroneOn(false);
      setTelemetry(null);
    }
    if (s) await s.stop();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void teardown();
    };
  }, [teardown]);

  const handleSelectTarget = useCallback((nextHz: number) => {
    const clamped = clampVocalTargetHz(nextHz);
    setTargetHz(clamped);
    sessionRef.current?.setTargetHz(clamped);
  }, []);

  const handleToggleDrone = useCallback(() => {
    setDroneOn((prev) => {
      const next = !prev;
      sessionRef.current?.setDrone(next, targetHz);
      return next;
    });
  }, [targetHz]);

  const handleStart = useCallback(async () => {
    await teardown();
    if (!mountedRef.current) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setError(null);
    const res = await startVocalBiofeedbackSession({
      ...runtimeHooks,
      targetHz,
      signal: ctrl.signal,
      onTelemetry: (tick) => {
        if (!mountedRef.current || ctrl.signal.aborted) return;
        setTelemetry(tick);
        onTelemetryRef.current?.(tick);
      },
    });
    if (!mountedRef.current || ctrl.signal.aborted) {
      if (res.status === "connected") await res.session.stop();
      return;
    }
    setBusy(false);
    if (res.status === "connected") {
      sessionRef.current = res.session;
      setActive(true);
    } else if (res.status === "error") {
      setError(res.message);
    }
  }, [runtimeHooks, targetHz, teardown]);

  const activePreset = useMemo(
    () => VOCAL_PITCH_PRESETS.find((p) => Math.abs(p.hz - targetHz) < 0.05) ?? null,
    [targetHz],
  );
  const coherence = telemetry?.resonanceCoherence ?? 0;
  const ringPath = useMemo(
    () => buildResonanceRingPath(coherence, telemetry?.pitchErrorCents ?? 0),
    [coherence, telemetry?.pitchErrorCents],
  );

  return (
    <section
      aria-label="Vocal toning and Bhramari humming biofeedback"
      className="mt-6 rounded-xl border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Vocal Toning &amp; Bhramari Humming</h2>
          <p className="mt-1 text-xs text-muted">
            100% local on-device WebAssembly (`55–600 Hz`) — zero voice audio leaves your browser.
            Slow vocal humming lengthens exhalation and adds nasal/laryngeal acoustic feedback; no medical or dosing claims apply.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!supported || busy}
            onClick={() => void (active ? teardown() : handleStart())}
            className="min-h-10 rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            {busy ? "Starting…" : active ? "Stop microphone" : "Start local humming"}
          </button>
          <button
            type="button"
            disabled={!active}
            aria-pressed={droneOn}
            onClick={handleToggleDrone}
            className="min-h-10 rounded-lg border border-border px-3 py-2 text-xs disabled:opacity-50"
          >
            {droneOn ? "Mute companion drone" : "Companion drone"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          {error}
        </p>
      )}

      <div className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-medium">Comfortable target pitch ({targetHz.toFixed(1)} Hz)</span>
          <EvidencePill evidence={activePreset?.evidence ?? "mathematics"} />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          {VOCAL_PITCH_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectTarget(p.hz)}
              className={`rounded-lg border px-2.5 py-1.5 text-xs ${
                Math.abs(targetHz - p.hz) < 0.05 ? "border-accent bg-accent/15 text-foreground" : "border-border text-muted"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="mt-3 block text-xs text-muted">
          Custom pitch ({VOCAL_TARGET_RANGE_HZ.min}–{VOCAL_TARGET_RANGE_HZ.max} Hz)
          <input
            type="range"
            aria-label="Target vocal pitch in Hz"
            min={VOCAL_TARGET_RANGE_HZ.min}
            max={VOCAL_TARGET_RANGE_HZ.max}
            step={0.1}
            value={targetHz}
            onChange={(e) => handleSelectTarget(Number(e.target.value))}
            className="mt-1 w-full accent-accent"
          />
        </label>
      </div>

      <div className="mt-5 grid items-center gap-4 sm:grid-cols-[140px_1fr]">
        <svg
          viewBox="0 0 128 128"
          role="img"
          aria-label={`Isoluminant cymatic resonance ring, coherence ${Math.round(coherence * 100)}%`}
          className="mx-auto h-32 w-32"
        >
          <circle cx="64" cy="64" r="46" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1.5" />
          <path
            d={ringPath}
            fill="none"
            stroke={telemetry?.pitchLocked ? "#2dd4bf" : "#818cf8"}
            strokeWidth="2.2"
          />
          <text x="64" y="68" textAnchor="middle" fill="currentColor" fontSize="13" fontFamily="monospace">
            {telemetry?.voiced ? `${telemetry.f0Hz.toFixed(1)} Hz` : "Ready"}
          </text>
        </svg>

        <dl className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-muted">Pitch lock</dt>
            <dd className="font-mono font-medium">
              {telemetry?.voiced
                ? `${telemetry.pitchLocked ? "Locked" : "Tuning"} (${telemetry.pitchErrorCents >= 0 ? "+" : ""}${telemetry.pitchErrorCents.toFixed(0)} c)`
                : "Listening"}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Harmonic stability</dt>
            <dd className="font-mono font-medium">{Math.round((telemetry?.harmonicStability ?? 0) * 100)}%</dd>
          </div>
          <div>
            <dt className="text-muted">Exhalation hum</dt>
            <dd className="font-mono font-medium">
              {(telemetry?.exhaleHumContinuityS ?? 0).toFixed(1)} s (best {(telemetry?.longestExhaleHumS ?? 0).toFixed(1)} s)
            </dd>
          </div>
          <div>
            <dt className="text-muted">HNR (Boersma)</dt>
            <dd className="font-mono font-medium">{(telemetry?.hnrDb ?? 0).toFixed(1)} dB</dd>
          </div>
          <div>
            <dt className="text-muted">Local jitter</dt>
            <dd className="font-mono font-medium">{(telemetry?.jitterPercent ?? 0).toFixed(2)}%</dd>
          </div>
          <div>
            <dt className="text-muted">Resonance</dt>
            <dd className="font-mono font-medium">{Math.round(coherence * 100)}%</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
