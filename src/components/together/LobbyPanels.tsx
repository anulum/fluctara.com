// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Lobby panels: host a room, join by code, invitations, and friends' rooms
"use client";

import { useState, type FormEvent } from "react";
import type { Protocol } from "@/lib/api";
import type { PastRoomSummary } from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { PastRoomsPanel } from "./PastRoomsPanel";

/** Visibility policy when opening a collective listening room. */
export type RoomVisibility = "invite" | "friends";

/** Minimum room capacity permitted on REST and WebSocket. */
export const MIN_ROOM_CAPACITY = 2;

/** Maximum room capacity permitted on REST and WebSocket. */
export const MAX_ROOM_CAPACITY = 10;

/** Pending room invitation received from a confirmed friend. */
export interface RoomInvitationSummary {
  /** Target room identifier. */
  readonly roomId: string;
  /** Account identifier of the host who sent the invitation. */
  readonly hostUserId: string;
  /** Protocol selected for the room, or `null` when unset. */
  readonly protocolId: string | null;
  /** Current lifecycle status of the room. */
  readonly status: string;
}

/** Friends-visible room listed without roster or join code. */
export interface FriendRoomSummary {
  /** Target room identifier. */
  readonly roomId: string;
  /** Account identifier of the hosting friend. */
  readonly hostUserId: string;
  /** Protocol selected for the room, or `null` when unset. */
  readonly protocolId: string | null;
  /** Current lifecycle status (`waiting` or `active`). */
  readonly status: string;
  /** Open seats remaining before capacity is reached. */
  readonly seatsLeft: number;
}

/** Form values submitted when hosting a new collective room. */
export interface CreateRoomInput {
  /** Selected protocol identifier, or `null` when none is available. */
  readonly protocolId: string | null;
  /** Maximum room capacity in `[2, 10]`. */
  readonly maxParticipants: number;
  /** Visibility (`invite` or `friends`). */
  readonly visibility: RoomVisibility;
  /** Host's display name in the room. */
  readonly displayName: string;
}

/** Props for the collective listening lobby panels. */
export interface LobbyPanelsProps {
  /** Default display name pre-filled from the signed-in account. */
  defaultDisplayName: string;
  /** Loaded protocol catalogue for the room selector. */
  protocols: readonly Protocol[];
  /** True while the protocol catalogue is loading. */
  loadingProtocols: boolean;
  /** Pending invitations addressed to the signed-in account. */
  invitations: readonly RoomInvitationSummary[];
  /** Open `friends`-visibility rooms hosted by confirmed friends. */
  friendRooms: readonly FriendRoomSummary[];
  /** True while creating or joining a room. */
  busy: boolean;
  /** Host a new room. */
  onCreate: (input: CreateRoomInput) => void;
  /** Join a room using a six-character join code (case-insensitive). */
  onJoinByCode: (code: string, displayName: string) => void;
  /** Join a room by identifier (via invitation or friends' room). */
  onJoinById: (roomId: string, displayName: string) => void;
  /** Explicitly refresh invitations, friends' rooms and history. */
  onRefresh: () => void;
  /** Signed-in account identifier for past room host/member actions. */
  accountId?: string;
  /** Ended collective rooms the signed-in user hosted or sat in. */
  pastRooms?: readonly PastRoomSummary[];
  /** Delete an ended room whole (host only). */
  onDeletePastRoom?: (roomId: string) => void;
  /** Remove the signed-in member's own seat from an ended room. */
  onRemovePastSeat?: (roomId: string) => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
}

function protocolTitle(protocolId: string | null, protocols: readonly Protocol[]): string {
  if (!protocolId) return "—";
  return protocols.find((item) => item.id === protocolId)?.name ?? protocolId;
}

/**
 * Render the collective lobby: create room, join by code, pending invitations,
 * and friends' open rooms.
 *
 * @param props Catalogue, invitations, friends' open rooms and submission handlers.
 * @returns The lobby grid.
 */
export function LobbyPanels({
  defaultDisplayName,
  protocols,
  loadingProtocols,
  invitations,
  friendRooms,
  busy,
  onCreate,
  onJoinByCode,
  onJoinById,
  onRefresh,
  accountId,
  pastRooms = [],
  onDeletePastRoom,
  onRemovePastSeat,
  messages: m,
}: LobbyPanelsProps) {
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [protocolId, setProtocolId] = useState("");
  const [maxParticipants, setMaxParticipants] = useState(MAX_ROOM_CAPACITY);
  const [visibility, setVisibility] = useState<RoomVisibility>("invite");
  const [joinCode, setJoinCode] = useState("");

  const effectiveProtocolId = protocolId || protocols[0]?.id || null;
  const resolvedName = displayName.trim() || defaultDisplayName;

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const clampedCapacity = Math.min(
      MAX_ROOM_CAPACITY,
      Math.max(MIN_ROOM_CAPACITY, Math.round(maxParticipants)),
    );
    onCreate({
      protocolId: effectiveProtocolId,
      maxParticipants: clampedCapacity,
      visibility,
      displayName: resolvedName,
    });
  };

  const handleJoinCode = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = joinCode.trim();
    if (!trimmed) return;
    onJoinByCode(trimmed, resolvedName);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-surface p-4">
        <label className="flex flex-col gap-1 text-xs text-muted">
          <span>{m.displayNameLabel}</span>
          <input
            type="text"
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            aria-label={m.displayNameLabel}
            maxLength={48}
            className="min-h-11 max-w-sm rounded-lg border border-border bg-background px-3 text-sm text-foreground"
          />
        </label>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section
          aria-label={m.createHeading}
          className="rounded-xl border border-border bg-surface p-5 space-y-4"
        >
          <h2 className="text-lg font-semibold">{m.createHeading}</h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{m.protocolLabel}</span>
              <select
                value={effectiveProtocolId ?? ""}
                onChange={(event) => setProtocolId(event.target.value)}
                aria-label={m.protocolLabel}
                disabled={loadingProtocols || protocols.length === 0}
                className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
              >
                {loadingProtocols ? (
                  <option value="">{m.loadingProtocols}</option>
                ) : (
                  protocols.map((protocol) => (
                    <option key={protocol.id} value={protocol.id}>
                      {protocol.name} ({protocol.total_duration_minutes} min)
                    </option>
                  ))
                )}
              </select>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-xs text-muted">
                <span>{m.capacityLabel}</span>
                <input
                  type="number"
                  min={MIN_ROOM_CAPACITY}
                  max={MAX_ROOM_CAPACITY}
                  value={maxParticipants}
                  onChange={(event) => setMaxParticipants(Number(event.target.value))}
                  aria-label={m.capacityLabel}
                  className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                />
              </label>

              <label className="flex flex-col gap-1 text-xs text-muted">
                <span>{m.visibilityLabel}</span>
                <select
                  value={visibility}
                  onChange={(event) => setVisibility(event.target.value as RoomVisibility)}
                  aria-label={m.visibilityLabel}
                  className="min-h-11 rounded-lg border border-border bg-background px-3 text-sm text-foreground"
                >
                  <option value="invite">{m.visibilityInvite}</option>
                  <option value="friends">{m.visibilityFriends}</option>
                </select>
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="min-h-11 rounded-lg bg-accent px-5 text-sm font-medium text-background disabled:opacity-50"
            >
              {busy ? m.creatingButton : m.createButton}
            </button>
          </form>
        </section>

        <section
          aria-label={m.joinByCodeHeading}
          className="rounded-xl border border-border bg-surface p-5 space-y-4"
        >
          <h2 className="text-lg font-semibold">{m.joinByCodeHeading}</h2>
          <form onSubmit={handleJoinCode} className="space-y-4">
            <label className="flex flex-col gap-1 text-xs text-muted">
              <span>{m.joinCodeLabel}</span>
              <input
                type="text"
                value={joinCode}
                onChange={(event) => setJoinCode(event.target.value)}
                placeholder={m.joinCodePlaceholder}
                aria-label={m.joinCodeLabel}
                maxLength={12}
                className="min-h-11 rounded-lg border border-border bg-background px-3 font-mono text-base uppercase tracking-widest text-foreground"
              />
            </label>
            <button
              type="submit"
              disabled={busy || joinCode.trim().length === 0}
              className="min-h-11 rounded-lg border border-border px-5 text-sm font-medium hover:border-accent disabled:opacity-50"
            >
              {m.joinButton}
            </button>
          </form>
        </section>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          onClick={onRefresh}
          className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent disabled:opacity-50"
        >
          {m.refreshLobby}
        </button>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <section
          aria-label={m.invitationsHeading}
          className="rounded-xl border border-border bg-surface p-5 space-y-3"
        >
          <h2 className="text-lg font-semibold">{m.invitationsHeading}</h2>
          {invitations.length === 0 ? (
            <p className="text-sm text-muted">{m.noInvitations}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {invitations.map((invite) => (
                <li
                  key={invite.roomId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3"
                >
                  <div>
                    <p className="font-medium">{protocolTitle(invite.protocolId, protocols)}</p>
                    <p className="text-xs text-muted">
                      {invite.hostUserId} · {invite.status}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onJoinById(invite.roomId, resolvedName)}
                    className="min-h-11 rounded-lg bg-accent px-4 text-sm font-medium text-background disabled:opacity-50"
                  >
                    {m.joinInvitationButton}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section
          aria-label={m.friendsRoomsHeading}
          className="rounded-xl border border-border bg-surface p-5 space-y-3"
        >
          <h2 className="text-lg font-semibold">{m.friendsRoomsHeading}</h2>
          {friendRooms.length === 0 ? (
            <p className="text-sm text-muted">{m.noFriendsRooms}</p>
          ) : (
            <ul className="space-y-2 text-sm">
              {friendRooms.map((room) => (
                <li
                  key={room.roomId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 p-3"
                >
                  <div>
                    <p className="font-medium">{protocolTitle(room.protocolId, protocols)}</p>
                    <p className="text-xs text-muted">
                      {room.hostUserId} · {room.seatsLeft} {m.seatsLeftLabel}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onJoinById(room.roomId, resolvedName)}
                    className="min-h-11 rounded-lg border border-border px-4 text-sm font-medium hover:border-accent disabled:opacity-50"
                  >
                    {m.joinButton}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {accountId && onDeletePastRoom && onRemovePastSeat && (
        <PastRoomsPanel
          accountId={accountId}
          pastRooms={pastRooms}
          protocols={protocols}
          busy={busy}
          onDeleteRoom={onDeletePastRoom}
          onRemoveSeat={onRemovePastSeat}
          messages={m}
        />
      )}
    </div>
  );
}
