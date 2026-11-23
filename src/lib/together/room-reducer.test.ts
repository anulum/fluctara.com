// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for pure collective listening room reducer
import { describe, expect, it } from "vitest";
import type { ActiveRoomSnapshot } from "@/components/together/RoomView";
import {
  INITIAL_TOGETHER_STATE,
  reduceTogetherFrame,
  type TogetherSessionState,
} from "./room-reducer";
import type { ServerTimingFields } from "./socket";

const EMPTY_TIMING: ServerTimingFields = {
  serverMs: 10_000,
  startsAtMs: null,
  pausedAtMs: null,
  countdownMs: null,
  positionMs: null,
  pausedMs: 0,
};

const BASE_ROOM: ActiveRoomSnapshot = {
  roomId: "r1",
  hostUserId: "host1",
  protocolId: "alpha",
  maxParticipants: 4,
  joinCode: "K7XQ2M",
  timeline: {
    status: "waiting",
    startsAtMs: null,
    pausedAtMs: null,
    endedAtMs: null,
    pausedMs: 0,
  },
  participants: [{ userId: "host1", displayName: "Ada" }],
  endedReason: null,
};

function withRoom(room: ActiveRoomSnapshot = BASE_ROOM): TogetherSessionState {
  return { ...INITIAL_TOGETHER_STATE, room };
}

describe("reduceTogetherFrame", () => {
  it("calibrates the NTP clock filter from valid pongs and ignores invalid ones", () => {
    const state = reduceTogetherFrame(
      INITIAL_TOGETHER_STATE,
      { type: "pong", t0: 1000, serverMs: 1250 },
      1040,
    );
    expect(state.clock.offsetMs).toBe(230);
    expect(state.clock.bestRttMs).toBe(40);

    // Null t0 and backwards receive timestamp leave state unchanged
    expect(reduceTogetherFrame(state, { type: "pong", t0: null, serverMs: 2000 }, 2000)).toBe(state);
    expect(reduceTogetherFrame(state, { type: "pong", t0: 5000, serverMs: 5000 }, 4000)).toBe(state);
  });

  it("handles errors, lobby no-ops, foreign room frames, and explicit leave", () => {
    const errored = reduceTogetherFrame(
      INITIAL_TOGETHER_STATE,
      { type: "error", msg: "cannot join room" },
      1000,
    );
    expect(errored.error).toBe("cannot join room");

    // Room-scoped frames in the lobby are ignored
    expect(
      reduceTogetherFrame(INITIAL_TOGETHER_STATE, { type: "joined", roomId: "r1", status: "waiting", timing: EMPTY_TIMING }, 1000),
    ).toBe(INITIAL_TOGETHER_STATE);
    expect(
      reduceTogetherFrame(INITIAL_TOGETHER_STATE, { type: "left", roomId: "r1" }, 1000),
    ).toBe(INITIAL_TOGETHER_STATE);

    const active = withRoom();
    // Foreign room ids are ignored
    expect(reduceTogetherFrame(active, { type: "left", roomId: "other" }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "room_created", roomId: "other", protocolId: null, maxParticipants: 2, joinCode: null }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "joined", roomId: "other", status: "active", timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "room_status", roomId: "other", status: "active", participants: [], timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_started", roomId: "other", protocolId: null, timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_paused", roomId: "other", timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_resumed", roomId: "other", timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_ended", roomId: "other", reason: null }, 1000)).toBe(active);

    // Matching left clears room and chat
    const afterLeft = reduceTogetherFrame(active, { type: "left", roomId: "r1" }, 1000);
    expect(afterLeft.room).toBeNull();
    expect(afterLeft.chatEntries).toEqual([]);
  });

  it("updates lifecycle, timing, roster, presence vs explicit leave, and chat cleanly", () => {
    let state = withRoom();

    // room_created updates metadata (including null fallbacks)
    state = reduceTogetherFrame(
      state,
      { type: "room_created", roomId: "r1", protocolId: null, maxParticipants: 6, joinCode: null },
      1000,
    );
    expect(state.room?.maxParticipants).toBe(6);
    expect(state.room?.protocolId).toBe("alpha");
    expect(state.room?.joinCode).toBe("K7XQ2M");

    // room_created with explicit protocolId & joinCode overrides
    state = reduceTogetherFrame(
      state,
      { type: "room_created", roomId: "r1", protocolId: "theta", maxParticipants: 8, joinCode: "ABCDEF" },
      1000,
    );
    expect(state.room?.protocolId).toBe("theta");
    expect(state.room?.joinCode).toBe("ABCDEF");

    // joined with null status keeps existing status
    state = reduceTogetherFrame(
      state,
      { type: "joined", roomId: "r1", status: null, timing: EMPTY_TIMING },
      1000,
    );
    expect(state.room?.timeline.status).toBe("waiting");

    // participant_joined appends once and deduplicates repeat joins
    state = reduceTogetherFrame(
      state,
      { type: "participant_joined", userId: "guest2", displayName: "Bram" },
      1000,
    );
    expect(state.room?.participants).toHaveLength(2);
    expect(
      reduceTogetherFrame(
        state,
        { type: "participant_joined", userId: "guest2", displayName: "Bram" },
        1000,
      ),
    ).toBe(state);

    // Presence-only participant_left keeps seat; explicit left removes seat
    expect(
      reduceTogetherFrame(state, { type: "participant_left", userId: "guest2", left: false }, 1000),
    ).toBe(state);
    state = reduceTogetherFrame(
      state,
      { type: "participant_left", userId: "guest2", left: true },
      1000,
    );
    expect(state.room?.participants).toHaveLength(1);

    // session_started -> active with startsAtMs
    state = reduceTogetherFrame(
      state,
      {
        type: "session_started",
        roomId: "r1",
        protocolId: null,
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, countdownMs: 5_000, positionMs: 0 },
      },
      15_000,
    );
    expect(state.room?.timeline.status).toBe("active");
    expect(state.room?.timeline.startsAtMs).toBe(20_000);

    // session_started with explicit protocolId updates protocol
    state = reduceTogetherFrame(
      state,
      {
        type: "session_started",
        roomId: "r1",
        protocolId: "delta",
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, countdownMs: 5_000, positionMs: 0 },
      },
      15_000,
    );
    expect(state.room?.protocolId).toBe("delta");

    // session_paused freezes pausedAtMs; repeated pause with null preserves pausedAtMs
    state = reduceTogetherFrame(
      state,
      {
        type: "session_paused",
        roomId: "r1",
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedAtMs: 25_000, positionMs: 5_000 },
      },
      25_000,
    );
    expect(state.room?.timeline.status).toBe("paused");
    expect(state.room?.timeline.pausedAtMs).toBe(25_000);

    state = reduceTogetherFrame(
      state,
      { type: "session_paused", roomId: "r1", timing: { ...EMPTY_TIMING, positionMs: null } },
      26_000,
    );
    expect(state.room?.timeline.pausedAtMs).toBe(25_000);

    // session_resumed clears pausedAtMs and records pausedMs
    state = reduceTogetherFrame(
      state,
      {
        type: "session_resumed",
        roomId: "r1",
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedMs: 3_000, positionMs: 5_000 },
      },
      28_000,
    );
    expect(state.room?.timeline.status).toBe("active");
    expect(state.room?.timeline.pausedAtMs).toBeNull();
    expect(state.room?.timeline.pausedMs).toBe(3_000);

    // room_status replaces participants and timing
    state = reduceTogetherFrame(
      state,
      {
        type: "room_status",
        roomId: "r1",
        status: "active",
        participants: [
          { userId: "host1", displayName: "Ada" },
          { userId: "guest3", displayName: "Ciro" },
        ],
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedMs: 3_000, positionMs: 8_000 },
      },
      31_000,
    );
    expect(state.room?.participants).toHaveLength(2);

    // chat resolves known participant name and falls back to userId for unknown sender
    state = reduceTogetherFrame(state, { type: "chat", userId: "host1", text: "Welcome" }, 31_000);
    state = reduceTogetherFrame(state, { type: "chat", userId: "unknown_id", text: "Hi" }, 31_000);
    expect(state.chatEntries).toEqual([
      { id: "chat-1", userId: "host1", senderName: "Ada", text: "Welcome" },
      { id: "chat-2", userId: "unknown_id", senderName: "unknown_id", text: "Hi" },
    ]);

    // session_ended records endedAtMs and reason, and preserves existing endedAtMs on repeat
    state = reduceTogetherFrame(
      state,
      { type: "session_ended", roomId: "r1", reason: "host_left" },
      40_000,
    );
    expect(state.room?.timeline.status).toBe("ended");
    expect(state.room?.timeline.endedAtMs).toBe(40_000);
    expect(state.room?.endedReason).toBe("host_left");

    const repeatedEnd = reduceTogetherFrame(
      state,
      { type: "session_ended", roomId: "r1", reason: "host_left" },
      55_000,
    );
    expect(repeatedEnd.room?.timeline.endedAtMs).toBe(40_000);
  });
});
