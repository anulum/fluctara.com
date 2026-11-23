// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /ws/group URL builder and server frame parser
import { describe, expect, it } from "vitest";
import { API_BASE } from "../config";
import {
  parseServerTiming,
  parseTogetherServerFrame,
  togetherWsUrl,
} from "./socket";

describe("togetherWsUrl", () => {
  it("builds a cookie-authenticated ws/wss URL with no token in the query string", () => {
    const expectedBase = (API_BASE || window.location.origin).replace(/^http/, "ws");
    expect(togetherWsUrl()).toBe(`${expectedBase}/ws/group`);
    expect(togetherWsUrl()).not.toContain("token");
    expect(togetherWsUrl("https://app.fluctara.com")).toBe("wss://app.fluctara.com/ws/group");
    expect(togetherWsUrl("http://127.0.0.1:8000")).toBe("ws://127.0.0.1:8000/ws/group");
  });
});

describe("parseServerTiming", () => {
  it("normalises missing or negative paused_ms to 0 and non-finite numbers to null", () => {
    expect(
      parseServerTiming({
        server_ms: 1000,
        starts_at_ms: 6000,
        paused_at_ms: 7000,
        countdown_ms: 5000,
        position_ms: 0,
        paused_ms: 250.9,
      }),
    ).toEqual({
      serverMs: 1000,
      startsAtMs: 6000,
      pausedAtMs: 7000,
      countdownMs: 5000,
      positionMs: 0,
      pausedMs: 250,
    });
    expect(
      parseServerTiming({
        server_ms: Number.NaN,
        paused_ms: -5,
      }),
    ).toEqual({
      serverMs: null,
      startsAtMs: null,
      pausedAtMs: null,
      countdownMs: null,
      positionMs: null,
      pausedMs: 0,
    });
  });
});

describe("parseTogetherServerFrame", () => {
  it("parses every valid listening-room server frame", () => {
    expect(parseTogetherServerFrame({ type: "pong", t0: 100, server_ms: 150 })).toEqual({
      type: "pong",
      t0: 100,
      serverMs: 150,
    });
    expect(
      parseTogetherServerFrame({
        type: "room_created",
        room_id: "r1",
        protocol_id: "alpha",
        max_participants: 6,
        join_code: "K7XQ2M",
      }),
    ).toEqual({
      type: "room_created",
      roomId: "r1",
      protocolId: "alpha",
      maxParticipants: 6,
      joinCode: "K7XQ2M",
    });
    expect(
      parseTogetherServerFrame({
        type: "joined",
        room_id: "r1",
        status: "paused",
        protocol_id: "alpha",
        intensity: 1.2,
        server_ms: 2000,
        starts_at_ms: 1000,
        paused_at_ms: 1500,
        countdown_ms: 0,
        position_ms: 500,
        paused_ms: 0,
      }),
    ).toMatchObject({ type: "joined", roomId: "r1", status: "paused", protocolId: "alpha", intensity: 1.2 });
    expect(
      parseTogetherServerFrame({
        type: "room_status",
        room_id: "r1",
        status: "active",
        protocol_id: "alpha",
        intensity: 0.9,
        participants: [
          {
            user_id: "u1",
            display_name: "Ada",
            evs_score: 80,
            calm: 4,
            alert: 3,
            note: "steady",
            share: "room",
            self_report_share: "host",
          },
          { user_id: "u2", display_name: "Bram", evs_score: null, calm: null, alert: null, note: null },
        ],
        group_avg: 70,
        group_sync: 0.6,
        group_calm: 3.5,
        group_alert: 4.0,
        server_ms: 2000,
        starts_at_ms: 1000,
      }),
    ).toMatchObject({
      type: "room_status",
      roomId: "r1",
      status: "active",
      protocolId: "alpha",
      intensity: 0.9,
      participants: [
        {
          userId: "u1",
          displayName: "Ada",
          evsScore: 80,
          calm: 4,
          alert: 3,
          note: "steady",
          share: "room",
          selfReportShare: "host",
        },
        { userId: "u2", displayName: "Bram", evsScore: null, calm: null, alert: null, note: null },
      ],
      myShare: "room",
      mySelfReportShare: "host",
      groupAvg: 70,
      groupSync: 0.6,
      groupCalm: 3.5,
      groupAlert: 4.0,
    });
    expect(
      parseTogetherServerFrame({
        type: "session_adapted",
        room_id: "r1",
        status: "active",
        protocol_id: "focus",
        intensity: 1.1,
        server_ms: 3000,
        starts_at_ms: 8000,
        countdown_ms: 5000,
        position_ms: 0,
        paused_ms: 0,
      }),
    ).toMatchObject({
      type: "session_adapted",
      roomId: "r1",
      status: "active",
      protocolId: "focus",
      intensity: 1.1,
    });
    expect(
      parseTogetherServerFrame({
        type: "session_started",
        room_id: "r1",
        protocol_id: "alpha",
        server_ms: 1000,
        starts_at_ms: 6000,
      }),
    ).toMatchObject({ type: "session_started", roomId: "r1", protocolId: "alpha" });
    expect(parseTogetherServerFrame({ type: "session_paused", room_id: "r1" })).toMatchObject({
      type: "session_paused",
      roomId: "r1",
    });
    expect(parseTogetherServerFrame({ type: "session_resumed", room_id: "r1" })).toMatchObject({
      type: "session_resumed",
      roomId: "r1",
    });
    expect(
      parseTogetherServerFrame({
        type: "session_ended",
        room_id: "r1",
        reason: "host_left",
        group_avg: 65,
      }),
    ).toEqual({ type: "session_ended", roomId: "r1", reason: "host_left", groupAvg: 65 });
    expect(
      parseTogetherServerFrame({ type: "participant_joined", user_id: "u2", display_name: "Bram" }),
    ).toEqual({ type: "participant_joined", userId: "u2", displayName: "Bram" });
    expect(
      parseTogetherServerFrame({ type: "participant_left", user_id: "u2", left: true }),
    ).toEqual({ type: "participant_left", userId: "u2", left: true });
    expect(parseTogetherServerFrame({ type: "left", room_id: "r1" })).toEqual({
      type: "left",
      roomId: "r1",
    });
    expect(parseTogetherServerFrame({ type: "chat", user_id: "u1", text: "Hello" })).toEqual({
      type: "chat",
      userId: "u1",
      text: "Hello",
    });
    expect(parseTogetherServerFrame({ type: "share_set", share: "aggregate" })).toEqual({
      type: "share_set",
      share: "aggregate",
    });
    expect(
      parseTogetherServerFrame({
        type: "evs_update",
        user_id: "u1",
        evs_score: 75,
        group_avg: 70,
      }),
    ).toEqual({
      type: "evs_update",
      userId: "u1",
      evsScore: 75,
      groupAvg: 70,
    });
    expect(parseTogetherServerFrame({ type: "group_update", group_avg: 75 })).toEqual({
      type: "group_update",
      groupAvg: 75,
    });
    expect(parseTogetherServerFrame({ type: "group_update", group_avg: null })).toEqual({
      type: "group_update",
      groupAvg: null,
    });
    expect(parseTogetherServerFrame({ type: "group_sync", group_sync: 0.7 })).toEqual({
      type: "group_sync",
      groupSync: 0.7,
    });
    expect(parseTogetherServerFrame({ type: "group_sync", group_sync: null })).toEqual({
      type: "group_sync",
      groupSync: null,
    });
    expect(parseTogetherServerFrame({ type: "room_deleted", room_id: "r1" })).toEqual({
      type: "room_deleted",
      roomId: "r1",
    });
    expect(parseTogetherServerFrame({ type: "self_report_share_set", share: "host" })).toEqual({
      type: "self_report_share_set",
      share: "host",
    });
    expect(
      parseTogetherServerFrame({
        type: "feeling_update",
        user_id: "u1",
        calm: 4,
        alert: 2,
        group_calm: 3.5,
        group_alert: 2.5,
      }),
    ).toEqual({
      type: "feeling_update",
      userId: "u1",
      calm: 4,
      alert: 2,
      groupCalm: 3.5,
      groupAlert: 2.5,
    });
    expect(
      parseTogetherServerFrame({ type: "group_feeling", group_calm: 3.5, group_alert: null }),
    ).toEqual({
      type: "group_feeling",
      groupCalm: 3.5,
      groupAlert: null,
    });
    expect(
      parseTogetherServerFrame({
        type: "error",
        code: "privacy_choice_required",
        purpose: "PUR-BIOMETRIC",
        reason: "missing_grant",
      }),
    ).toEqual({ type: "biometric_choice_required" });
    expect(parseTogetherServerFrame({ type: "error", msg: "cannot join room" })).toEqual({
      type: "error",
      msg: "cannot join room",
    });
  });

  it("rejects malformed or unknown frames", () => {
    const invalid: unknown[] = [
      null,
      [],
      "text",
      { type: "unknown_future_frame" },
      { type: "share_set", share: "public" },
      { type: "self_report_share_set", share: "everyone" },
      { type: "feeling_update", calm: 4 },
      { type: "group_feeling", group_calm: "bad", group_alert: null },
      { type: "group_feeling", group_calm: null, group_alert: "bad" },
      { type: "evs_update", user_id: "u1", evs_score: "70" },
      { type: "group_update", group_avg: "bad" },
      { type: "group_sync", group_sync: "bad" },
      { type: "session_adapted", room_id: "r1", status: "active" },
      { type: "pong", t0: 1 },
      { type: "room_created", room_id: "r1" },
      { type: "joined" },
      { type: "room_status", room_id: "r1", status: "unknown", participants: [] },
      { type: "room_status", room_id: "r1", status: "active", participants: "bad" },
      { type: "room_status", room_id: "r1", status: "active", participants: [null] },
      { type: "room_status", room_id: "r1", status: "active", participants: [{ user_id: "u1" }] },
      { type: "session_started" },
      { type: "session_paused" },
      { type: "session_ended" },
      { type: "participant_joined", user_id: "u1" },
      { type: "participant_left" },
      { type: "left" },
      { type: "room_deleted" },
      { type: "chat", user_id: "u1" },
      { type: "error" },
    ];
    for (const payload of invalid) {
      expect(parseTogetherServerFrame(payload)).toBeNull();
    }
  });
});
