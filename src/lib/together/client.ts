// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated REST client for /session/together (presence and timing only)
import type {
  FriendRoomSummary,
  RoomInvitationSummary,
} from "@/components/together/LobbyPanels";
import type { RoomMemberItem } from "@/components/together/ParticipantsCard";
import type { ActiveRoomSnapshot } from "@/components/together/RoomView";
import { authenticatedJson } from "../api";
import { sessionEpoch } from "../session-transition";
import { parseTimestampMs, type TogetherRoomStatus } from "./clock";

/** Combined lobby payload loaded when entering or refreshing `/session/together`. */
export interface TogetherLobbyData {
  /** Pending invitations addressed to the signed-in user (no codes, no rosters). */
  readonly invitations: readonly RoomInvitationSummary[];
  /** Open `friends`-visibility rooms hosted by confirmed friends (no codes, no rosters). */
  readonly friendRooms: readonly FriendRoomSummary[];
  /** Confirmed friend account identifiers available for room invitations. */
  readonly friends: readonly string[];
}

const VALID_STATUSES = new Set<TogetherRoomStatus>(["waiting", "active", "paused", "ended"]);

function refuse(detail = "Invalid collective session response"): never {
  throw new Error(detail);
}

function asObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) refuse();
  return value as Record<string, unknown>;
}

function asString(value: unknown): string {
  if (typeof value !== "string") refuse();
  return value;
}

function asNullableString(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return asString(value);
}

function asNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) refuse();
  return value;
}

function asStatus(value: unknown): TogetherRoomStatus {
  const raw = asString(value);
  if (!VALID_STATUSES.has(raw as TogetherRoomStatus)) refuse();
  return raw as TogetherRoomStatus;
}

function parseInvitation(value: unknown): RoomInvitationSummary {
  const row = asObject(value);
  return {
    roomId: asString(row.room_id),
    hostUserId: asString(row.host_user_id),
    protocolId: asNullableString(row.protocol_id),
    status: asString(row.status),
  };
}

function parseFriendRoom(value: unknown): FriendRoomSummary {
  const row = asObject(value);
  return {
    roomId: asString(row.room_id),
    hostUserId: asString(row.host_user_id),
    protocolId: asNullableString(row.protocol_id),
    status: asString(row.status),
    seatsLeft: asNonNegativeInt(row.seats_left),
  };
}

function parseParticipant(value: unknown): RoomMemberItem {
  const row = asObject(value);
  return {
    userId: asString(row.user_id),
    displayName: asString(row.display_name),
  };
}

function parseRoomSnapshot(value: unknown): ActiveRoomSnapshot {
  const row = asObject(value);
  if (typeof row.error === "string") {
    throw new Error(row.error);
  }
  const participantsRaw = row.participants;
  if (!Array.isArray(participantsRaw)) refuse();
  return {
    roomId: asString(row.room_id),
    hostUserId: asString(row.host_user_id),
    protocolId: asNullableString(row.protocol_id),
    maxParticipants: asNonNegativeInt(row.max_participants),
    joinCode: asNullableString(row.join_code),
    timeline: {
      status: asStatus(row.status),
      startsAtMs: parseTimestampMs(asNullableString(row.started_at)),
      pausedAtMs: parseTimestampMs(asNullableString(row.paused_at)),
      endedAtMs: parseTimestampMs(asNullableString(row.ended_at)),
      pausedMs: asNonNegativeInt(row.paused_ms ?? 0),
    },
    participants: participantsRaw.map(parseParticipant),
    endedReason: null,
  };
}

/**
 * Load pending room invitations, friends' open rooms and confirmed friends in parallel.
 *
 * Enforces one 15-second timeout and rejects stale responses if the signed-in account
 * changes while requests are in flight.
 *
 * @param signal Caller cancellation signal bound to the mounted account lifetime.
 * @returns Validated lobby listings and confirmed friend ids.
 */
export async function loadTogetherLobby(signal: AbortSignal): Promise<TogetherLobbyData> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const [invRaw, friendRoomsRaw, friendsRaw] = await Promise.all([
    authenticatedJson<unknown>("/api/v1/sessions/group/rooms/invitations", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/sessions/group/rooms/friends", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/gamification/friends", { signal: bounded }),
  ]);
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while loading lobby");

  const invObj = asObject(invRaw);
  const roomsObj = asObject(friendRoomsRaw);
  const friendsObj = asObject(friendsRaw);
  if (
    !Array.isArray(invObj.invitations) ||
    !Array.isArray(roomsObj.rooms) ||
    !Array.isArray(friendsObj.friends)
  ) {
    refuse();
  }

  return {
    invitations: invObj.invitations.map(parseInvitation),
    friendRooms: roomsObj.rooms.map(parseFriendRoom),
    friends: friendsObj.friends.map(asString),
  };
}

/**
 * Read the caller's presence-only view of an active room (`GET /api/v1/sessions/group/rooms/{id}`).
 *
 * Intentionally discards any biometric fields (`evs_score`, `share`) so the listening
 * room surfaces only presence, schedule timing and host-only join code.
 *
 * @param roomId Room identifier.
 * @param signal Caller cancellation signal.
 * @returns Validated room snapshot without biometric fields.
 */
export async function fetchRoomSnapshot(
  roomId: string,
  signal: AbortSignal,
): Promise<ActiveRoomSnapshot> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}`,
    { signal: bounded },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while reading room");
  return parseRoomSnapshot(raw);
}

/**
 * Invite a confirmed friend into a room hosted by the signed-in user.
 *
 * @param roomId Room identifier.
 * @param friendId Confirmed friend's account identifier.
 * @param signal Caller cancellation signal.
 * @returns `true` when the server recorded the invitation, `false` when refused.
 */
export async function inviteFriendToRoom(
  roomId: string,
  friendId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/invite`,
    {
      method: "POST",
      body: JSON.stringify({ friend_id: friendId }),
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while inviting friend");
  const obj = asObject(raw);
  return obj.invited === true;
}

/**
 * Give up the signed-in caller's seat over REST when the `/ws/group` socket is unavailable.
 *
 * Returns `true` when the server removed the seat (`{"left": true}`) or explicitly confirmed
 * the caller holds no seat (`{"error": "Room not found"}`), and `false` otherwise.
 *
 * @param roomId Room identifier.
 * @param signal Caller cancellation signal.
 * @returns `true` once the server confirms no seat remains; `false` on an unrecognised reply.
 */
export async function leaveRoomOverRest(
  roomId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = AbortSignal.any([signal, AbortSignal.timeout(15_000)]);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/leave`,
    {
      method: "POST",
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while leaving room");
  const obj = asObject(raw);
  return obj.left === true || obj.error === "Room not found";
}
