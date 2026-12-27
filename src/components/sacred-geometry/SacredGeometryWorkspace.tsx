// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Isoluminant WebGPU/WebGL2 Sacred Geometry & 13-petal polar workspace
"use client";

import { useEffect, useRef, useState } from "react";
import { EvidencePill } from "@/components/EvidencePill";
import { ISOLUMINANT_TARGET_Y, MAX_SAFE_RED_RATIO } from "@/lib/cymatics/quadrature-field";
import { presetLabel } from "@/lib/preset-label";
import { presentGeometry } from "@/lib/sacred-geometry/frame";
import { type QuadratureBackendKind } from "@/lib/cymatics/quadrature-renderer";
import {
  SACRED_MODES,
  SACRED_PATTERNS,
  activateSacredPetals,
  configureSacredGeometry,
  loadSacredGeometry,
  renderSacredAudio,
  sacredGeometryWsUrl,
  readGeometryRate,
  syncSacredEntrainment,
  toggleSacredSession,
  type SacredGeometryState,
  type SacredMode,
  type SacredModeColors,
  type SacredPattern,
} from "@/lib/sacred-geometry/client";

/** Present only screened frames and keep motion opt-in. */
export function SacredGeometryWorkspace() {
  const [state, setState] = useState<SacredGeometryState | null>(null);
  const [modeColors, setModeColors] = useState<SacredModeColors | null>(null);
  const [backend, setBackend] = useState<QuadratureBackendKind>("unavailable");
  const [syncFreq, setSyncFreq] = useState(10.0);
  const [coherence, setCoherence] = useState(0.6);
  const [visualHz, setVisualHz] = useState(2.5);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [withheld, setWithheld] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderRequest = useRef<AbortController | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const replaceAudioUrl = (nextUrl: string | null) => {
    if (audioUrlRef.current) URL.revokeObjectURL(audioUrlRef.current);
    audioUrlRef.current = nextUrl;
    setAudioUrl(nextUrl);
  };

  useEffect(() => {
    const controller = new AbortController();
    void loadSacredGeometry(controller.signal)
      .then((loaded) => {
        setVisualHz(loaded.state.sync_frequency);
        setState(loaded.state);
        setModeColors(loaded.modeColors);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError("Could not load Sacred Geometry state.");
      });
    return () => {
      controller.abort();
      renderRequest.current?.abort();
      if (wsRef.current) {
        wsRef.current.onopen = wsRef.current.onmessage = wsRef.current.onclose = null;
        wsRef.current.close();
      }
      wsRef.current = null;
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
        audioUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !state || !modeColors) return;
    setWithheld(null);
    return presentGeometry(canvas, state, modeColors, visualHz, setBackend, setWithheld);
  }, [state, modeColors, visualHz]);

  const applyConfig = async (nextMode: SacredMode, nextPattern: SacredPattern) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await configureSacredGeometry(nextMode, nextPattern);
      replaceAudioUrl(null);
      setVisualHz(updated.state.sync_frequency);
      setState(updated.state);
      setModeColors(updated.modeColors);
    } catch {
      setError("Could not update Sacred Geometry configuration.");
    } finally {
      setBusy(false);
    }
  };

  const togglePetal = async (petalIndex: number) => {
    setBusy(true);
    setError(null);
    const current = state!;
    const activeSet = new Set(current.active_petals);
    if (activeSet.has(petalIndex)) activeSet.delete(petalIndex);
    else activeSet.add(petalIndex);
    const nextPetals = Array.from(activeSet).sort((a, b) => a - b);
    try {
      const res = await activateSacredPetals(nextPetals, current.field_strength);
      setState({ ...current, active_petals: res.activated_petals });
    } catch {
      setError("Could not update 13-petal activation.");
    } finally {
      setBusy(false);
    }
  };

  const runSync = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await syncSacredEntrainment(syncFreq, coherence);
      setVisualHz(res.visual_frequency);
      setState(
        (prev) =>
          prev && {
            ...prev,
            coherence,
            field_strength: res.field_strength,
            pulse_rate: res.pulse_rate,
            rotation_speed: res.rotation_speed,
            particle_density: res.particle_density,
          },
      );
    } catch {
      setError("Could not synchronise visual entrainment bounds.");
    } finally {
      setBusy(false);
    }
  };

  const handleSessionToggle = async () => {
    setBusy(true);
    setError(null);
    try {
      const current = state!;
      await toggleSacredSession(!current.is_active);
      setState({ ...current, is_active: !current.is_active });
    } catch {
      setError("Could not change Sacred Geometry session state.");
    } finally {
      setBusy(false);
    }
  };

  const handleRenderAudio = async () => {
    setBusy(true);
    setError(null);
    try {
      const current = state!;
      const request = new AbortController();
      renderRequest.current = request;
      const blob = await renderSacredAudio(
        current.mode,
        current.field_strength,
        2.0,
        request.signal,
      );
      request.signal.throwIfAborted();
      replaceAudioUrl(URL.createObjectURL(blob));
    } catch {
      setError("Could not render audible Sacred Geometry carrier.");
    } finally {
      setBusy(false);
    }
  };

  const disconnectGeometry = () => {
    wsRef.current = null;
    setWsConnected(false);
  };
  const toggleLiveSocket = () => {
    if (wsRef.current) {
      wsRef.current.onclose = wsRef.current.onopen = wsRef.current.onmessage = null;
      wsRef.current.close();
      disconnectGeometry();
      return;
    }
    setError(null);
    const socket = new WebSocket(sacredGeometryWsUrl());
    wsRef.current = socket;
    socket.onopen = () => {
      setWsConnected(true);
      socket.send(JSON.stringify({ action: "state" }));
    };
    socket.onmessage = (event) => {
      setVisualHz((previous) => readGeometryRate(String(event.data), previous));
    };
    // Disconnecting here removes this handler first, so only the server or the network ends it this way.
    socket.onclose = () => {
      disconnectGeometry();
      setError("The live connection ended. Connect again to continue.");
    };
  };

  return (
    <section aria-label="Sacred Geometry engine" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {modeColors && <EvidencePill evidence={modeColors.evidence_class} />}
        <span className="text-xs text-muted">
          ITU-R BT.1702-3 isoluminant Y = {ISOLUMINANT_TARGET_Y.toFixed(2)} · red ratio &lt;={" "}
          {MAX_SAFE_RED_RATIO.toFixed(2)} · visual rate &lt;= 3.0 Hz
        </span>
      </div>

      <GeometryStatus error={error} withheld={withheld} loaded={!!state} />
      {state && modeColors && (
        <>
          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <canvas
              ref={canvasRef}
              width={128}
              height={128}
              aria-hidden="true"
              data-testid="sacred-geometry-canvas"
              data-backend={backend}
              data-isoluminant-y={String(modeColors.target_luminance_y)}
              data-max-red-ratio={String(modeColors.max_safe_red_ratio)}
              className="mx-auto aspect-square w-full max-w-sm [image-rendering:pixelated] rounded-lg border border-border"
            />
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
              <span>Renderer: {backend.toUpperCase()}</span>
              <span>
                Audible carriers:{" "}
                {modeColors.audible_signal.carriers_hz
                  .map((hz) => `${hz.toFixed(2)} Hz`)
                  .join(", ")}
                {modeColors.audible_signal.beat_hz !== null
                  ? ` (binaural beat ${modeColors.audible_signal.beat_hz.toFixed(2)} Hz)`
                  : ""}
              </span>
              <span>Visual modulation: {visualHz.toFixed(2)} Hz</span>
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Isoluminant swatches">
              {Object.entries(modeColors.isoluminant_colors).map(([role, hex]) => (
                <span
                  key={role}
                  className="inline-flex items-center gap-1.5 rounded border border-border px-2 py-1 text-xs"
                >
                  {role}: {hex}
                </span>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 rounded-xl border border-border bg-surface p-4">
            <label className="block">
              Mode
              <select
                className="mt-1 block min-h-11 w-full rounded border border-border p-2"
                value={state.mode}
                disabled={busy}
                onChange={(event) =>
                  void applyConfig(event.target.value as SacredMode, state.pattern)
                }
              >
                {SACRED_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {presetLabel(mode)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              Geometry pattern
              <select
                className="mt-1 block min-h-11 w-full rounded border border-border p-2"
                value={state.pattern}
                disabled={busy}
                onChange={(event) =>
                  void applyConfig(state.mode, event.target.value as SacredPattern)
                }
              >
                {SACRED_PATTERNS.map((pat) => (
                  <option key={pat} value={pat}>
                    {presetLabel(pat)}
                  </option>
                ))}
              </select>
            </label>

            <label className="block">
              Entrainment frequency (Hz)
              <input
                type="number"
                min={0.5}
                max={100}
                step={0.5}
                value={syncFreq}
                disabled={busy}
                onChange={(event) => setSyncFreq(Number(event.target.value))}
                className="mt-1 block min-h-11 w-full rounded border border-border p-2"
              />
            </label>
            <label className="block">
              Simulated coherence (0–1)
              <input
                type="number"
                min={0}
                max={1}
                step={0.05}
                value={coherence}
                disabled={busy}
                onChange={(event) => setCoherence(Number(event.target.value))}
                className="mt-1 block min-h-11 w-full rounded border border-border p-2"
              />
            </label>

            <div className="sm:col-span-2 flex flex-wrap gap-2">
              <button
                type="button"
                className="min-h-11 rounded border border-border px-4"
                disabled={busy}
                onClick={() => void runSync()}
              >
                Sync visual bounds
              </button>
              <button
                type="button"
                className="min-h-11 rounded border border-border px-4"
                disabled={busy}
                onClick={() => void handleSessionToggle()}
              >
                {state.is_active ? "Stop session" : "Start session"}
              </button>
              <button
                type="button"
                className="min-h-11 rounded border border-border px-4"
                disabled={busy}
                onClick={() => void handleRenderAudio()}
              >
                Render audible carrier WAV
              </button>
              <button
                type="button"
                className="min-h-11 rounded border border-border px-4"
                onClick={toggleLiveSocket}
              >
                {wsConnected ? "Disconnect live socket" : "Connect live socket"}
              </button>
            </div>
          </div>

          {audioUrl && (
            <div className="rounded-xl border border-border bg-surface p-4 space-y-2">
              <audio controls aria-label="Rendered audible carrier" src={audioUrl} className="w-full" />
              <button
                type="button"
                className="min-h-11 rounded border border-border px-3 text-sm"
                onClick={() => replaceAudioUrl(null)}
              >
                Clear rendered WAV
              </button>
            </div>
          )}

          <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
            <h2 className="text-lg font-medium">
              13-petal polar array ({state.active_petals.length}/13 active)
            </h2>
            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 13 }, (_, idx) => {
                const active = state.active_petals.includes(idx);
                return (
                  <button
                    key={idx}
                    type="button"
                    aria-pressed={active}
                    disabled={busy || state.pattern !== "thirteen_fold"}
                    onClick={() => void togglePetal(idx)}
                    className={`min-h-11 min-w-11 rounded-full border px-3 text-sm ${active ? "border-accent bg-accent/20 font-semibold" : "border-border text-muted"}`}
                  >
                    P{idx + 1}
                  </button>
                );
              })}
            </div>
            <p lang="en" translate="no" className="text-xs text-muted">{modeColors.non_clinical_boundary}</p>
          </div>
        </>
      )}
    </section>
  );
}

/** Announce loading and refused frames separately from the field. */
function GeometryStatus({ error, withheld, loaded }: { error: string | null; withheld: string | null; loaded: boolean }) {
  return (
    <>
      {withheld && <p role="alert">{withheld}</p>}
      {error && <p role="alert">{error}</p>}
      {!loaded && !error && <p role="status">Loading Sacred Geometry workspace…</p>}
    </>
  );
}
