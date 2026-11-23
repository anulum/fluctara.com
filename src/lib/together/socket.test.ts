// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /ws/group URL builder and presence-only frame parser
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
        server_ms: 2000,
        starts_at_ms: 1000,
        paused_at_ms: 1500,
        countdown_ms: 0,
        position_ms: 500,
        paused_ms: 0,
      }),
    ).toMatchObject({ type: "joined", roomId: "r1", status: "paused" });
    expect(
      parseTogetherServerFrame({
        type: "room_status",
        room_id: "r1",
        status: "active",
        participants: [{ user_id: "u1", display_name: "Ada", evs_score: 80 }],
        server_ms: 2000,
        starts_at_ms: 1000,
      }),
    ).toMatchObject({
      type: "room_status",
      roomId: "r1",
      status: "active",
      participants: [{ userId: "u1", displayName: "Ada" }],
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
      parseTogetherServerFrame({ type: "session_ended", room_id: "r1", reason: "host_left" }),
    ).toEqual({ type: "session_ended", roomId: "r1", reason: "host_left" });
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
    expect(parseTogetherServerFrame({ type: "error", msg: "cannot join room" })).toEqual({
      type: "error",
      msg: "cannot join room",
    });
  });

  it("rejects malformed frames and ignores biometric frames", () => {
    const invalid: unknown[] = [
      null,
      [],
      "text",
      { type: "evs_update", user_id: "u1", evs_score: 0.7 },
      { type: "group_update", group_avg: 0.6 },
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
      { type: "chat", user_id: "u1" },
      { type: "error" },
    ];
    for (const payload of invalid) {
      expect(parseTogetherServerFrame(payload)).toBeNull();
    }
  });
});
