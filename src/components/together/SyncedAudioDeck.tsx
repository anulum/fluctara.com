// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Synchronised protocol audio deck for /session/together
"use client";

import { failureText } from "@/lib/failure-text";
import { useEffect, useRef, useState } from "react";
import { api, streamSrc } from "@/lib/api";
import { sessionListeningClient, type PreparedAudio } from "@/lib/shared-audio-player";
import {
  formatTogetherClock,
  needsPlaybackSeek,
  type SynchronisedPhase,
} from "@/lib/together/clock";
import type { TogetherMessages } from "@/lib/together/messages";

/** Props driving the synchronised protocol `<audio>` deck in a collective room. */
export interface SyncedAudioDeckProps {
  /** Signed-in account owning the listening admission lease. */
  accountId: string;
  /** Room protocol identifier, or `null` when the room was opened without a protocol. */
  protocolId: string | null;
  /** Human-readable protocol title shown above the timeline. */
  protocolName: string;
  /** Protocol length in minutes requested from the stream renderer (minimum 1). */
  durationMinutes: number;
  /** Current synchronised room phase computed from the shared clock. */
  phase: SynchronisedPhase;
  /** Target playback position in milliseconds. */
  positionMs: number;
  /** Remaining countdown milliseconds before playback starts. */
  countdownMs: number;
  /** Filtered `serverMs - clientMs` clock offset in milliseconds. */
  offsetMs: number;
  /** Lowest observed round-trip latency in milliseconds, or `null` before calibration. */
  bestRttMs: number | null;
  /** Room playback intensity multiplier (0.5–1.5, default 1.0); bounded by listener volume. */
  intensity?: number;
  /** Whether the room WebSocket is currently connected; playback pauses whenever `false`. */
  connected?: boolean;
  /** Localised UI strings. */
  messages: TogetherMessages;
  /** Optional stream activator override for deterministic tests without network mocks. */
  activateStream?: (
    protocolId: string,
    durationS: number,
    signal: AbortSignal,
  ) => Promise<PreparedAudio>;
}

/**
 * Scale the listener's own volume by the room's intensity multiplier without ever exceeding
 * `1.0` or overriding local mute (`userVolume === 0`).
 *
 * @param userVolume Listener-chosen volume slider value in `[0, 1]`.
 * @param intensity Room playback intensity multiplier in `[0.5, 1.5]`.
 * @returns Effective `<audio>` element volume in `[0, 1]`.
 */
export function effectiveTogetherVolume(userVolume: number, intensity: number): number {
  if (userVolume <= 0) return 0;
  const clampedUser = Math.min(1, userVolume);
  const clampedIntensity = Number.isFinite(intensity) ? Math.min(1.5, Math.max(0.5, intensity)) : 1;
  return Math.min(1, clampedUser * clampedIntensity);
}

/**
 * Prepare and activate a protocol stream through the account's listening admission client.
 *
 * @param accountId Signed-in account identifier.
 * @param protocolId Protocol identifier from the catalogue.
 * @param durationS Stream duration in seconds.
 * @param signal Cancellation signal bound to component lifetime.
 * @returns Playable activated stream URL with `started` and `cancel` transitions.
 */
export async function defaultActivateTogetherStream(
  accountId: string,
  protocolId: string,
  durationS: number,
  signal: AbortSignal,
): Promise<PreparedAudio> {
  const token = await api.getStreamToken(protocolId, durationS, undefined, signal);
  signal.throwIfAborted();
  const preparedUrl = streamSrc(token.url);
  const intent = `together-${protocolId}-${Date.now()}`;
  const client = sessionListeningClient(accountId);
  return client.stream(intent, preparedUrl);
}

function settleBestEffort(task: Promise<void>): void {
  void task.catch(() => undefined);
}

/**
 * Render and synchronise protocol audio against the room's shared clock.
 *
 * Pre-loads the signed protocol stream while waiting or counting down, seeks cleanly
 * whenever drift exceeds the sync tolerance, pauses immediately when the host pauses
 * or ends the room, and offers a one-click audio-unlock button if the browser blocks
 * unprompted autoplay.
 *
 * @param props Room phase, synchronised position, protocol metadata and localised copy.
 * @returns The synchronised audio deck panel.
 */
export function SyncedAudioDeck({
  accountId,
  protocolId,
  protocolName,
  durationMinutes,
  phase,
  positionMs,
  countdownMs,
  offsetMs,
  bestRttMs,
  intensity = 1,
  connected = true,
  messages: m,
  activateStream,
}: SyncedAudioDeckProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const leaseRef = useRef<PreparedAudio | null>(null);
  const confirmedRef = useRef(false);
  const [loadedStream, setLoadedStream] = useState<{ protocolId: string; url: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsUnlock, setNeedsUnlock] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const ended = phase === "ended";
  const streamUrl = protocolId && loadedStream?.protocolId === protocolId ? loadedStream.url : null;

  useEffect(() => {
    audioRef.current!.volume = effectiveTogetherVolume(volume, intensity);
  }, [volume, intensity]);

  useEffect(() => {
    if (!protocolId || ended) {
      return;
    }
    const controller = new AbortController();
    const durationS = Math.max(60, Math.round(durationMinutes * 60));
    let active = true;
    confirmedRef.current = false;

    const loader = activateStream
      ? activateStream(protocolId, durationS, controller.signal)
      : defaultActivateTogetherStream(accountId, protocolId, durationS, controller.signal);

    const timer = window.setTimeout(() => {
      setPreparing(true);
      setError(null);
    }, 0);

    void loader
      .then((prepared) => {
        if (!active) {
          settleBestEffort(prepared.cancel());
          return;
        }
        leaseRef.current = prepared;
        setLoadedStream({ protocolId, url: prepared.src });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(failureText(cause, m.genericError));
      })
      .finally(() => {
        if (active) {
          setPreparing(false);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
      const lease = leaseRef.current;
      leaseRef.current = null;
      if (lease && !confirmedRef.current) {
        settleBestEffort(lease.cancel());
      }
    };
  }, [accountId, protocolId, durationMinutes, activateStream, m.genericError, ended]);

  const confirmStarted = () => {
    if (!confirmedRef.current && leaseRef.current) {
      confirmedRef.current = true;
      settleBestEffort(leaseRef.current.started());
    }
  };

  useEffect(() => {
    const audio = audioRef.current!;
    if (!streamUrl) {
      if (!audio.paused) {
        audio.pause();
      }
      return;
    }

    if (connected && phase === "playing") {
      if (needsPlaybackSeek(audio.currentTime, positionMs)) {
        audio.currentTime = positionMs / 1000;
      }
      if (audio.paused) {
        void Promise.resolve(audio.play())
          .then(() => {
            setNeedsUnlock(false);
            confirmStarted();
          })
          .catch(() => {
            setNeedsUnlock(true);
          });
      }
      return;
    }

    if (!audio.paused) {
      audio.pause();
    }
    if (phase === "countdown" && audio.currentTime !== 0) {
      audio.currentTime = 0;
    }
  }, [connected, phase, positionMs, streamUrl]);

  const handleUnlock = () => {
    const audio = audioRef.current!;
    audio.currentTime = positionMs / 1000;
    void Promise.resolve(audio.play())
      .then(() => {
        setNeedsUnlock(false);
        confirmStarted();
      })
      .catch(() => {
        setNeedsUnlock(true);
      });
  };

  const statusText =
    phase === "countdown"
      ? `${m.startingIn} ${formatTogetherClock(countdownMs)}`
      : phase === "playing"
        ? `${m.statusPlaying} · ${formatTogetherClock(positionMs)}`
        : phase === "paused"
          ? `${m.statusPaused} · ${formatTogetherClock(positionMs)}`
          : phase === "ended"
            ? `${m.statusEnded} · ${formatTogetherClock(positionMs)}`
            : m.statusWaiting;

  const syncSummary =
    bestRttMs !== null
      ? `${m.clockSyncLabel}: ${offsetMs >= 0 ? "+" : ""}${offsetMs} ms · RTT ${Math.round(bestRttMs)} ms`
      : `${m.clockSyncLabel}: …`;

  return (
    <section
      aria-label={m.audioHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            {m.audioHeading}
          </h3>
          <p className="mt-0.5 font-medium">{protocolName}</p>
        </div>
        <div className="text-right">
          <p role="status" aria-live="polite" className="font-mono text-sm">
            {statusText}
          </p>
          <p className="text-xs text-muted">{syncSummary}</p>
        </div>
      </div>

      {preparing && (
        <p role="status" className="text-xs text-muted">
          {m.preparingAudio}
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}

      {!connected && phase !== "ended" && (
        <p role="status" className="text-xs text-muted">
          {m.disconnectedAudioPaused}
        </p>
      )}

      {needsUnlock && connected && phase === "playing" && (
        <button
          type="button"
          onClick={handleUnlock}
          className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background"
        >
          {m.unlockAudioButton}
        </button>
      )}

      {streamUrl && connected && phase === "playing" && !needsUnlock && (
        <p className="text-xs text-muted">{m.audioSynced}</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
        <label className="flex items-center gap-3">
          <span>Volume</span>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={volume}
            onChange={(event) => setVolume(Number(event.target.value))}
            aria-label="Volume"
            className="w-40"
          />
          <span className="font-mono">{Math.round(volume * 100)}%</span>
        </label>
        {intensity !== 1 && (
          <span data-testid="together-room-intensity" className="font-mono">
            {m.roomIntensityLabel}: {intensity.toFixed(1)}×
          </span>
        )}
      </div>

      <audio
        ref={audioRef}
        src={streamUrl ?? undefined}
        preload="auto"
        data-testid="together-audio"
      />
    </section>
  );
}
