// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Host-only live room protocol and intensity adaptation panel
"use client";

import { useState, type FormEvent } from "react";
import type { Protocol } from "@/lib/api";
import type { AdaptRoomInput } from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { DEFAULT_LEAD_SECONDS, MAX_LEAD_SECONDS, MIN_LEAD_SECONDS } from "./HostRoomControls";

/** Minimum host-selectable playback intensity multiplier. */
export const MIN_ROOM_INTENSITY = 0.5;

/** Maximum host-selectable playback intensity multiplier. */
export const MAX_ROOM_INTENSITY = 1.5;

/** Props for the host-only room adaptation card (active or paused rooms only). */
export interface HostAdaptCardProps {
  /** Room's current protocol identifier, or `null` when unset. */
  currentProtocolId: string | null;
  /** Room's current intensity multiplier in `[0.5, 1.5]`. */
  currentIntensity: number;
  /** Loaded protocol catalogue available for live switching. */
  protocols: readonly Protocol[];
  /** True while a room action is in flight. */
  busy: boolean;
  /** Submit a protocol and/or intensity adaptation to the room. */
  onAdapt: (input: AdaptRoomInput) => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

/**
 * Render host-only controls to adapt a running or paused room's protocol or playback
 * intensity (`0.5`–`1.5`).
 *
 * Sends only the changed fields so intensity-only adjustments keep playback continuous,
 * while protocol switches supply `leadSeconds` (2–30 s) for a synchronised restart.
 *
 * @param props Current room protocol/intensity, catalogue, busy flag and submit handler.
 * @returns The host adaptation card.
 */
export function HostAdaptCard({
  currentProtocolId,
  currentIntensity,
  protocols,
  busy,
  onAdapt,
  messages: m,
}: HostAdaptCardProps) {
  const [draftProtocolId, setDraftProtocolId] = useState<string | null>(null);
  const [draftIntensity, setDraftIntensity] = useState<number | null>(null);
  const [leadSeconds, setLeadSeconds] = useState(DEFAULT_LEAD_SECONDS);

  const selectedProtocolId = draftProtocolId ?? currentProtocolId ?? "";
  const selectedIntensity = draftIntensity ?? currentIntensity;
  const protocolChanged = selectedProtocolId.length > 0 && selectedProtocolId !== currentProtocolId;
  const intensityChanged = Math.abs(selectedIntensity - currentIntensity) >= 0.001;
  const hasChange = protocolChanged || intensityChanged;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasChange) return;
    const clampedLead = Math.min(
      MAX_LEAD_SECONDS,
      Math.max(MIN_LEAD_SECONDS, Math.round(leadSeconds)),
    );
    const payload: AdaptRoomInput = {
      ...(protocolChanged ? { protocolId: selectedProtocolId, leadSeconds: clampedLead } : {}),
      ...(intensityChanged ? { intensity: selectedIntensity } : {}),
    };
    onAdapt(payload);
    setDraftProtocolId(null);
    setDraftIntensity(null);
  };

  return (
    <section
      aria-label={m.adaptHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-3"
    >
      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {m.adaptHeading}
        </h3>
        <p className="mt-1 text-xs text-muted">{m.adaptHint}</p>
      </div>

      <form noValidate onSubmit={handleSubmit} className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {protocols.length > 0 && (
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{m.adaptProtocolLabel}</span>
              <select
                value={selectedProtocolId}
                onChange={(event) => setDraftProtocolId(event.target.value)}
                aria-label={m.adaptProtocolLabel}
                className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              >
                {protocols.map((protocol) => (
                  <option key={protocol.id} value={protocol.id}>
                    {protocol.name} ({protocol.total_duration_minutes} min)
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="flex flex-col gap-1 text-xs text-muted">
            <span>
              {m.adaptIntensityLabel}:{" "}
              <span data-testid="adapt-intensity-value" className="font-mono text-foreground">
                {selectedIntensity.toFixed(1)}×
              </span>
            </span>
            <input
              type="range"
              min={MIN_ROOM_INTENSITY}
              max={MAX_ROOM_INTENSITY}
              step={0.1}
              value={selectedIntensity}
              onChange={(event) => setDraftIntensity(Number(event.target.value))}
              aria-label={m.adaptIntensityLabel}
              className="min-h-11 w-full"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          {protocolChanged && (
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{m.leadSecondsLabel}</span>
              <input
                type="number"
                min={MIN_LEAD_SECONDS}
                max={MAX_LEAD_SECONDS}
                value={leadSeconds}
                onChange={(event) => setLeadSeconds(Number(event.target.value))}
                aria-label={m.leadSecondsLabel}
                className="min-h-11 w-24 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
          )}

          <button
            type="submit"
            disabled={busy || !hasChange}
            className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-background disabled:opacity-50"
          >
            {m.adaptApplyButton}
          </button>
        </div>
      </form>
    </section>
  );
}
