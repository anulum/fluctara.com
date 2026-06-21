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

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { api, streamSrc, type Protocol, type ProtocolPhase } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";

/** Fixed (time-compressed) session lengths in minutes; "full" = natural length. */
const SESSION_LENGTHS = [2, 5, 10] as const;
const DEFAULT_LENGTH = 5;

type SessionLength = number | "full";

/** Render-quality presets (the backend honours 44.1–192 kHz, 16/24/32-bit). */
const QUALITY_PRESETS = [
  { label: "Standard", sample_rate: 44100, bit_depth: 16 },
  { label: "High", sample_rate: 48000, bit_depth: 24 },
  { label: "Studio", sample_rate: 96000, bit_depth: 24 },
  { label: "Max", sample_rate: 192000, bit_depth: 32 },
] as const;

type Quality = (typeof QUALITY_PRESETS)[number];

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
  const { user, logout } = useAuth();
  const router = useRouter();
  const [protocols, setProtocols] = useState<Protocol[]>([]);
  const [loadingProtocols, setLoadingProtocols] = useState(true);
  const [selected, setSelected] = useState<Protocol | null>(null);
  const [lengthMin, setLengthMin] = useState<SessionLength>(DEFAULT_LENGTH);
  const [quality, setQuality] = useState<Quality>(QUALITY_PRESETS[0]);
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!user) router.replace("/login");
  }, [user, router]);

  useEffect(() => {
    if (!user) return;
    api
      .protocols()
      .then((r) =>
        setProtocols(
          [...r.protocols].sort((a, b) => b.popularity_score - a.popularity_score),
        ),
      )
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingProtocols(false));
  }, [user]);

  const stop = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    setPlaying(false);
    setElapsed(0);
  };

  const generateAndPlay = async (p: Protocol, minutes: number) => {
    setError(null);
    stop();
    setGenerating(true);
    try {
      const { url } = await api.getStreamToken(p.id, minutes * 60, {
        sample_rate: quality.sample_rate,
        bit_depth: quality.bit_depth,
      });
      const audio = new Audio(streamSrc(url));
      audio.ontimeupdate = () => setElapsed(audio.currentTime);
      audio.onended = () => {
        setPlaying(false);
        setElapsed(minutes * 60);
      };
      audioRef.current = audio;
      await audio.play();
      setPlaying(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Playback failed");
    } finally {
      setGenerating(false);
    }
  };

  const selectAndPlay = (p: Protocol) => {
    setSelected(p);
    void generateAndPlay(p, sessionMinutes(p, lengthMin));
  };

  useEffect(() => () => stop(), []);

  if (!user) {
    return (
      <div className="flex-1 flex items-center justify-center text-muted">Loading…</div>
    );
  }

  const resolvedMinutes = selected ? sessionMinutes(selected, lengthMin) : 0;
  const totalSeconds = resolvedMinutes * 60;
  const activeIdx =
    selected && playing ? activePhaseIndex(selected, resolvedMinutes, elapsed) : -1;
  const activePhase =
    selected && activeIdx >= 0 ? selected.phases[activeIdx] : null;
  const progress = totalSeconds > 0 ? Math.min(1, elapsed / totalSeconds) : 0;

  return (
    <div className="flex-1">
      <header className="flex items-center justify-between border-b border-border px-6 py-4">
        <span className="text-lg font-semibold tracking-tight bg-gradient-to-r from-accent to-accent-2 bg-clip-text text-transparent">
          Fluctara
        </span>
        <div className="flex items-center gap-4 text-sm text-muted">
          <span>{user.display_name}</span>
          <button onClick={logout} className="hover:text-foreground transition-colors">
            Sign out
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8 pb-44">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold">Entrainment protocols</h2>
            <p className="mt-1 text-sm text-muted">
              Each protocol is rendered by the engine from its own per-phase
              carrier and beat frequencies.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2 text-sm text-muted">
            <span id="session-length-label">Session length</span>
            <span
              role="group"
              aria-labelledby="session-length-label"
              className="flex overflow-hidden rounded-lg border border-border"
            >
              {SESSION_LENGTHS.map((m) => (
                <button
                  key={m}
                  onClick={() => setLengthMin(m)}
                  aria-pressed={lengthMin === m}
                  className={`px-3 py-1.5 text-sm transition-colors ${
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
                className={`px-3 py-1.5 text-sm transition-colors ${
                  lengthMin === "full"
                    ? "bg-accent text-white"
                    : "bg-surface text-muted hover:text-foreground"
                }`}
              >
                Full
              </button>
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted">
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
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-foreground"
            >
              {QUALITY_PRESETS.map((q) => (
                <option key={q.label} value={q.label}>
                  {q.label} · {(q.sample_rate / 1000).toFixed(1)} kHz / {q.bit_depth}-bit
                </option>
              ))}
            </select>
          </div>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400">
            {error}
          </p>
        )}

        {loadingProtocols ? (
          <p className="mt-8 text-muted">Loading protocols…</p>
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
                  className={`flex items-center gap-4 px-4 py-3 transition-colors ${
                    i === activeIdx ? "bg-surface-2" : "bg-surface"
                  }`}
                >
                  <span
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
                  <div className="w-28 text-right font-mono text-xs text-muted">
                    {phase.frequencies.beat_hz} / {phase.frequencies.carrier_hz} Hz
                  </div>
                  <div className="w-16 text-right text-xs text-muted">
                    {fmtMinutes(scaledPhaseMinutes(phase, selected, resolvedMinutes))}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        )}
      </main>

      {selected && (
        <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface/95 backdrop-blur">
          <div
            className="h-0.5 bg-gradient-to-r from-accent to-accent-2 transition-[width] duration-200"
            style={{ width: `${progress * 100}%` }}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={totalSeconds}
            aria-valuenow={Math.floor(elapsed)}
          />
          <div className="mx-auto flex max-w-5xl items-center gap-6 px-6 py-4">
            <button
              onClick={() => {
                if (playing) stop();
                else void generateAndPlay(selected, resolvedMinutes);
              }}
              disabled={generating}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-r from-accent to-accent-2 text-white disabled:opacity-50"
              aria-label={playing ? "Stop" : "Play"}
            >
              {generating ? "…" : playing ? "■" : "▶"}
            </button>
            <div className="min-w-0">
              <p className="truncate font-medium">{selected.name}</p>
              <p className="truncate text-xs text-muted">
                {generating
                  ? "Rendering session from engine…"
                  : activePhase
                    ? `${activePhase.name} · ${fmtClock(elapsed)} / ${fmtClock(totalSeconds)}`
                    : playing
                      ? `Playing · ${resolvedMinutes} min · ${selected.phases.length} phases`
                      : "Ready"}
              </p>
            </div>
            <div className="ml-auto flex gap-8 text-right">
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
        </div>
      )}
    </div>
  );
}
