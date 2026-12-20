// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure collective listening room state reducer for /ws/group frames
import type { ActiveRoomSnapshot } from "@/components/together/RoomView";
import type { TogetherChatEntry } from "@/components/together/RoomChatPanel";
import type { AdaptRoomResult, RoomCheckInInput } from "./client";
import {
  INITIAL_CLOCK_FILTER,
  measureClockSample,
  recordClockSample,
  type ClockFilterState,
  type TogetherRoomStatus,
} from "./clock";
import type { ServerTimingFields, TogetherServerFrame } from "./socket";

/** Complete live session state owned by the `/session/together` workspace. */
export interface TogetherSessionState {
  /** Active room snapshot, or `null` while in the lobby. */
  readonly room: ActiveRoomSnapshot | null;
  /** Rolling NTP clock filter calibrated from `ping`/`pong` exchanges. */
  readonly clock: ClockFilterState;
  /** Ordered room chat entries for the active room. */
  readonly chatEntries: readonly TogetherChatEntry[];
  /** Latest caller-safe error sentence, or `null` when clear. */
  readonly error: string | null;
  /** True when the server refused a biometric sharing/EVS action for missing `PUR-BIOMETRIC` choice. */
  readonly biometricChoiceNeeded: boolean;
  /** Room awaiting a private roster after withdrawal, before accepting queued EVS frames. */
  readonly pendingPrivateRoom?: string | null;
  /** Monotonic counter used to assign stable keys to chat entries. */
  readonly nextChatSeq: number;
}

/** Initial lobby state before opening or joining a room. */
export const INITIAL_TOGETHER_STATE: TogetherSessionState = {
  room: null,
  clock: INITIAL_CLOCK_FILTER,
  chatEntries: [],
  error: null,
  biometricChoiceNeeded: false,
  nextChatSeq: 1,
};

function applyTiming(
  room: ActiveRoomSnapshot,
  status: TogetherRoomStatus,
  timing: ServerTimingFields,
): ActiveRoomSnapshot {
  return {
    ...room,
    timeline: {
      status,
      startsAtMs: timing.startsAtMs ?? room.timeline.startsAtMs,
      pausedAtMs: status === "paused" ? (timing.pausedAtMs ?? room.timeline.pausedAtMs) : null,
      endedAtMs: room.timeline.endedAtMs,
      pausedMs: timing.pausedMs,
      fallbackPositionMs: timing.positionMs ?? room.timeline.fallbackPositionMs,
    },
  };
}

function senderDisplayName(room: ActiveRoomSnapshot, userId: string): string {
  return room.participants.find((member) => member.userId === userId)?.displayName ?? userId;
}

/** Drop the caller's score and derived room bands while preserving independent self-reports. */
export function withdrawRoomEvs(state: TogetherSessionState, account: string): TogetherSessionState {
  const room = state.room;
  if (!room) return state;
  return {
    ...state,
    pendingPrivateRoom: room.roomId,
    biometricChoiceNeeded: true,
    room: {
      ...room,
      myEvsShare: "none",
      groupAvg: null,
      groupSync: null,
      participants: room.participants.map((member) =>
        member.userId === account ? { ...member, share: "none", evsScore: null } : member,
      ),
    },
  };
}

/** Apply a server confirmation only to the room that originated the sharing request. */
export function confirmRoomEvsShare(
  state: TogetherSessionState,
  roomId: string,
  share: ActiveRoomSnapshot["myEvsShare"],
): TogetherSessionState {
  if (state.room?.roomId !== roomId) return state;
  return {
    ...state,
    room: { ...state.room, myEvsShare: share },
    pendingPrivateRoom: null,
    biometricChoiceNeeded: false,
    error: null,
  };
}

/**
 * Fold one validated `/ws/group` server frame into the collective session state.
 *
 * Pure and deterministic: every timing update, participant join/leave, pause/resume,
 * chat entry, and `pong` clock-filter update produces a fresh snapshot without mutating
 * the input state.
 *
 * @param state Current session state.
 * @param frame Parsed listening-room frame from `parseTogetherServerFrame`.
 * @param localNowMs Local `Date.now()` timestamp at frame receipt.
 * @returns Updated session state.
 */
export function reduceTogetherFrame(
  state: TogetherSessionState,
  frame: TogetherServerFrame,
  localNowMs: number,
): TogetherSessionState {
  if (frame.type === "pong") {
    if (frame.t0 === null) return state;
    const sample = measureClockSample(frame.t0, frame.serverMs, localNowMs);
    if (!sample) return state;
    return { ...state, clock: recordClockSample(state.clock, sample) };
  }

  if (frame.type === "biometric_choice_required") {
    return { ...state, biometricChoiceNeeded: true };
  }

  if (frame.type === "error") {
    return { ...state, error: frame.msg };
  }

  if (frame.type === "left" || frame.type === "room_deleted") {
    if (state.room && state.room.roomId === frame.roomId) {
      return {
        ...state,
        room: null,
        chatEntries: [],
        error: null,
        biometricChoiceNeeded: false,
      };
    }
    return state;
  }

  const room = state.room;
  if (!room) return state;

  if (state.pendingPrivateRoom === room.roomId) {
    if (frame.type === "share_set" || frame.type === "evs_update" ||
        frame.type === "group_update" || frame.type === "group_sync") return state;
    if (frame.type === "room_status" && (
      frame.myShare !== "none" ||
      frame.participants.some((member) => member.share !== undefined && member.evsScore != null)
    )) return state;
  }

  if (frame.type === "room_created") {
    if (frame.roomId !== room.roomId) return state;
    return {
      ...state,
      room: {
        ...room,
        protocolId: frame.protocolId ?? room.protocolId,
        maxParticipants: frame.maxParticipants,
        joinCode: frame.joinCode ?? room.joinCode,
      },
    };
  }

  if (frame.type === "joined") {
    if (frame.roomId !== room.roomId) return state;
    const status = frame.status ?? room.timeline.status;
    return {
      ...state,
      room: {
        ...applyTiming(room, status, frame.timing),
        protocolId: frame.protocolId ?? room.protocolId,
        intensity: frame.intensity ?? room.intensity,
      },
      error: null,
    };
  }

  if (frame.type === "room_status") {
    if (frame.roomId !== room.roomId) return state;
    return {
      ...state,
      pendingPrivateRoom: null,
      room: {
        ...applyTiming(room, frame.status, frame.timing),
        protocolId: frame.protocolId ?? room.protocolId,
        intensity: frame.intensity ?? room.intensity,
        participants: frame.participants,
        myEvsShare: frame.myShare ?? room.myEvsShare,
        mySelfReportShare: frame.mySelfReportShare ?? room.mySelfReportShare,
        groupAvg: frame.groupAvg,
        groupSync: frame.groupSync,
        groupCalm: frame.groupCalm,
        groupAlert: frame.groupAlert,
      },
      error: null,
    };
  }

  if (frame.type === "session_started") {
    if (frame.roomId !== room.roomId) return state;
    return {
      ...state,
      room: {
        ...applyTiming(room, "active", frame.timing),
        protocolId: frame.protocolId ?? room.protocolId,
      },
      error: null,
    };
  }

  if (frame.type === "session_paused" || frame.type === "session_resumed") {
    if (frame.roomId !== room.roomId) return state;
    const nextStatus: TogetherRoomStatus = frame.type === "session_paused" ? "paused" : "active";
    return { ...state, room: applyTiming(room, nextStatus, frame.timing), error: null };
  }

  if (frame.type === "session_adapted") {
    if (frame.roomId !== room.roomId) return state;
    return {
      ...state,
      room: {
        ...applyTiming(room, frame.status, frame.timing),
        protocolId: frame.protocolId ?? room.protocolId,
        intensity: frame.intensity,
      },
      error: null,
    };
  }

  if (frame.type === "session_ended") {
    if (frame.roomId !== room.roomId) return state;
    const serverNow = localNowMs + state.clock.offsetMs;
    return {
      ...state,
      room: {
        ...room,
        endedReason: frame.reason,
        groupAvg: state.pendingPrivateRoom === room.roomId ? null : frame.groupAvg,
        timeline: {
          ...room.timeline,
          status: "ended",
          endedAtMs: room.timeline.endedAtMs ?? serverNow,
        },
      },
      error: null,
    };
  }

  if (frame.type === "share_set") {
    return confirmRoomEvsShare(state, room.roomId, frame.share);
  }

  if (frame.type === "evs_update") {
    return {
      ...state,
      room: {
        ...room,
        groupAvg: frame.groupAvg,
        participants: room.participants.map((member) =>
          member.userId === frame.userId ? { ...member, evsScore: frame.evsScore } : member,
        ),
      },
      error: null,
    };
  }

  if (frame.type === "group_update") {
    return {
      ...state,
      room: {
        ...room,
        groupAvg: frame.groupAvg,
      },
    };
  }

  if (frame.type === "group_sync") {
    return {
      ...state,
      room: {
        ...room,
        groupSync: frame.groupSync,
      },
    };
  }

  if (frame.type === "self_report_share_set") {
    return {
      ...state,
      room: {
        ...room,
        mySelfReportShare: frame.share,
      },
      error: null,
    };
  }

  if (frame.type === "feeling_update") {
    return {
      ...state,
      room: {
        ...room,
        groupCalm: frame.groupCalm,
        groupAlert: frame.groupAlert,
        participants: room.participants.map((member) =>
          member.userId === frame.userId
            ? { ...member, calm: frame.calm, alert: frame.alert }
            : member,
        ),
      },
      error: null,
    };
  }

  if (frame.type === "group_feeling") {
    return {
      ...state,
      room: {
        ...room,
        groupCalm: frame.groupCalm,
        groupAlert: frame.groupAlert,
      },
    };
  }

  if (frame.type === "participant_joined") {
    if (room.participants.some((member) => member.userId === frame.userId)) {
      return state;
    }
    return {
      ...state,
      room: {
        ...room,
        participants: [
          ...room.participants,
          { userId: frame.userId, displayName: frame.displayName },
        ],
      },
    };
  }

  if (frame.type === "participant_left") {
    // Presence-only socket drops (`left: false`) keep the participant's seat intact.
    if (!frame.left) return state;
    return {
      ...state,
      room: {
        ...room,
        participants: room.participants.filter((member) => member.userId !== frame.userId),
      },
    };
  }

  const entry: TogetherChatEntry = {
    id: `chat-${state.nextChatSeq}`,
    userId: frame.userId,
    senderName: senderDisplayName(room, frame.userId),
    text: frame.text,
  };
  return {
    ...state,
    chatEntries: [...state.chatEntries, entry],
    nextChatSeq: state.nextChatSeq + 1,
  };
}

/**
 * Merge a REST room snapshot into the active room while ignoring stale room ids and
 * preserving released room bands already delivered over `/ws/group`.
 *
 * @param state Current session state.
 * @param roomId Expected active room identifier.
 * @param snapshot Validated REST room snapshot from `GET /api/v1/sessions/group/rooms/{id}`.
 * @param fallbackJoinCode Host join code captured from `room_created`, if any.
 * @returns Updated session state when the room is still active, else unchanged `state`.
 */
export function mergeHydratedRoom(
  state: TogetherSessionState,
  roomId: string,
  snapshot: ActiveRoomSnapshot,
  fallbackJoinCode: string | null,
): TogetherSessionState {
  if (!state.room || state.room.roomId !== roomId) return state;
  return {
    ...state,
    room: {
      ...snapshot,
      joinCode: snapshot.joinCode ?? state.room.joinCode ?? fallbackJoinCode,
      groupAvg: state.room.groupAvg ?? snapshot.groupAvg,
      groupSync: state.room.groupSync ?? snapshot.groupSync,
      groupCalm: state.room.groupCalm ?? snapshot.groupCalm,
      groupAlert: state.room.groupAlert ?? snapshot.groupAlert,
    },
    error: null,
  };
}

/**
 * Reflect a server-confirmed REST check-in immediately on the signed-in caller's participant row
 * so draft inputs can reset without waiting for the follow-up room snapshot round trip.
 *
 * @param state Current session state.
 * @param roomId Active room identifier.
 * @param accountId Signed-in participant account identifier.
 * @param input Server-accepted check-in fields (`calm`, `alert`, `note`).
 * @returns Updated session state when the room is still active, else unchanged `state`.
 */
export function applyLocalCheckIn(
  state: TogetherSessionState,
  roomId: string,
  accountId: string,
  input: RoomCheckInInput,
): TogetherSessionState {
  if (!state.room || state.room.roomId !== roomId) return state;
  const trimmedNote =
    input.note !== undefined ? (input.note.trim().length > 0 ? input.note.trim() : null) : undefined;
  return {
    ...state,
    room: {
      ...state.room,
      participants: state.room.participants.map((member) => {
        if (member.userId !== accountId) return member;
        return {
          ...member,
          ...(input.calm !== undefined ? { calm: input.calm } : {}),
          ...(input.alert !== undefined ? { alert: input.alert } : {}),
          ...(trimmedNote !== undefined ? { note: trimmedNote } : {}),
        };
      }),
    },
    error: null,
  };
}

/**
 * Apply a REST-confirmed host adaptation (`POST /api/v1/sessions/group/rooms/{id}/adapt`)
 * directly onto the active room when the WebSocket is unavailable.
 *
 * @param state Current session state.
 * @param roomId Target room identifier.
 * @param result Confirmed protocol, intensity and fresh server timing.
 * @returns Updated session state when the room is still active, else unchanged `state`.
 */
export function applyLocalAdapt(
  state: TogetherSessionState,
  roomId: string,
  result: AdaptRoomResult,
): TogetherSessionState {
  if (!state.room || state.room.roomId !== roomId) return state;
  return {
    ...state,
    room: {
      ...applyTiming(state.room, state.room.timeline.status, result.timing),
      protocolId: result.protocolId ?? state.room.protocolId,
      intensity: result.intensity,
    },
    error: null,
  };
}
