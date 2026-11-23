// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cookie-authenticated /ws/group URL builder and presence-only frame parser
import { API_BASE } from "../config";
import type { TogetherRoomStatus } from "./clock";
import type { RoomMemberItem } from "@/components/together/ParticipantsCard";

/** Server timing fields attached to room start, join, status and pause frames. */
export interface ServerTimingFields {
  /** Server epoch milliseconds at frame creation, or `null` when absent. */
  readonly serverMs: number | null;
  /** Server epoch milliseconds when playback begins, or `null` before start. */
  readonly startsAtMs: number | null;
  /** Server epoch milliseconds when paused, or `null` when not paused. */
  readonly pausedAtMs: number | null;
  /** Milliseconds remaining until `startsAtMs`, or `null` before start. */
  readonly countdownMs: number | null;
  /** Playback position in milliseconds, or `null` before start. */
  readonly positionMs: number | null;
  /** Accumulated paused duration in milliseconds excluding any active pause. */
  readonly pausedMs: number;
}

/** Server reply to a `ping` clock-sync probe. */
export interface TogetherPongFrame {
  /** Frame discriminator. */
  readonly type: "pong";
  /** Echoed client send timestamp, or `null` if invalid. */
  readonly t0: number | null;
  /** Server epoch milliseconds at reply time. */
  readonly serverMs: number;
}

/** Confirmation sent to the host after opening a room over `/ws/group`. */
export interface TogetherRoomCreatedFrame {
  /** Frame discriminator. */
  readonly type: "room_created";
  /** Assigned room identifier. */
  readonly roomId: string;
  /** Selected protocol identifier, or `null` when unset. */
  readonly protocolId: string | null;
  /** Room capacity (2–10). */
  readonly maxParticipants: number;
  /** Host-only six-character join code, or `null` when absent. */
  readonly joinCode: string | null;
}

/** Confirmation sent to a member joining a room over `/ws/group`. */
export interface TogetherJoinedFrame {
  /** Frame discriminator. */
  readonly type: "joined";
  /** Joined room identifier. */
  readonly roomId: string;
  /** Current room lifecycle state when reported on join, else `null`. */
  readonly status: TogetherRoomStatus | null;
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Full listening-room status snapshot (presence and timing only). */
export interface TogetherRoomStatusFrame {
  /** Frame discriminator. */
  readonly type: "room_status";
  /** Room identifier. */
  readonly roomId: string;
  /** Current lifecycle state. */
  readonly status: TogetherRoomStatus;
  /** Seated room participants (ids and display names only). */
  readonly participants: readonly RoomMemberItem[];
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Broadcast emitted when the host schedules a synchronised session start. */
export interface TogetherSessionStartedFrame {
  /** Frame discriminator. */
  readonly type: "session_started";
  /** Room identifier. */
  readonly roomId: string;
  /** Room protocol identifier, or `null` when unset. */
  readonly protocolId: string | null;
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Broadcast emitted when the host pauses the session. */
export interface TogetherSessionPausedFrame {
  /** Frame discriminator. */
  readonly type: "session_paused";
  /** Room identifier. */
  readonly roomId: string;
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Broadcast emitted when the host resumes a paused session. */
export interface TogetherSessionResumedFrame {
  /** Frame discriminator. */
  readonly type: "session_resumed";
  /** Room identifier. */
  readonly roomId: string;
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Broadcast emitted when the host ends the room or leaves an open room. */
export interface TogetherSessionEndedFrame {
  /** Frame discriminator. */
  readonly type: "session_ended";
  /** Room identifier. */
  readonly roomId: string;
  /** Optional end reason such as `"host_left"`. */
  readonly reason: string | null;
}

/** Broadcast emitted when another member joins the room. */
export interface TogetherParticipantJoinedFrame {
  /** Frame discriminator. */
  readonly type: "participant_joined";
  /** Account identifier of the joining participant. */
  readonly userId: string;
  /** Display name chosen by the joining participant. */
  readonly displayName: string;
}

/** Broadcast emitted when a member leaves or disconnects from the room. */
export interface TogetherParticipantLeftFrame {
  /** Frame discriminator. */
  readonly type: "participant_left";
  /** Account identifier of the departing participant. */
  readonly userId: string;
  /** True when the member explicitly left and freed their seat; false for presence disconnect. */
  readonly left: boolean;
}

/** Confirmation sent to the caller after leaving a room. */
export interface TogetherLeftFrame {
  /** Frame discriminator. */
  readonly type: "left";
  /** Room identifier that the caller left. */
  readonly roomId: string;
}

/** Room chat message broadcast to members. */
export interface TogetherChatFrame {
  /** Frame discriminator. */
  readonly type: "chat";
  /** Sender account identifier. */
  readonly userId: string;
  /** Plain-text message body. */
  readonly text: string;
}

/** Caller-safe error returned over `/ws/group`. */
export interface TogetherErrorFrame {
  /** Frame discriminator. */
  readonly type: "error";
  /** Authored error explanation. */
  readonly msg: string;
}

/** Strict union of presence, timing and chat JSON frames received from `/ws/group`. */
export type TogetherServerFrame =
  | TogetherPongFrame
  | TogetherRoomCreatedFrame
  | TogetherJoinedFrame
  | TogetherRoomStatusFrame
  | TogetherSessionStartedFrame
  | TogetherSessionPausedFrame
  | TogetherSessionResumedFrame
  | TogetherSessionEndedFrame
  | TogetherParticipantJoinedFrame
  | TogetherParticipantLeftFrame
  | TogetherLeftFrame
  | TogetherChatFrame
  | TogetherErrorFrame;

const ROOM_STATUSES = new Set<TogetherRoomStatus>(["waiting", "active", "paused", "ended"]);

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asStatus(value: unknown): TogetherRoomStatus | null {
  return typeof value === "string" && ROOM_STATUSES.has(value as TogetherRoomStatus)
    ? (value as TogetherRoomStatus)
    : null;
}

/**
 * Parse timing fields carried on `session_started`, `joined`, `room_status` and pause frames.
 *
 * @param row Parsed JSON object received from `/ws/group`.
 * @returns Validated timing snapshot with non-finite values normalised to `null` or `0`.
 */
export function parseServerTiming(row: Record<string, unknown>): ServerTimingFields {
  const pausedRaw = asFiniteNumber(row.paused_ms);
  return {
    serverMs: asFiniteNumber(row.server_ms),
    startsAtMs: asFiniteNumber(row.starts_at_ms),
    pausedAtMs: asFiniteNumber(row.paused_at_ms),
    countdownMs: asFiniteNumber(row.countdown_ms),
    positionMs: asFiniteNumber(row.position_ms),
    pausedMs: pausedRaw !== null && pausedRaw >= 0 ? Math.floor(pausedRaw) : 0,
  };
}

function parseParticipants(value: unknown): RoomMemberItem[] | null {
  if (!Array.isArray(value)) return null;
  const members: RoomMemberItem[] = [];
  for (const item of value) {
    const row = asRecord(item);
    if (!row) return null;
    const userId = asString(row.user_id);
    const displayName = asString(row.display_name);
    if (!userId || displayName === null) return null;
    members.push({ userId, displayName });
  }
  return members;
}

/**
 * Build the cookie-authenticated WebSocket URL for `/ws/group`.
 *
 * Same-origin upgrades carry the httpOnly access cookie automatically, so no
 * bearer token is ever placed in the query string.
 *
 * @param baseOverride Optional HTTP(S) origin override; defaults to `API_BASE` or `window.location.origin`.
 * @returns `ws://` or `wss://` endpoint URL for `/ws/group`.
 */
export function togetherWsUrl(baseOverride?: string): string {
  const base = baseOverride ?? (API_BASE || window.location.origin);
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/ws/group`;
}

/**
 * Validate and parse one JSON message received from `/ws/group` for listening rooms.
 *
 * Returns `null` for malformed payloads or biometric frames (`evs_update`,
 * `group_update`, `share_set`), ensuring listening rooms never surface body metrics.
 *
 * @param raw Deserialised JSON value from `MessageEvent.data`.
 * @returns Typed listening-room server frame, or `null` when ignored or invalid.
 */
export function parseTogetherServerFrame(raw: unknown): TogetherServerFrame | null {
  const row = asRecord(raw);
  if (!row) return null;
  const type = asString(row.type);

  if (type === "pong") {
    const serverMs = asFiniteNumber(row.server_ms);
    if (serverMs === null) return null;
    return { type: "pong", t0: asFiniteNumber(row.t0), serverMs };
  }

  if (type === "room_created") {
    const roomId = asString(row.room_id);
    const maxParticipants = asFiniteNumber(row.max_participants);
    if (!roomId || maxParticipants === null) return null;
    return {
      type: "room_created",
      roomId,
      protocolId: asString(row.protocol_id),
      maxParticipants: Math.floor(maxParticipants),
      joinCode: asString(row.join_code),
    };
  }

  if (type === "joined") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return {
      type: "joined",
      roomId,
      status: asStatus(row.status),
      timing: parseServerTiming(row),
    };
  }

  if (type === "room_status") {
    const roomId = asString(row.room_id);
    const status = asStatus(row.status);
    const participants = parseParticipants(row.participants);
    if (!roomId || !status || !participants) return null;
    return {
      type: "room_status",
      roomId,
      status,
      participants,
      timing: parseServerTiming(row),
    };
  }

  if (type === "session_started") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return {
      type: "session_started",
      roomId,
      protocolId: asString(row.protocol_id),
      timing: parseServerTiming(row),
    };
  }

  if (type === "session_paused" || type === "session_resumed") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return { type, roomId, timing: parseServerTiming(row) };
  }

  if (type === "session_ended") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return { type: "session_ended", roomId, reason: asString(row.reason) };
  }

  if (type === "participant_joined") {
    const userId = asString(row.user_id);
    const displayName = asString(row.display_name);
    if (!userId || displayName === null) return null;
    return { type: "participant_joined", userId, displayName };
  }

  if (type === "participant_left") {
    const userId = asString(row.user_id);
    if (!userId) return null;
    return { type: "participant_left", userId, left: row.left === true };
  }

  if (type === "left") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return { type: "left", roomId };
  }

  if (type === "chat") {
    const userId = asString(row.user_id);
    const text = asString(row.text);
    if (!userId || text === null) return null;
    return { type: "chat", userId, text };
  }

  if (type === "error") {
    const msg = asString(row.msg);
    if (!msg) return null;
    return { type: "error", msg };
  }

  return null;
}
