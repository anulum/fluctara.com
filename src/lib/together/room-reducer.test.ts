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
  applyLocalAdapt,
  applyLocalCheckIn,
  confirmRoomEvsShare,
  mergeHydratedRoom,
  withdrawRoomEvs,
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
  intensity: 1,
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
  myEvsShare: "none",
  mySelfReportShare: "none",
  groupAvg: null,
  groupSync: null,
  groupCalm: null,
  groupAlert: null,
  endedReason: null,
};

function withRoom(room: ActiveRoomSnapshot = BASE_ROOM): TogetherSessionState {
  return { ...INITIAL_TOGETHER_STATE, room };
}

describe("reduceTogetherFrame", () => {
  it("rejects queued EVS frames until the server confirms a private roster", () => {
    expect(withdrawRoomEvs(INITIAL_TOGETHER_STATE, "host1")).toBe(INITIAL_TOGETHER_STATE);
    const peer = { userId: "other", displayName: "Ada", evsScore: 75 };
    const own = { userId: "host1", displayName: "Host", share: "room", evsScore: 86, calm: 3 } as const;
    const state = withdrawRoomEvs(withRoom({
      ...BASE_ROOM, participants: [own, peer], myEvsShare: "room", mySelfReportShare: "host",
      groupAvg: 80, groupSync: 0.9,
    }), "host1");
    expect(state.room).toMatchObject({
      myEvsShare: "none", mySelfReportShare: "host", groupAvg: null, groupSync: null,
      participants: [{ ...own, evsScore: null, share: "none" }, peer],
    });
    const status = {
      type: "room_status", roomId: "r1", status: "active", participants: [own, peer],
      myShare: "room", mySelfReportShare: "host", groupAvg: null, groupSync: null,
      groupCalm: null, groupAlert: null, intensity: 1, protocolId: null, timing: EMPTY_TIMING,
    } as const;
    for (const frame of [
      status,
      { ...status, myShare: "none", participants: [{ ...own, share: "none" }] },
      { type: "share_set", share: "room" },
      { type: "evs_update", userId: "host1", evsScore: 86, groupAvg: 80 },
      { type: "group_update", groupAvg: 80 },
      { type: "group_sync", groupSync: 0.9 },
    ] as const) {
      expect(reduceTogetherFrame(state, frame, 100)).toBe(state);
    }
    const ended = reduceTogetherFrame(state, {
      type: "session_ended", roomId: "r1", reason: null, groupAvg: 80,
    }, 110);
    expect(ended.room?.groupAvg).toBeNull();
    expect(ended.room?.timeline.status).toBe("ended");
    const privateRoom = reduceTogetherFrame(state, {
      ...status, myShare: "none", participants: [{ ...own, share: "none", evsScore: null }, peer],
    }, 120);
    expect(confirmRoomEvsShare(state, "previous-room", "room")).toBe(state);
    expect(privateRoom.pendingPrivateRoom).toBeNull();
    const peerUpdate = reduceTogetherFrame(privateRoom, {
      type: "evs_update", userId: "other", evsScore: 72, groupAvg: null,
    }, 130);
    expect(peerUpdate.biometricChoiceNeeded).toBe(true);
    expect(peerUpdate.room?.participants[1].evsScore).toBe(72);
    expect(privateRoom.room?.timeline.status).toBe("active");
  });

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
      reduceTogetherFrame(
        INITIAL_TOGETHER_STATE,
        { type: "joined", roomId: "r1", status: "waiting", protocolId: null, intensity: null, timing: EMPTY_TIMING },
        1000,
      ),
    ).toBe(INITIAL_TOGETHER_STATE);
    expect(
      reduceTogetherFrame(INITIAL_TOGETHER_STATE, { type: "left", roomId: "r1" }, 1000),
    ).toBe(INITIAL_TOGETHER_STATE);

    const active = withRoom();
    // Foreign room ids are ignored
    expect(reduceTogetherFrame(active, { type: "left", roomId: "other" }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "room_created", roomId: "other", protocolId: null, maxParticipants: 2, joinCode: null }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "joined", roomId: "other", status: "active", protocolId: null, intensity: null, timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "room_status", roomId: "other", status: "active", protocolId: null, intensity: null, participants: [], myShare: null, mySelfReportShare: null, groupAvg: null, groupSync: null, groupCalm: null, groupAlert: null, timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_started", roomId: "other", protocolId: null, timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_paused", roomId: "other", timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_resumed", roomId: "other", timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_adapted", roomId: "other", status: "active", protocolId: "beta", intensity: 1.2, timing: EMPTY_TIMING }, 1000)).toBe(active);
    expect(reduceTogetherFrame(active, { type: "session_ended", roomId: "other", reason: null, groupAvg: null }, 1000)).toBe(active);

    // Matching left and room_deleted clear room and chat
    const afterLeft = reduceTogetherFrame(active, { type: "left", roomId: "r1" }, 1000);
    expect(afterLeft.room).toBeNull();
    expect(afterLeft.chatEntries).toEqual([]);
    const afterDeleted = reduceTogetherFrame(active, { type: "room_deleted", roomId: "r1" }, 1000);
    expect(afterDeleted.room).toBeNull();
    expect(afterDeleted.chatEntries).toEqual([]);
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

    // joined with null status keeps existing status and updates protocol/intensity when provided
    state = reduceTogetherFrame(
      state,
      { type: "joined", roomId: "r1", status: null, protocolId: null, intensity: null, timing: EMPTY_TIMING },
      1000,
    );
    expect(state.room?.timeline.status).toBe("waiting");
    expect(state.room?.protocolId).toBe("theta");
    expect(state.room?.intensity).toBe(1);
    state = reduceTogetherFrame(
      state,
      { type: "joined", roomId: "r1", status: "waiting", protocolId: "theta-v2", intensity: 0.9, timing: EMPTY_TIMING },
      1000,
    );
    expect(state.room?.protocolId).toBe("theta-v2");
    expect(state.room?.intensity).toBe(0.9);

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

    // room_status replaces participants, sharing scope, bands, protocol, intensity and timing
    state = reduceTogetherFrame(
      state,
      {
        type: "room_status",
        roomId: "r1",
        status: "active",
        protocolId: "delta-v2",
        intensity: 1.2,
        participants: [
          { userId: "host1", displayName: "Ada", evsScore: 68, share: "host", selfReportShare: "host" },
          { userId: "guest3", displayName: "Ciro", evsScore: null },
        ],
        myShare: "host",
        mySelfReportShare: "host",
        groupAvg: 70,
        groupSync: 0.7,
        groupCalm: 3.5,
        groupAlert: 4.0,
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedMs: 3_000, positionMs: 8_000 },
      },
      31_000,
    );
    expect(state.room?.participants).toHaveLength(2);
    expect(state.room?.protocolId).toBe("delta-v2");
    expect(state.room?.intensity).toBe(1.2);
    expect(state.room?.myEvsShare).toBe("host");
    expect(state.room?.mySelfReportShare).toBe("host");
    expect(state.room?.groupAvg).toBe(70);
    expect(state.room?.groupSync).toBe(0.7);
    expect(state.room?.groupCalm).toBe(3.5);
    expect(state.room?.groupAlert).toBe(4.0);

    // room_status with null optional fields keeps prior scopes/protocol/intensity
    state = reduceTogetherFrame(
      state,
      {
        type: "room_status",
        roomId: "r1",
        status: "active",
        protocolId: null,
        intensity: null,
        participants: [
          { userId: "host1", displayName: "Ada", evsScore: 68 },
          { userId: "guest3", displayName: "Ciro", evsScore: null },
        ],
        myShare: null,
        mySelfReportShare: null,
        groupAvg: 70,
        groupSync: 0.7,
        groupCalm: 3.5,
        groupAlert: 4.0,
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedMs: 3_000, positionMs: 8_000 },
      },
      31_500,
    );
    expect(state.room?.protocolId).toBe("delta-v2");
    expect(state.room?.intensity).toBe(1.2);
    expect(state.room?.myEvsShare).toBe("host");
    expect(state.room?.mySelfReportShare).toBe("host");

    // session_adapted updates protocol, intensity, status and timing (preserving protocol on null)
    state = reduceTogetherFrame(
      state,
      {
        type: "session_adapted",
        roomId: "r1",
        status: "paused",
        protocolId: null,
        intensity: 0.8,
        timing: { ...EMPTY_TIMING, startsAtMs: 20_000, pausedAtMs: 31_550, pausedMs: 3_000, positionMs: 8_000 },
      },
      31_550,
    );
    expect(state.room?.protocolId).toBe("delta-v2");
    expect(state.room?.intensity).toBe(0.8);
    expect(state.room?.timeline.status).toBe("paused");
    state = reduceTogetherFrame(
      state,
      {
        type: "session_adapted",
        roomId: "r1",
        status: "active",
        protocolId: "gamma-40",
        intensity: 1.4,
        timing: { ...EMPTY_TIMING, startsAtMs: 36_600, countdownMs: 5_000, pausedMs: 0, positionMs: 0 },
      },
      31_580,
    );
    expect(state.room?.protocolId).toBe("gamma-40");
    expect(state.room?.intensity).toBe(1.4);
    expect(state.room?.timeline.pausedMs).toBe(0);

    // biometric_choice_required flags consent prompt; share_set clears it; group_update & group_sync update bands
    state = reduceTogetherFrame(state, { type: "biometric_choice_required" }, 31_600);
    expect(state.biometricChoiceNeeded).toBe(true);
    state = reduceTogetherFrame(state, { type: "share_set", share: "room" }, 31_700);
    expect(state.biometricChoiceNeeded).toBe(false);
    expect(state.room?.myEvsShare).toBe("room");
    state = reduceTogetherFrame(
      state,
      { type: "evs_update", userId: "host1", evsScore: 76, groupAvg: 75 },
      31_800,
    );
    expect(state.room?.participants[0].evsScore).toBe(76);
    expect(state.room?.participants[1].evsScore).toBeNull();
    expect(state.room?.groupAvg).toBe(75);
    state = reduceTogetherFrame(state, { type: "group_update", groupAvg: 80 }, 31_900);
    expect(state.room?.groupAvg).toBe(80);
    state = reduceTogetherFrame(state, { type: "group_sync", groupSync: -0.4 }, 31_905);
    expect(state.room?.groupSync).toBe(-0.4);

    // self_report_share_set, feeling_update and group_feeling update self-report state cleanly
    state = reduceTogetherFrame(state, { type: "self_report_share_set", share: "room" }, 31_910);
    expect(state.room?.mySelfReportShare).toBe("room");
    state = reduceTogetherFrame(
      state,
      { type: "feeling_update", userId: "host1", calm: 5, alert: 3, groupCalm: 4.0, groupAlert: 3.0 },
      31_920,
    );
    expect(state.room?.participants[0].calm).toBe(5);
    expect(state.room?.participants[0].alert).toBe(3);
    expect(state.room?.groupCalm).toBe(4.0);
    expect(state.room?.groupAlert).toBe(3.0);
    state = reduceTogetherFrame(
      state,
      { type: "group_feeling", groupCalm: 4.5, groupAlert: 3.5 },
      31_930,
    );
    expect(state.room?.groupCalm).toBe(4.5);
    expect(state.room?.groupAlert).toBe(3.5);

    // chat resolves known participant name and falls back to userId for unknown sender
    state = reduceTogetherFrame(state, { type: "chat", userId: "host1", text: "Welcome" }, 31_000);
    state = reduceTogetherFrame(state, { type: "chat", userId: "unknown_id", text: "Hi" }, 31_000);
    expect(state.chatEntries).toEqual([
      { id: "chat-1", userId: "host1", senderName: "Ada", text: "Welcome" },
      { id: "chat-2", userId: "unknown_id", senderName: "unknown_id", text: "Hi" },
    ]);

    // session_ended records endedAtMs, reason, and final band, and preserves existing endedAtMs on repeat
    state = reduceTogetherFrame(
      state,
      { type: "session_ended", roomId: "r1", reason: "host_left", groupAvg: 75 },
      40_000,
    );
    expect(state.room?.timeline.status).toBe("ended");
    expect(state.room?.timeline.endedAtMs).toBe(40_000);
    expect(state.room?.endedReason).toBe("host_left");
    expect(state.room?.groupAvg).toBe(75);

    const repeatedEnd = reduceTogetherFrame(
      state,
      { type: "session_ended", roomId: "r1", reason: "host_left", groupAvg: 75 },
      55_000,
    );
    expect(repeatedEnd.room?.timeline.endedAtMs).toBe(40_000);
  });

  it("merges hydrated snapshots safely and applies local check-ins without flicker", () => {
    const hydrated: ActiveRoomSnapshot = {
      ...BASE_ROOM,
      joinCode: null,
      groupAvg: null,
      groupCalm: null,
      groupAlert: null,
      participants: [
        { userId: "host1", displayName: "Ada", calm: 3, alert: 2, note: "Old" },
        { userId: "guest2", displayName: "Bram" },
      ],
    };

    // Ignores hydration when no room is active or room id mismatches
    expect(mergeHydratedRoom(INITIAL_TOGETHER_STATE, "r1", hydrated, "FALLBK")).toBe(
      INITIAL_TOGETHER_STATE,
    );
    const activeState: TogetherSessionState = {
      ...INITIAL_TOGETHER_STATE,
      room: {
        ...BASE_ROOM,
        joinCode: null,
        groupAvg: 70,
        groupCalm: 3.5,
        groupAlert: 4.0,
      },
      error: "stale",
    };
    expect(mergeHydratedRoom(activeState, "other", hydrated, "FALLBK")).toBe(activeState);

    // Preserves live WS bands and fallback joinCode when REST omits them
    const merged = mergeHydratedRoom(activeState, "r1", hydrated, "FALLBK");
    expect(merged.room?.joinCode).toBe("FALLBK");
    expect(merged.room?.groupAvg).toBe(70);
    expect(merged.room?.groupCalm).toBe(3.5);
    expect(merged.room?.groupAlert).toBe(4.0);
    expect(merged.error).toBeNull();

    // When live state has no bands yet, takes snapshot values (null)
    const freshMerged = mergeHydratedRoom(
      { ...INITIAL_TOGETHER_STATE, room: { ...BASE_ROOM, joinCode: "LIVE11" } },
      "r1",
      hydrated,
      null,
    );
    expect(freshMerged.room?.joinCode).toBe("LIVE11");
    expect(freshMerged.room?.groupAvg).toBeNull();

    // applyLocalCheckIn ignores missing/mismatched rooms and updates only caller's row
    expect(applyLocalCheckIn(INITIAL_TOGETHER_STATE, "r1", "host1", { calm: 5 })).toBe(
      INITIAL_TOGETHER_STATE,
    );
    expect(applyLocalCheckIn(merged, "other", "host1", { calm: 5 })).toBe(merged);

    const updated = applyLocalCheckIn(merged, "r1", "host1", {
      calm: 5,
      alert: 4,
      note: "  Grounded  ",
    });
    expect(updated.room?.participants[0]).toMatchObject({
      userId: "host1",
      calm: 5,
      alert: 4,
      note: "Grounded",
    });
    expect(updated.room?.participants[1]).toEqual({ userId: "guest2", displayName: "Bram" });

    // Empty note clears stored note; omitted calm/alert keep previous values
    const cleared = applyLocalCheckIn(updated, "r1", "host1", { note: "   " });
    expect(cleared.room?.participants[0]).toMatchObject({
      calm: 5,
      alert: 4,
      note: null,
    });
    const calmOnly = applyLocalCheckIn(cleared, "r1", "host1", { calm: 2 });
    expect(calmOnly.room?.participants[0]).toMatchObject({
      calm: 2,
      alert: 4,
      note: null,
    });

    // applyLocalAdapt ignores missing/mismatched rooms and applies REST adapt results cleanly
    const adaptResult = {
      protocolId: "theta-rest",
      intensity: 1.2,
      timing: { ...EMPTY_TIMING, startsAtMs: 50_000, countdownMs: 5_000, pausedMs: 0, positionMs: 0 },
    };
    expect(applyLocalAdapt(INITIAL_TOGETHER_STATE, "r1", adaptResult)).toBe(INITIAL_TOGETHER_STATE);
    expect(applyLocalAdapt(calmOnly, "other", adaptResult)).toBe(calmOnly);
    const adapted = applyLocalAdapt(calmOnly, "r1", adaptResult);
    expect(adapted.room?.protocolId).toBe("theta-rest");
    expect(adapted.room?.intensity).toBe(1.2);
    const intensityOnly = applyLocalAdapt(adapted, "r1", {
      protocolId: null,
      intensity: 0.7,
      timing: EMPTY_TIMING,
    });
    expect(intensityOnly.room?.protocolId).toBe("theta-rest");
    expect(intensityOnly.room?.intensity).toBe(0.7);
  });
});
