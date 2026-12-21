// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cookie-authenticated /ws/group URL builder and frame parser
import { API_BASE } from "../config";
import { socketRefusedForChoice } from "../privacy-choice";
import type { TogetherRoomStatus } from "./clock";
import type { RoomMemberItem } from "@/components/together/ParticipantsCard";
import { SHARE_SCOPES, type ShareScope } from "./share-scope";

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
  /** Room protocol identifier when reported on join, else `null`. */
  readonly protocolId: string | null;
  /** Room playback intensity multiplier (0.5–1.5), or `null` when absent. */
  readonly intensity: number | null;
  /** Synchronised clock timing snapshot. */
  readonly timing: ServerTimingFields;
}

/** Full listening-room status snapshot including server-scoped responses and released bands. */
export interface TogetherRoomStatusFrame {
  /** Frame discriminator. */
  readonly type: "room_status";
  /** Room identifier. */
  readonly roomId: string;
  /** Current lifecycle state. */
  readonly status: TogetherRoomStatus;
  /** Room protocol identifier when reported, else `null`. */
  readonly protocolId: string | null;
  /** Room playback intensity multiplier (0.5–1.5), or `null` when absent. */
  readonly intensity: number | null;
  /** Seated room participants with any scores, feelings or notes permitted for this viewer. */
  readonly participants: readonly RoomMemberItem[];
  /** Viewer's own EVS sharing scope from their roster row, or `null` if absent. */
  readonly myShare: ShareScope | null;
  /** Viewer's own self-report sharing scope from their roster row, or `null` if absent. */
  readonly mySelfReportShare: ShareScope | null;
  /** Released 5-point room EVS band visible to this viewer, or `null` when withheld. */
  readonly groupAvg: number | null;
  /** Released 0.1-point room synchrony band (−1 to 1) visible to this viewer, or `null`. */
  readonly groupSync: number | null;
  /** Released 0.5-point room calm band visible to this viewer, or `null` when withheld. */
  readonly groupCalm: number | null;
  /** Released 0.5-point room alert band visible to this viewer, or `null` when withheld. */
  readonly groupAlert: number | null;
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

/** Broadcast emitted when the host adapts a running or paused room's protocol or intensity. */
export interface TogetherSessionAdaptedFrame {
  /** Frame discriminator. */
  readonly type: "session_adapted";
  /** Room identifier. */
  readonly roomId: string;
  /** Current room lifecycle state (`active` or `paused`). */
  readonly status: TogetherRoomStatus;
  /** Updated room protocol identifier, or `null` when unset. */
  readonly protocolId: string | null;
  /** Updated playback intensity multiplier in `[0.5, 1.5]`. */
  readonly intensity: number;
  /** Fresh synchronised clock timing snapshot. */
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
  /** Final released 5-point room EVS band visible to this viewer, or `null`. */
  readonly groupAvg: number | null;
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

/** Broadcast emitted when the host deletes a waiting or ended room. */
export interface TogetherRoomDeletedFrame {
  /** Frame discriminator. */
  readonly type: "room_deleted";
  /** Room identifier that was deleted. */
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

/** Confirmation sent to the caller after changing their EVS sharing scope. */
export interface TogetherShareSetFrame {
  /** Frame discriminator. */
  readonly type: "share_set";
  /** Active EVS sharing scope stored on the server. */
  readonly share: ShareScope;
}

/** EVS score update delivered to the sender and participants permitted by their scope. */
export interface TogetherEvsUpdateFrame {
  /** Frame discriminator. */
  readonly type: "evs_update";
  /** Account identifier of the participant who posted the score. */
  readonly userId: string;
  /** Participant's EVS score on the 0–100 scale. */
  readonly evsScore: number;
  /** Released 5-point room EVS band visible to this viewer, or `null` when withheld. */
  readonly groupAvg: number | null;
}

/** Room-wide band update delivered when a sharer's score meets a newly released band. */
export interface TogetherGroupUpdateFrame {
  /** Frame discriminator. */
  readonly type: "group_update";
  /** Released 5-point room EVS band visible to this viewer, or `null` when withheld. */
  readonly groupAvg: number | null;
}

/** Room-wide synchrony band update delivered when a sharer's score announces a new band. */
export interface TogetherGroupSyncFrame {
  /** Frame discriminator. */
  readonly type: "group_sync";
  /** Released 0.1-point room synchrony band (−1 to 1) visible to this viewer, or `null`. */
  readonly groupSync: number | null;
}

/** Confirmation sent to the caller after changing their self-report sharing scope. */
export interface TogetherSelfReportShareSetFrame {
  /** Frame discriminator. */
  readonly type: "self_report_share_set";
  /** Active self-report sharing scope stored on the server. */
  readonly share: ShareScope;
}

/** Calm/alert self-report update delivered to the sender and viewers permitted by scope. */
export interface TogetherFeelingUpdateFrame {
  /** Frame discriminator. */
  readonly type: "feeling_update";
  /** Account identifier of the participant who reported. */
  readonly userId: string;
  /** Self-reported calm rating (1–5), or `null`. */
  readonly calm: number | null;
  /** Self-reported alert rating (1–5), or `null`. */
  readonly alert: number | null;
  /** Released 0.5-point room calm band visible to this viewer, or `null`. */
  readonly groupCalm: number | null;
  /** Released 0.5-point room alert band visible to this viewer, or `null`. */
  readonly groupAlert: number | null;
}

/** Room-wide feeling band update delivered when a sharer's report announces a new band. */
export interface TogetherGroupFeelingFrame {
  /** Frame discriminator. */
  readonly type: "group_feeling";
  /** Released 0.5-point room calm band visible to this viewer, or `null`. */
  readonly groupCalm: number | null;
  /** Released 0.5-point room alert band visible to this viewer, or `null`. */
  readonly groupAlert: number | null;
}

/** Structured refusal emitted when biometric consent (`PUR-BIOMETRIC`) is not granted. */
export interface TogetherBiometricChoiceRequiredFrame {
  /** Frame discriminator. */
  readonly type: "biometric_choice_required";
}

/** Caller-safe error returned over `/ws/group`. */
export interface TogetherErrorFrame {
  /** Frame discriminator. */
  readonly type: "error";
  /** Authored error explanation. */
  readonly msg: string;
}

/** Strict union of JSON frames received from `/ws/group`. */
export type TogetherServerFrame =
  | TogetherPongFrame
  | TogetherRoomCreatedFrame
  | TogetherJoinedFrame
  | TogetherRoomStatusFrame
  | TogetherSessionStartedFrame
  | TogetherSessionPausedFrame
  | TogetherSessionResumedFrame
  | TogetherSessionAdaptedFrame
  | TogetherSessionEndedFrame
  | TogetherParticipantJoinedFrame
  | TogetherParticipantLeftFrame
  | TogetherLeftFrame
  | TogetherRoomDeletedFrame
  | TogetherChatFrame
  | TogetherShareSetFrame
  | TogetherEvsUpdateFrame
  | TogetherGroupUpdateFrame
  | TogetherGroupSyncFrame
  | TogetherSelfReportShareSetFrame
  | TogetherFeelingUpdateFrame
  | TogetherGroupFeelingFrame
  | TogetherBiometricChoiceRequiredFrame
  | TogetherErrorFrame;

const ROOM_STATUSES = new Set<TogetherRoomStatus>(["waiting", "active", "paused", "ended"]);
const SHARE_SCOPE_SET = new Set<string>(SHARE_SCOPES);

/**
 * Type guard checking whether `value` is a valid response sharing scope (`none`, `aggregate`, `host`, or `room`).
 *
 * @param value Unknown wire value.
 * @returns `true` when `value` is a valid `ShareScope`.
 */
export function isShareScope(value: unknown): value is ShareScope {
  return typeof value === "string" && SHARE_SCOPE_SET.has(value);
}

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

function asFeelingInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5
    ? value
    : null;
}

function parseParticipants(value: unknown): {
  participants: RoomMemberItem[];
  myShare: ShareScope | null;
  mySelfReportShare: ShareScope | null;
} | null {
  if (!Array.isArray(value)) return null;
  const participants: RoomMemberItem[] = [];
  let myShare: ShareScope | null = null;
  let mySelfReportShare: ShareScope | null = null;
  for (const item of value) {
    const row = asRecord(item);
    if (!row) return null;
    const userId = asString(row.user_id);
    const displayName = asString(row.display_name);
    if (!userId || displayName === null) return null;
    const share = isShareScope(row.share) ? row.share : undefined;
    const selfReportShare = isShareScope(row.self_report_share) ? row.self_report_share : undefined;
    if (share !== undefined) myShare = share;
    if (selfReportShare !== undefined) mySelfReportShare = selfReportShare;
    participants.push({
      userId,
      displayName,
      evsScore: asFiniteNumber(row.evs_score),
      calm: asFeelingInt(row.calm),
      alert: asFeelingInt(row.alert),
      note: asString(row.note),
      ...(share !== undefined ? { share } : {}),
      ...(selfReportShare !== undefined ? { selfReportShare } : {}),
    });
  }
  return { participants, myShare, mySelfReportShare };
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
 * Validate and parse one JSON message received from `/ws/group`.
 *
 * Recognises clock, lifecycle, chat, consent-scoped EVS (`share_set`, `evs_update`,
 * `group_update`), and structured `PUR-BIOMETRIC` privacy refusals while returning `null`
 * for unknown or malformed payloads.
 *
 * @param raw Deserialised JSON value from `MessageEvent.data`.
 * @returns Typed server frame, or `null` when ignored or invalid.
 */
export function parseTogetherServerFrame(raw: unknown): TogetherServerFrame | null {
  const row = asRecord(raw);
  if (!row) return null;
  if (socketRefusedForChoice(row, "PUR-BIOMETRIC")) {
    return { type: "biometric_choice_required" };
  }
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
      protocolId: asString(row.protocol_id),
      intensity: asFiniteNumber(row.intensity),
      timing: parseServerTiming(row),
    };
  }

  if (type === "room_status") {
    const roomId = asString(row.room_id);
    const status = asStatus(row.status);
    const parsedRoster = parseParticipants(row.participants);
    if (!roomId || !status || !parsedRoster) return null;
    return {
      type: "room_status",
      roomId,
      status,
      protocolId: asString(row.protocol_id),
      intensity: asFiniteNumber(row.intensity),
      participants: parsedRoster.participants,
      myShare: parsedRoster.myShare,
      mySelfReportShare: parsedRoster.mySelfReportShare,
      groupAvg: asFiniteNumber(row.group_avg),
      groupSync: asFiniteNumber(row.group_sync),
      groupCalm: asFiniteNumber(row.group_calm),
      groupAlert: asFiniteNumber(row.group_alert),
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

  if (type === "session_adapted") {
    const roomId = asString(row.room_id);
    const status = asStatus(row.status);
    const intensity = asFiniteNumber(row.intensity);
    if (!roomId || !status || intensity === null) return null;
    return {
      type: "session_adapted",
      roomId,
      status,
      protocolId: asString(row.protocol_id),
      intensity,
      timing: parseServerTiming(row),
    };
  }

  if (type === "session_ended") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return {
      type: "session_ended",
      roomId,
      reason: asString(row.reason),
      groupAvg: asFiniteNumber(row.group_avg),
    };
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

  if (type === "room_deleted") {
    const roomId = asString(row.room_id);
    if (!roomId) return null;
    return { type: "room_deleted", roomId };
  }

  if (type === "chat") {
    const userId = asString(row.user_id);
    const text = asString(row.text);
    if (!userId || text === null) return null;
    return { type: "chat", userId, text };
  }

  if (type === "share_set") {
    if (!isShareScope(row.share)) return null;
    return { type: "share_set", share: row.share };
  }

  if (type === "evs_update") {
    const userId = asString(row.user_id);
    const evsScore = asFiniteNumber(row.evs_score);
    if (!userId || evsScore === null) return null;
    return {
      type: "evs_update",
      userId,
      evsScore,
      groupAvg: asFiniteNumber(row.group_avg),
    };
  }

  if (type === "group_update") {
    const groupAvg = asFiniteNumber(row.group_avg);
    if (groupAvg === null && row.group_avg !== null) return null;
    return { type: "group_update", groupAvg };
  }

  if (type === "group_sync") {
    const groupSync = asFiniteNumber(row.group_sync);
    if (groupSync === null && row.group_sync !== null) return null;
    return { type: "group_sync", groupSync };
  }

  if (type === "self_report_share_set") {
    if (!isShareScope(row.share)) return null;
    return { type: "self_report_share_set", share: row.share };
  }

  if (type === "feeling_update") {
    const userId = asString(row.user_id);
    if (!userId) return null;
    return {
      type: "feeling_update",
      userId,
      calm: asFeelingInt(row.calm),
      alert: asFeelingInt(row.alert),
      groupCalm: asFiniteNumber(row.group_calm),
      groupAlert: asFiniteNumber(row.group_alert),
    };
  }

  if (type === "group_feeling") {
    const groupCalm = asFiniteNumber(row.group_calm);
    const groupAlert = asFiniteNumber(row.group_alert);
    if ((groupCalm === null && row.group_calm !== null) || (groupAlert === null && row.group_alert !== null)) {
      return null;
    }
    return { type: "group_feeling", groupCalm, groupAlert };
  }

  if (type === "error") {
    const msg = asString(row.msg);
    if (!msg) return null;
    return { type: "error", msg };
  }

  return null;
}
