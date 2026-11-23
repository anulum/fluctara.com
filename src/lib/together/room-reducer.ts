// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pure collective listening room state reducer for /ws/group frames
import type { ActiveRoomSnapshot } from "@/components/together/RoomView";
import type { TogetherChatEntry } from "@/components/together/RoomChatPanel";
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
  /** Monotonic counter used to assign stable keys to chat entries. */
  readonly nextChatSeq: number;
}

/** Initial lobby state before opening or joining a room. */
export const INITIAL_TOGETHER_STATE: TogetherSessionState = {
  room: null,
  clock: INITIAL_CLOCK_FILTER,
  chatEntries: [],
  error: null,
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

  if (frame.type === "error") {
    return { ...state, error: frame.msg };
  }

  if (frame.type === "left") {
    if (state.room && state.room.roomId === frame.roomId) {
      return { ...state, room: null, chatEntries: [], error: null };
    }
    return state;
  }

  const room = state.room;
  if (!room) return state;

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
    return { ...state, room: applyTiming(room, status, frame.timing), error: null };
  }

  if (frame.type === "room_status") {
    if (frame.roomId !== room.roomId) return state;
    return {
      ...state,
      room: {
        ...applyTiming(room, frame.status, frame.timing),
        participants: frame.participants,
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

  if (frame.type === "session_ended") {
    if (frame.roomId !== room.roomId) return state;
    const serverNow = localNowMs + state.clock.offsetMs;
    return {
      ...state,
      room: {
        ...room,
        endedReason: frame.reason,
        timeline: {
          ...room.timeline,
          status: "ended",
          endedAtMs: room.timeline.endedAtMs ?? serverNow,
        },
      },
      error: null,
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
