// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Independent no-device playback of one selected protocol.
"use client";

import type { Protocol, ProtocolPhase } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { fmtClock } from "@/lib/session-projection";
import type { ListeningClient } from "@/lib/listening-client";
import { AudioPlayer } from "@/components/AudioPlayer";

/** Everything the now-playing panel renders and reports back. */
export interface NowPlayingProps {
  protocol: Protocol;
  /** Minutes the protocol is scaled into for this session. */
  resolvedMinutes: number;
  /** Phase currently playing, or null before playback reaches one. */
  activePhase: ProtocolPhase | null;
  elapsed: number;
  generating: boolean;
  src: string | null;
  /** Account the player is bound to, so a sign-in change remounts it. */
  accountId: string;
  listening: ListeningClient;
  onCancel: () => void;
  onTimeUpdate: (seconds: number) => void;
  onEnded: () => void;
}

/**
 * Render the currently selected protocol and its independent local player.
 *
 * While a stream is being prepared the panel says so and offers a cancel, so a
 * slow render is never mistaken for playback. Once a phase is playing the beat,
 * carrier and band shown are that phase's own, not the protocol's summary.
 *
 * @param props The selected protocol, its playback state and the local callbacks.
 * @returns The now-playing panel.
 */
export function NowPlaying({
  protocol,
  resolvedMinutes,
  activePhase,
  elapsed,
  generating,
  src,
  accountId,
  listening,
  onCancel,
  onTimeUpdate,
  onEnded,
}: NowPlayingProps) {
  const totalSeconds = resolvedMinutes * 60;
  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
            Now playing
          </h3>
          <p className="mt-1 truncate font-medium">{protocol.name}</p>
          <p aria-live="polite" className="truncate text-xs text-muted">
            {generating
              ? "Preparing session…"
              : activePhase
                ? `${activePhase.name} · ${fmtClock(elapsed)} / ${fmtClock(totalSeconds)}`
                : `${resolvedMinutes} min · ${protocol.phases.length} phases`}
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
                <p className="font-mono text-lg">{protocol.phases.length}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted">Phases</p>
              </div>
              <div>
                <p className="font-mono text-lg">{resolvedMinutes}</p>
                <p className="text-[10px] uppercase tracking-wide text-muted">Minutes</p>
              </div>
              <div>
                <p className="font-mono text-lg capitalize">
                  {protocol.category.replace(/_/g, " ")}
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
          onClick={onCancel}
          className="mt-4 min-h-11 rounded-full border border-border px-5 text-sm font-medium text-muted hover:border-accent hover:text-foreground"
        >
          Cancel preparation
        </button>
      )}

      {src && (
        <div className="mt-4">
          <AudioPlayer
            key={`${accountId}:${src}`}
            src={src}
            prepareSource={(intent) => listening.stream(intent, src)}
            autoPlay
            mediaTitle={protocol.name}
            onTimeUpdate={onTimeUpdate}
            onEnded={onEnded}
          />
        </div>
      )}
    </section>
  );
}
