// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Host-only consent-scoped room responses overview panel
"use client";

import type { HostRoomResponsesSnapshot } from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { formatSyncBand } from "./ResponseSharingCard";

/** Props for the host-only room responses overview card. */
export interface HostResponsesPanelProps {
  /** Latest validated snapshot from `GET /api/v1/sessions/group/rooms/{id}/responses`. */
  snapshot: HostRoomResponsesSnapshot | null;
  /** True while a responses refresh request is in flight. */
  loading: boolean;
  /** Caller-safe error notice if the latest refresh failed, or `null`. */
  error: string | null;
  /** Trigger a fresh server read (which also releases any due bands). */
  onRefresh: () => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

function formatEvsBand(value: number | null): string {
  return value !== null ? `${Math.round(value)} / 100` : "—";
}

function formatHalfBand(value: number | null): string {
  return value !== null ? `${value.toFixed(1)} / 5` : "—";
}

/**
 * Render the host-only view of participant responses permitted by each member's sharing scope
 * alongside the host's released room bands (`group_avg`, `group_calm`, `group_alert`).
 *
 * @param props Latest host responses snapshot, loading/error state, refresh callback and copy.
 * @returns The host responses panel section.
 */
export function HostResponsesPanel({
  snapshot,
  loading,
  error,
  onRefresh,
  messages: m,
}: HostResponsesPanelProps) {
  const participants = snapshot?.participants ?? [];

  return (
    <section
      aria-label={m.hostResponsesHeading}
      className="rounded-xl border border-border bg-surface p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-muted">
          {m.hostResponsesHeading}
        </h3>
        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium hover:border-accent disabled:opacity-50"
        >
          {loading ? m.hostResponsesRefreshing : m.hostResponsesRefresh}
        </button>
      </div>

      <p lang="en" translate="no" className="text-xs text-muted">{m.hostResponsesHint}</p>

      {error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-2.5 text-xs text-red-400">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-4 rounded-lg border border-border/60 bg-background px-3 py-2 text-xs text-muted">
        <span>
          {m.roomBandLabel}:{" "}
          <span data-testid="host-responses-evs-band" className="font-mono font-semibold text-foreground">
            {formatEvsBand(snapshot?.groupAvg ?? null)}
          </span>
        </span>
        <span>
          {m.roomSyncBandLabel}:{" "}
          <span data-testid="host-responses-sync-band" className="font-mono font-semibold text-foreground">
            {formatSyncBand(snapshot?.groupSync ?? null)}
          </span>
        </span>
        <span>
          {m.roomCalmBandLabel}:{" "}
          <span data-testid="host-responses-calm-band" className="font-mono font-semibold text-foreground">
            {formatHalfBand(snapshot?.groupCalm ?? null)}
          </span>
        </span>
        <span>
          {m.roomAlertBandLabel}:{" "}
          <span data-testid="host-responses-alert-band" className="font-mono font-semibold text-foreground">
            {formatHalfBand(snapshot?.groupAlert ?? null)}
          </span>
        </span>
      </div>

      {participants.length === 0 ? (
        <p className="text-sm text-muted">{m.hostResponsesEmpty}</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {participants.map((member) => (
            <li
              key={member.userId}
              className="rounded-lg border border-border/60 px-3 py-2 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{member.displayName}</span>
                <span className="flex flex-wrap gap-2 font-mono text-xs text-muted">
                  <span>
                    {m.evsScoreBadge}:{" "}
                    <span className="text-foreground">
                      {typeof member.evsScore === "number" ? Math.round(member.evsScore) : "—"}
                    </span>
                  </span>
                  <span>
                    {m.calmShortLabel}:{" "}
                    <span className="text-foreground">
                      {typeof member.calm === "number" ? `${member.calm}/5` : "—"}
                    </span>
                  </span>
                  <span>
                    {m.alertShortLabel}:{" "}
                    <span className="text-foreground">
                      {typeof member.alert === "number" ? `${member.alert}/5` : "—"}
                    </span>
                  </span>
                </span>
              </div>
              {member.note && (
                <p className="text-xs text-muted">
                  <span className="font-medium text-foreground">{m.hostResponsesNoteLabel}:</span>{" "}
                  {member.note}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
