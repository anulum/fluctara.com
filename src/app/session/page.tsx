// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session screen: protocol picker + multi-phase session player.
// Frequencies come from the backend protocol catalogue (no per-category guess);
// audio is the engine's full multi-phase render scaled to the chosen length.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, streamSrc, type Protocol, type ProtocolPhase } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { AppHeader } from "@/components/AppHeader";
import { AudioPlayer } from "@/components/AudioPlayer";
import { QUALITY_PRESETS, type Quality } from "@/lib/generators";

/** Fixed (time-compressed) session lengths in minutes; "full" = natural length. */
const SESSION_LENGTHS = [2, 5, 10] as const;
const DEFAULT_LENGTH = 5;

type SessionLength = number | "full";

/** Resolve the chosen length to actual minutes for a given protocol. */
function sessionMinutes(protocol: Protocol, length: SessionLength): number {
  return length === "full" ? protocol.total_duration_minutes : length;
}

/** The phase that best represents a protocol's intent: its longest phase. */
function targetPhase(p: Protocol): ProtocolPhase | null {
  if (p.phases.length === 0) return null;
  return p.phases.reduce((a, b) =>
    b.duration_minutes > a.duration_minutes ? b : a,
  );
}

/** Per-phase length once the protocol is scaled into the chosen session length. */
function scaledPhaseMinutes(
  phase: ProtocolPhase,
  protocol: Protocol,
  sessionMinutes: number,
): number {
  if (protocol.total_duration_minutes <= 0) return 0;
  return (phase.duration_minutes / protocol.total_duration_minutes) * sessionMinutes;
}

function fmtMinutes(m: number): string {
  if (m < 1) return `${Math.round(m * 60)} s`;
  return `${m % 1 === 0 ? m : m.toFixed(1)} min`;
}

/** Format a number of seconds as m:ss for the playback clock. */
export function fmtClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Index of the phase playing at `elapsedSeconds` for a protocol scaled into
 * `sessionMinutes`. Phases run back to back; the result is clamped to the last
 * phase once playback passes the final boundary. Returns -1 for a protocol with
 * no phases.
 */
export function activePhaseIndex(
  protocol: Protocol,
  sessionMinutes: number,
  elapsedSeconds: number,
): number {
  if (protocol.phases.length === 0) return -1;
  let boundary = 0;
  for (let i = 0; i < protocol.phases.length; i += 1) {
    boundary += scaledPhaseMinutes(protocol.phases[i], protocol, sessionMinutes) * 60;
    if (elapsedSeconds < boundary) return i;
  }
  return protocol.phases.length - 1;
}

export default function SessionPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [loadingProtocols, setLoadingProtocols] = useState(true);
  const [selected, setSelected] = useState<Protocol | null>(null);
  const [lengthMin, setLengthMin] = useState<SessionLength>(DEFAULT_LENGTH);
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [src, setSrc] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const requestIdRef = useRef(0);
  const requestAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  useEffect(() => () => requestAbortRef.current?.abort(), []);

  const loadProtocols = useCallback(() => {
    api
      .protocols()
      .then((r) =>
        setProtocols(
          [...r.protocols].sort((a, b) => b.popularity_score - a.popularity_score),
        ),
      )
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingProtocols(false));
  }, []);

  useEffect(() => {
    if (!user) return;
    loadProtocols();
  }, [user, loadProtocols]);

  const retryProtocols = () => {
    setLoadingProtocols(true);
    setError(null);
    loadProtocols();
  };

  /**
   * Request a fresh signed stream for `p` at the chosen length and hand it to
   * the shared player. The previous stream stays mounted until the new URL
   * arrives, so swapping protocols never flashes an empty player.
   */
  const loadSession = async (p: Protocol, minutes: number) => {
    requestAbortRef.current?.abort();
    const controller = new AbortController();
    requestAbortRef.current = controller;
    const requestId = ++requestIdRef.current;
    setError(null);
    setElapsed(0);
    setGenerating(true);
    try {
      const { url } = await api.getStreamToken(p.id, minutes * 60, {
        sample_rate: quality.sample_rate,
        bit_depth: quality.bit_depth,
      }, controller.signal);
      if (requestId !== requestIdRef.current) return;
      setSrc(streamSrc(url));
    } catch (e) {
      if (requestId === requestIdRef.current) {
        setError(e instanceof Error ? e.message : "Playback failed");
      }
    } finally {
      if (requestId === requestIdRef.current) {
        requestAbortRef.current = null;
        setGenerating(false);
      }
    }
  };

  const cancelGeneration = () => {
    requestIdRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    setGenerating(false);
    setSrc(null);
    setElapsed(0);
  };

  const selectAndPlay = (p: Protocol) => {
    setSelected(p);
    void loadSession(p, sessionMinutes(p, lengthMin));
  };

  if (!hydrated || !user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const resolvedMinutes = selected ? sessionMinutes(selected, lengthMin) : 0;
  const totalSeconds = resolvedMinutes * 60;
  const activeIdx =
    selected && src ? activePhaseIndex(selected, resolvedMinutes, elapsed) : -1;
  const activePhase =
    selected && activeIdx >= 0 ? selected.phases[activeIdx] : null;

  return (
    <div className="flex-1">
      <AppHeader />

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold">Entrainment protocols</h1>
            <p className="mt-1 text-sm text-muted">
              Each protocol is rendered by the engine from its own per-phase
              carrier and beat frequencies.
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted">
              <span id="session-length-label">Session length</span>
              <span
                role="group"
                aria-labelledby="session-length-label"
                className="flex max-w-full flex-wrap overflow-hidden rounded-lg border border-border"
              >
                {SESSION_LENGTHS.map((m) => (
                  <button
                    key={m}
                    onClick={() => setLengthMin(m)}
                    aria-pressed={lengthMin === m}
                    className={`min-h-11 px-3 py-1.5 text-sm transition-colors ${
                      lengthMin === m
                        ? "bg-accent text-white"
                        : "bg-surface text-muted hover:text-foreground"
                    }`}
                  >
                    {m} min
                  </button>
                ))}
                <button
                  onClick={() => setLengthMin("full")}
                  aria-pressed={lengthMin === "full"}
                  className={`min-h-11 px-3 py-1.5 text-sm transition-colors ${
                    lengthMin === "full"
                      ? "bg-accent text-white"
                      : "bg-surface text-muted hover:text-foreground"
                  }`}
                >
                  Full
                </button>
              </span>
            </div>
            <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 text-sm text-muted">
              <label htmlFor="quality-select">Quality</label>
              <select
                id="quality-select"
                value={quality.label}
                onChange={(e) =>
                  setQuality(
                    QUALITY_PRESETS.find((q) => q.label === e.target.value) ??
                      QUALITY_PRESETS[0],
                  )
                }
                className="min-h-11 min-w-0 max-w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground"
              >
                {QUALITY_PRESETS.map((q) => (
                  <option key={q.label} value={q.label}>
                    {q.label} · {(q.sample_rate / 1000).toFixed(1)} kHz /{" "}
                    {q.bit_depth}-bit
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            <span>{error}</span>
            {!loadingProtocols && protocols.length === 0 && (
              <button
                type="button"
                onClick={retryProtocols}
                className="min-h-11 rounded-full border border-red-400/50 px-4 text-foreground hover:bg-red-500/10"
              >
                Retry protocols
              </button>
            )}
          </div>
        )}

        {loadingProtocols ? (
          <p role="status" className="mt-8 text-muted">Loading protocols…</p>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {protocols.map((p) => {
              const tp = targetPhase(p);
              const band = tp ? bandForBeat(tp.frequencies.beat_hz) : "—";
              const isActive = selected?.id === p.id;
              return (
                <button
                  key={p.id}
                  onClick={() => selectAndPlay(p)}
                  aria-pressed={isActive}
                  className={`group rounded-xl border p-5 text-left transition-colors ${
                    isActive
                      ? "border-accent bg-surface-2"
                      : "border-border bg-surface hover:border-accent/60 hover:bg-surface-2"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <h3 className="font-medium">{p.name}</h3>
                    <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                      {band}
                    </span>
                  </div>
                  <p className="mt-2 text-xs uppercase tracking-wide text-muted">
                    {p.category.replace(/_/g, " ")} · {p.phases.length} phases ·{" "}
                    {p.total_duration_minutes} min · {p.difficulty}
                  </p>
                  {tp && (
                    <p className="mt-3 font-mono text-xs text-muted">
                      {tp.frequencies.beat_hz} Hz beat · {tp.frequencies.carrier_hz} Hz
                      carrier
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {selected && (
          <section className="mt-10">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
              {selected.name} · phase plan
            </h3>
            <ol className="mt-3 divide-y divide-border overflow-hidden rounded-xl border border-border">
              {selected.phases.map((phase, i) => (
                <li
                  key={`${phase.name}-${i}`}
                  aria-current={i === activeIdx ? "step" : undefined}
                  className={`flex flex-wrap items-center gap-4 px-4 py-3 transition-colors ${
                    i === activeIdx ? "bg-surface-2" : "bg-surface"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`font-mono text-xs ${
                      i === activeIdx ? "text-accent" : "text-muted"
                    }`}
                  >
                    {i === activeIdx ? "▶" : i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{phase.name}</p>
                    <p className="truncate text-xs text-muted">{phase.description}</p>
                  </div>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {bandForBeat(phase.frequencies.beat_hz)}
                  </span>
                  <div className="w-auto text-right font-mono text-xs text-muted sm:w-28">
                    {phase.frequencies.beat_hz} / {phase.frequencies.carrier_hz} Hz
                  </div>
                  <div className="w-auto text-right text-xs text-muted sm:w-16">
                    {fmtMinutes(scaledPhaseMinutes(phase, selected, resolvedMinutes))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}

        {selected && (
          <section className="mt-10">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Now playing
                </h3>
                <p className="mt-1 truncate font-medium">{selected.name}</p>
                <p aria-live="polite" className="truncate text-xs text-muted">
                  {generating
                    ? "Preparing session…"
                    : activePhase
                      ? `${activePhase.name} · ${fmtClock(elapsed)} / ${fmtClock(totalSeconds)}`
                      : `${resolvedMinutes} min · ${selected.phases.length} phases`}
                </p>
              </div>
              <div className="flex flex-wrap gap-4 text-right sm:gap-8">
                {activePhase ? (
                  <>
                    <div>
                      <p className="font-mono text-lg">{activePhase.frequencies.beat_hz}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Beat Hz</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">{activePhase.frequencies.carrier_hz}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Carrier Hz</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">
                        {bandForBeat(activePhase.frequencies.beat_hz)}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Band</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div>
                      <p className="font-mono text-lg">{selected.phases.length}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Phases</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg">{resolvedMinutes}</p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Minutes</p>
                    </div>
                    <div>
                      <p className="font-mono text-lg capitalize">
                        {selected.category.replace(/_/g, " ")}
                      </p>
                      <p className="text-[10px] uppercase tracking-wide text-muted">Category</p>
                    </div>
                  </>
                )}
              </div>
            </div>

            {generating && (
              <button
                type="button"
                onClick={cancelGeneration}
                className="mt-4 min-h-11 rounded-full border border-border px-5 text-sm font-medium text-muted hover:border-accent hover:text-foreground"
              >
                Cancel preparation
              </button>
            )}

            {src && (
              <div className="mt-4">
                <AudioPlayer
                  key={src}
                  src={src}
                  autoPlay
                  onTimeUpdate={setElapsed}
                  onEnded={() => setElapsed(totalSeconds)}
                />
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
