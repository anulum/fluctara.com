// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Past collective sessions list with member seat removal and host deletion
"use client";

import { useEffect, useState, type FocusEvent } from "react";
import type { Protocol } from "@/lib/api";
import type { PastRoomSummary } from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { CONFIRM_RESET_MS } from "./HostRoomControls";
import { formatSyncBand } from "./ResponseSharingCard";

/** Props for the ended collective rooms history card rendered in the lobby. */
export interface PastRoomsPanelProps {
  /** Signed-in account identifier used to distinguish hosted rooms from seated rooms. */
  accountId: string;
  /** Ended rooms returned by `GET /api/v1/sessions/group/history`, newest first. */
  pastRooms: readonly PastRoomSummary[];
  /** Loaded protocol catalogue used to resolve human-readable protocol names. */
  protocols: readonly Protocol[];
  /** True while a room mutation is in flight. */
  busy: boolean;
  /** Delete an ended room whole (host only). */
  onDeleteRoom: (roomId: string) => void;
  /** Remove the signed-in participant's own seat from an ended room. */
  onRemoveSeat: (roomId: string) => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

function protocolTitle(protocolId: string | null, protocols: readonly Protocol[]): string {
  if (!protocolId) return "—";
  return protocols.find((item) => item.id === protocolId)?.name ?? protocolId;
}

function formatIsoDate(iso: string | null): string {
  if (!iso) return "";
  return iso.slice(0, 16).replace("T", " ");
}

/**
 * Render the caller's ended collective listening rooms (newest first) with live released
 * room bands, the caller's own seat values only, member seat removal, and host deletion.
 *
 * @param props Account identifier, past room summaries, catalogue, handlers and copy.
 * @returns The past collective sessions panel.
 */
export function PastRoomsPanel({
  accountId,
  pastRooms,
  protocols,
  busy,
  onDeleteRoom,
  onRemoveSeat,
  messages: m,
}: PastRoomsPanelProps) {
  const [confirmingRoomId, setConfirmingRoomId] = useState<string | null>(null);

  useEffect(() => {
    if (!confirmingRoomId) return;
    const timer = window.setTimeout(() => setConfirmingRoomId(null), CONFIRM_RESET_MS);
    return () => window.clearTimeout(timer);
  }, [confirmingRoomId]);

  const handleConfirmBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setConfirmingRoomId(null);
    }
  };

  return (
    <section
      aria-label={m.pastRoomsHeading}
      className="rounded-xl border border-border bg-surface p-5 space-y-3"
    >
      <div>
        <h2 className="text-lg font-semibold">{m.pastRoomsHeading}</h2>
        <p className="mt-1 text-xs text-muted">{m.pastRoomsHint}</p>
      </div>

      {pastRooms.length === 0 ? (
        <p className="text-sm text-muted">{m.noPastRooms}</p>
      ) : (
        <ul className="space-y-3 text-sm">
          {pastRooms.map((room) => {
            const isHost = room.hostUserId === accountId;
            const seat = room.seat;
            const dateStamp = formatIsoDate(room.endedAt ?? room.createdAt);
            return (
              <li
                key={room.roomId}
                className="rounded-lg border border-border/60 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {protocolTitle(room.protocolId, protocols)}{" "}
                      {isHost && (
                        <span className="ml-1 rounded bg-background px-1.5 py-0.5 text-xs text-muted">
                          {m.hostBadge}
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-muted">
                      {room.members} {m.membersCountLabel}
                      {dateStamp ? ` · ${dateStamp}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {!isHost && seat !== null && (
                      confirmingRoomId === room.roomId ? (
                        <div className="flex flex-wrap items-center gap-2" onBlur={handleConfirmBlur}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmingRoomId(null);
                              onRemoveSeat(room.roomId);
                            }}
                            className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {m.removeSeatConfirmButton}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmingRoomId(null)}
                            className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium text-muted hover:border-accent hover:text-foreground disabled:opacity-50"
                          >
                            {m.cancelActionButton}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmingRoomId(room.roomId)}
                          className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium text-muted hover:border-accent hover:text-foreground disabled:opacity-50"
                        >
                          {m.removeSeatButton}
                        </button>
                      )
                    )}
                    {isHost && (
                      confirmingRoomId === room.roomId ? (
                        <div className="flex flex-wrap items-center gap-2" onBlur={handleConfirmBlur}>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setConfirmingRoomId(null);
                              onDeleteRoom(room.roomId);
                            }}
                            className="min-h-9 rounded-lg bg-red-600 px-3 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                          >
                            {m.deleteRoomConfirmButton}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmingRoomId(null)}
                            className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium text-muted hover:border-accent hover:text-foreground disabled:opacity-50"
                          >
                            {m.cancelActionButton}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmingRoomId(room.roomId)}
                          className="min-h-9 rounded-lg border border-red-500/40 px-3 text-xs font-medium text-red-400 hover:border-red-400 disabled:opacity-50"
                        >
                          {m.deleteRoomButton}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 text-xs text-muted">
                  <span>
                    {m.roomBandLabel}:{" "}
                    <span className="font-mono text-foreground">
                      {room.groupAvg !== null ? `${Math.round(room.groupAvg)} / 100` : "—"}
                    </span>
                  </span>
                  <span>
                    {m.roomSyncBandLabel}:{" "}
                    <span className="font-mono text-foreground">
                      {formatSyncBand(room.groupSync)}
                    </span>
                  </span>
                  <span>
                    {m.roomCalmBandLabel}:{" "}
                    <span className="font-mono text-foreground">
                      {room.groupCalm !== null ? `${room.groupCalm.toFixed(1)} / 5` : "—"}
                    </span>
                  </span>
                  <span>
                    {m.roomAlertBandLabel}:{" "}
                    <span className="font-mono text-foreground">
                      {room.groupAlert !== null ? `${room.groupAlert.toFixed(1)} / 5` : "—"}
                    </span>
                  </span>
                </div>

                {seat && (
                  <div className="rounded bg-background/60 px-2.5 py-1.5 text-xs text-muted space-y-1">
                    <p>
                      <span className="font-medium text-foreground">{m.yourSeatLabel}:</span>{" "}
                      {m.evsScoreBadge}{" "}
                      <span className="font-mono text-foreground">
                        {typeof seat.evsScore === "number" ? Math.round(seat.evsScore) : "—"}
                      </span>{" "}
                      · {m.calmShortLabel}{" "}
                      <span className="font-mono text-foreground">
                        {typeof seat.calm === "number" ? `${seat.calm}/5` : "—"}
                      </span>{" "}
                      · {m.alertShortLabel}{" "}
                      <span className="font-mono text-foreground">
                        {typeof seat.alert === "number" ? `${seat.alert}/5` : "—"}
                      </span>
                    </p>
                    {seat.note && <p>{seat.note}</p>}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
