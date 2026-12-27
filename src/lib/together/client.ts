// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Authenticated REST client for /session/together collective rooms
import { boundedAbortSignal } from "../abort-signals";
import { API_REQUEST_TIMEOUT_MS } from "../api-request-deadline";
import type {
  FriendRoomSummary,
  RoomInvitationSummary,
} from "@/components/together/LobbyPanels";
import type { RoomMemberItem, ShareScope } from "@/components/together/ParticipantsCard";
import type { ActiveRoomSnapshot } from "@/components/together/RoomView";
import { authenticatedJson } from "../api";
import { rethrowBiometricRefusal } from "../privacy-choice";
import { sessionEpoch } from "../session-transition";
import { parseTimestampMs, type TogetherRoomStatus } from "./clock";
import { isShareScope, parseServerTiming, type ServerTimingFields } from "./socket";

/** Past collective room summary returned by `GET /api/v1/sessions/group/history`. */
export interface PastRoomSummary {
  /** Room identifier. */
  readonly roomId: string;
  /** Account identifier of the host who owns the room. */
  readonly hostUserId: string;
  /** Protocol identifier, or `null` when unset. */
  readonly protocolId: string | null;
  /** ISO-8601 room creation timestamp. */
  readonly createdAt: string;
  /** ISO-8601 playback start timestamp, or `null` when never started. */
  readonly startedAt: string | null;
  /** ISO-8601 room end timestamp, or `null`. */
  readonly endedAt: string | null;
  /** Number of seated participants remaining on the ended room. */
  readonly members: number;
  /** Caller's own seat values, or `null` for a host who held no seat. */
  readonly seat: RoomMemberItem | null;
  /** Live released 5-point room EVS band visible to the caller, or `null`. */
  readonly groupAvg: number | null;
  /** Live released 0.1-point room synchrony band visible to the caller, or `null`. */
  readonly groupSync: number | null;
  /** Live released 0.5-point room calm band visible to the caller, or `null`. */
  readonly groupCalm: number | null;
  /** Live released 0.5-point room alert band visible to the caller, or `null`. */
  readonly groupAlert: number | null;
}

/** Combined lobby payload loaded when entering or refreshing `/session/together`. */
export interface TogetherLobbyData {
  /** Pending invitations addressed to the signed-in user (no codes, no rosters). */
  readonly invitations: readonly RoomInvitationSummary[];
  /** Open `friends`-visibility rooms hosted by confirmed friends (no codes, no rosters). */
  readonly friendRooms: readonly FriendRoomSummary[];
  /** Confirmed friend account identifiers available for room invitations. */
  readonly friends: readonly string[];
  /** Ended collective rooms the signed-in user hosted or sat in, newest first. */
  readonly pastRooms: readonly PastRoomSummary[];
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

function asOptionalFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asOptionalFeelingInt(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 5
    ? value
    : null;
}

function parseParticipant(value: unknown): RoomMemberItem {
  const row = asObject(value);
  const share = isShareScope(row.share) ? row.share : undefined;
  const selfReportShare = isShareScope(row.self_report_share) ? row.self_report_share : undefined;
  return {
    userId: asString(row.user_id),
    displayName: asString(row.display_name),
    evsScore: asOptionalFiniteNumber(row.evs_score),
    calm: asOptionalFeelingInt(row.calm),
    alert: asOptionalFeelingInt(row.alert),
    note: typeof row.note === "string" ? row.note : null,
    ...(share !== undefined ? { share } : {}),
    ...(selfReportShare !== undefined ? { selfReportShare } : {}),
  };
}

function parseRoomSnapshot(value: unknown): ActiveRoomSnapshot {
  const row = asObject(value);
  if (typeof row.error === "string") {
    throw new Error(row.error);
  }
  const participantsRaw = row.participants;
  if (!Array.isArray(participantsRaw)) refuse();
  const participants = participantsRaw.map(parseParticipant);
  const myEvsShare: ShareScope =
    participants.find((member) => member.share !== undefined)?.share ?? "none";
  const mySelfReportShare: ShareScope =
    participants.find((member) => member.selfReportShare !== undefined)?.selfReportShare ?? "none";
  return {
    roomId: asString(row.room_id),
    hostUserId: asString(row.host_user_id),
    protocolId: asNullableString(row.protocol_id),
    intensity: asOptionalFiniteNumber(row.intensity) ?? 1,
    maxParticipants: asNonNegativeInt(row.max_participants),
    joinCode: asNullableString(row.join_code),
    timeline: {
      status: asStatus(row.status),
      startsAtMs: parseTimestampMs(asNullableString(row.started_at)),
      pausedAtMs: parseTimestampMs(asNullableString(row.paused_at)),
      endedAtMs: parseTimestampMs(asNullableString(row.ended_at)),
      pausedMs: asNonNegativeInt(row.paused_ms ?? 0),
    },
    participants,
    myEvsShare,
    mySelfReportShare,
    groupAvg: null,
    groupSync: null,
    groupCalm: null,
    groupAlert: null,
    endedReason: null,
  };
}

function parsePastRoom(value: unknown): PastRoomSummary {
  const row = asObject(value);
  return {
    roomId: asString(row.room_id),
    hostUserId: asString(row.host_user_id),
    protocolId: asNullableString(row.protocol_id),
    createdAt: asString(row.created_at),
    startedAt: asNullableString(row.started_at),
    endedAt: asNullableString(row.ended_at),
    members: asNonNegativeInt(row.members),
    seat: row.seat === null || row.seat === undefined ? null : parseParticipant(row.seat),
    groupAvg: asOptionalFiniteNumber(row.group_avg),
    groupSync: asOptionalFiniteNumber(row.group_sync),
    groupCalm: asOptionalFiniteNumber(row.group_calm),
    groupAlert: asOptionalFiniteNumber(row.group_alert),
  };
}

/**
 * Load pending room invitations, friends' open rooms, confirmed friends, and past rooms in parallel.
 *
 * Enforces one 15-second timeout and rejects stale responses if the signed-in account
 * changes while requests are in flight.
 *
 * @param signal Caller cancellation signal bound to the mounted account lifetime.
 * @returns Validated lobby listings, confirmed friend ids, and ended room history.
 */
export async function loadTogetherLobby(signal: AbortSignal): Promise<TogetherLobbyData> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const [invRaw, friendRoomsRaw, friendsRaw, historyRaw] = await Promise.all([
    authenticatedJson<unknown>("/api/v1/sessions/group/rooms/invitations", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/sessions/group/rooms/friends", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/gamification/friends", { signal: bounded }),
    authenticatedJson<unknown>("/api/v1/sessions/group/history", { signal: bounded }),
  ]);
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while loading lobby");

  const invObj = asObject(invRaw);
  const roomsObj = asObject(friendRoomsRaw);
  const friendsObj = asObject(friendsRaw);
  const historyObj = asObject(historyRaw);
  if (
    !Array.isArray(invObj.invitations) ||
    !Array.isArray(roomsObj.rooms) ||
    !Array.isArray(friendsObj.friends) ||
    !Array.isArray(historyObj.rooms)
  ) {
    refuse();
  }

  return {
    invitations: invObj.invitations.map(parseInvitation),
    friendRooms: roomsObj.rooms.map(parseFriendRoom),
    friends: friendsObj.friends.map(asString),
    pastRooms: historyObj.rooms.map(parsePastRoom),
  };
}

/**
 * Read the caller's scoped view of an active room (`GET /api/v1/sessions/group/rooms/{id}`).
 *
 * Returns schedule timing, host-only join code, the caller's own EVS sharing scope, and
 * participant scores only where the server permitted the signed-in caller to see them.
 *
 * @param roomId Room identifier.
 * @param signal Caller cancellation signal.
 * @returns Validated room snapshot for the signed-in caller.
 */
export async function fetchRoomSnapshot(
  roomId: string,
  signal: AbortSignal,
): Promise<ActiveRoomSnapshot> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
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
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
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
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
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

/** Optional payload fields submitted to `POST /api/v1/sessions/group/rooms/{id}/checkin`. */
export interface RoomCheckInInput {
  /** Calm rating (whole number 1–5), omitted when unchanged. */
  readonly calm?: number;
  /** Alert rating (whole number 1–5), omitted when unchanged. */
  readonly alert?: number;
  /** Short check-in note (trimmed `<= 280` chars; empty string clears any prior note). */
  readonly note?: string;
}

/**
 * Update the signed-in participant's EVS sharing scope over REST (works even after
 * a room ends or when the WebSocket is unavailable).
 *
 * Non-`none` scopes require an active `PUR-BIOMETRIC` privacy choice; a 403 refusal
 * rethrows as {@link BiometricChoiceRequired}.
 *
 * @param roomId Room identifier.
 * @param share Target EVS sharing scope (`none`, `aggregate`, `host`, or `room`).
 * @param signal Caller cancellation signal.
 * @returns Confirmed scope returned by the server, or `null` when refused.
 */
export async function setEvsShareOverRest(
  roomId: string,
  share: ShareScope,
  signal: AbortSignal,
): Promise<ShareScope | null> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/share`,
    {
      method: "POST",
      body: JSON.stringify({ share }),
      signal: bounded,
    },
  ).catch(rethrowBiometricRefusal);
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while updating sharing scope");
  const obj = asObject(raw);
  return isShareScope(obj.share) ? obj.share : null;
}

/**
 * Update the signed-in participant's self-report sharing scope over REST (works even after
 * a room ends or when the WebSocket is unavailable; requires no biometric choice).
 *
 * @param roomId Room identifier.
 * @param share Target sharing scope (`none`, `aggregate`, `host`, or `room`).
 * @param signal Caller cancellation signal.
 * @returns Confirmed scope returned by the server, or `null` when refused.
 */
export async function setSelfReportShareOverRest(
  roomId: string,
  share: ShareScope,
  signal: AbortSignal,
): Promise<ShareScope | null> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/self-report-share`,
    {
      method: "POST",
      body: JSON.stringify({ share }),
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while updating sharing scope");
  const obj = asObject(raw);
  return isShareScope(obj.self_report_share) ? obj.self_report_share : null;
}

/**
 * Submit a self-report check-in (`POST /api/v1/sessions/group/rooms/{id}/checkin`) while
 * the room is active, paused, or ended.
 *
 * @param roomId Room identifier.
 * @param input At least one of `calm` (1–5), `alert` (1–5), or `note` (trimmed `<= 280` chars).
 * @param signal Caller cancellation signal.
 * @returns `true` when the server recorded the check-in (`{"checked_in": true}`), else `false`.
 */
export async function submitRoomCheckIn(
  roomId: string,
  input: RoomCheckInInput,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/checkin`,
    {
      method: "POST",
      body: JSON.stringify(input),
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while submitting check-in");
  const obj = asObject(raw);
  return obj.checked_in === true;
}

/** Host-only room responses snapshot returned by `GET /api/v1/sessions/group/rooms/{id}/responses`. */
export interface HostRoomResponsesSnapshot {
  /** Room identifier. */
  readonly roomId: string;
  /** Room lifecycle status. */
  readonly status: TogetherRoomStatus;
  /** Participants with only the scores, feelings and notes shared with the host. */
  readonly participants: readonly RoomMemberItem[];
  /** Released 5-point room EVS band visible to the host, or `null`. */
  readonly groupAvg: number | null;
  /** Released 0.1-point room synchrony band (−1 to 1) visible to the host, or `null`. */
  readonly groupSync: number | null;
  /** Released 0.5-point room calm band visible to the host, or `null`. */
  readonly groupCalm: number | null;
  /** Released 0.5-point room alert band visible to the host, or `null`. */
  readonly groupAlert: number | null;
}

function parseHostRoomResponses(value: unknown): HostRoomResponsesSnapshot {
  const row = asObject(value);
  if (typeof row.error === "string") {
    throw new Error(row.error);
  }
  const participantsRaw = row.participants;
  if (!Array.isArray(participantsRaw)) refuse();
  return {
    roomId: asString(row.room_id),
    status: asStatus(row.status),
    participants: participantsRaw.map(parseParticipant),
    groupAvg: asOptionalFiniteNumber(row.group_avg),
    groupSync: asOptionalFiniteNumber(row.group_sync),
    groupCalm: asOptionalFiniteNumber(row.group_calm),
    groupAlert: asOptionalFiniteNumber(row.group_alert),
  };
}

/**
 * Load the host-only room responses view (`GET /api/v1/sessions/group/rooms/{id}/responses`).
 *
 * Returns each seated participant's latest score, calm/alert feelings and check-in note only
 * where the participant shared them with the host, together with the host's released bands.
 *
 * @param roomId Room identifier.
 * @param signal Caller cancellation signal.
 * @returns Validated host responses snapshot.
 */
export async function fetchHostRoomResponses(
  roomId: string,
  signal: AbortSignal,
): Promise<HostRoomResponsesSnapshot> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/responses`,
    { signal: bounded },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while reading host responses");
  return parseHostRoomResponses(raw);
}

/** Optional fields submitted to adapt a running or paused room's protocol or intensity. */
export interface AdaptRoomInput {
  /** New protocol identifier (triggers synchronised restart after `leadSeconds`). */
  readonly protocolId?: string;
  /** Target room intensity multiplier in `[0.5, 1.5]`. */
  readonly intensity?: number;
  /** Countdown lead in seconds (`2`–`30`) applied when `protocolId` is supplied. */
  readonly leadSeconds?: number;
}

/** Confirmed adaptation snapshot returned by `POST /api/v1/sessions/group/rooms/{id}/adapt`. */
export interface AdaptRoomResult {
  /** Updated room protocol identifier, or `null`. */
  readonly protocolId: string | null;
  /** Updated room playback intensity multiplier in `[0.5, 1.5]`. */
  readonly intensity: number;
  /** Fresh server timing snapshot following the adaptation. */
  readonly timing: ServerTimingFields;
}

/**
 * Adapt a running or paused room over REST (`POST /api/v1/sessions/group/rooms/{id}/adapt`)
 * when the `/ws/group` socket is unavailable.
 *
 * @param roomId Room identifier.
 * @param input At least one of `protocolId` or `intensity`, with optional `leadSeconds` (2–30).
 * @param signal Caller cancellation signal.
 * @returns Confirmed adaptation snapshot when `adapted: true`, else `null`.
 */
export async function adaptRoomOverRest(
  roomId: string,
  input: AdaptRoomInput,
  signal: AbortSignal,
): Promise<AdaptRoomResult | null> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const body: Record<string, unknown> = {};
  if (input.protocolId !== undefined) body.protocol_id = input.protocolId;
  if (input.intensity !== undefined) body.intensity = input.intensity;
  if (input.leadSeconds !== undefined) body.lead_seconds = input.leadSeconds;
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}/adapt`,
    {
      method: "POST",
      body: JSON.stringify(body),
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while adapting room");
  const obj = asObject(raw);
  if (obj.adapted !== true) return null;
  const intensity = asOptionalFiniteNumber(obj.intensity);
  if (intensity === null) refuse();
  return {
    protocolId: asNullableString(obj.protocol_id),
    intensity,
    timing: parseServerTiming(obj),
  };
}

/**
 * Delete a waiting or ended collective room whole (`DELETE /api/v1/sessions/group/rooms/{id}`).
 *
 * Host only; running or paused rooms return `false` until ended first.
 *
 * @param roomId Room identifier.
 * @param signal Caller cancellation signal.
 * @returns `true` when the server confirmed deletion (`{"deleted": true}`), else `false`.
 */
export async function deleteRoomOverRest(
  roomId: string,
  signal: AbortSignal,
): Promise<boolean> {
  signal.throwIfAborted();
  const epoch = sessionEpoch();
  const bounded = boundedAbortSignal(signal, API_REQUEST_TIMEOUT_MS);
  const raw = await authenticatedJson<unknown>(
    `/api/v1/sessions/group/rooms/${encodeURIComponent(roomId)}`,
    {
      method: "DELETE",
      signal: bounded,
    },
  );
  bounded.throwIfAborted();
  if (sessionEpoch() !== epoch) throw new Error("Account changed while deleting room");
  const obj = asObject(raw);
  return obj.deleted === true;
}
