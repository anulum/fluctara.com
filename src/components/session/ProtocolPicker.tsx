// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol catalogue grid and its load-failure recovery.
"use client";

import type { Protocol } from "@/lib/api";
import { bandForBeat } from "@/lib/bands";
import { targetPhase } from "@/lib/session-projection";

/** Everything the protocol picker renders and reports back. */
export interface ProtocolPickerProps {
  protocols: Protocol[];
  loading: boolean;
  error: string | null;
  selectedId: string | null;
  onRetry: () => void;
  onSelect: (protocol: Protocol) => void;
}

/**
 * Render the protocol catalogue and the recovery path when it fails to load.
 *
 * The retry control appears only when the catalogue is genuinely empty, so a
 * playback error over an already-loaded catalogue does not invite a reload that
 * would discard it. Each card states the protocol's own target band, taken from
 * its longest phase rather than guessed from its category.
 *
 * @param props The catalogue, its load state and the two actions.
 * @returns The protocol picker.
 */
export function ProtocolPicker({
  protocols,
  loading,
  error,
  selectedId,
  onRetry,
  onSelect,
}: ProtocolPickerProps) {
  return (
    <>
      {error && (
        <div
          role="alert"
          className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400"
        >
          <span>{error}</span>
          {!loading && protocols.length === 0 && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-full border border-red-400/50 px-4 text-foreground hover:bg-red-500/10"
            >
              Retry protocols
            </button>
          )}
        </div>
      )}

      {loading ? (
        <p role="status" className="mt-8 text-muted">
          Loading protocols…
        </p>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {protocols.map((protocol) => {
            const target = targetPhase(protocol);
            const band = target ? bandForBeat(target.frequencies.beat_hz) : "—";
            const isActive = selectedId === protocol.id;
            return (
              <button
                key={protocol.id}
                onClick={() => onSelect(protocol)}
                aria-pressed={isActive}
                className={`group rounded-xl border p-5 text-left transition-colors ${
                  isActive
                    ? "border-accent bg-surface-2"
                    : "border-border bg-surface hover:border-accent/60 hover:bg-surface-2"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-medium">{protocol.name}</h3>
                  <span className="rounded-full bg-accent/15 px-2 py-0.5 text-xs text-accent">
                    {band}
                  </span>
                </div>
                <p className="mt-2 text-xs uppercase tracking-wide text-muted">
                  {protocol.category.replace(/_/g, " ")} · {protocol.phases.length} phases ·{" "}
                  {protocol.total_duration_minutes} min · {protocol.difficulty}
                </p>
                {target && (
                  <p className="mt-3 font-mono text-xs text-muted">
                    {target.frequencies.beat_hz} Hz beat · {target.frequencies.carrier_hz} Hz
                    carrier
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}
    </>
  );
}
