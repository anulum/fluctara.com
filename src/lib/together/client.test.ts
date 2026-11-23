// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /session/together authenticated REST client
import { afterEach, describe, expect, it, vi } from "vitest";
import { SESSION_EPOCH_KEY } from "../session-transition";
import {
  fetchRoomSnapshot,
  inviteFriendToRoom,
  leaveRoomOverRest,
  loadTogetherLobby,
} from "./client";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.removeItem(SESSION_EPOCH_KEY);
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("loadTogetherLobby", () => {
  it("loads invitations, friends' open rooms and confirmed friends in parallel", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) {
        return Promise.resolve(
          jsonResponse({
            invitations: [
              {
                room_id: "r-inv",
                host_user_id: "host1",
                protocol_id: "alpha",
                status: "waiting",
                visibility: "invite",
                seats_left: 3,
                invited_at: "2026-11-22T22:00:00+00:00",
              },
            ],
          }),
        );
      }
      if (url.endsWith("/rooms/friends")) {
        return Promise.resolve(
          jsonResponse({
            rooms: [
              {
                room_id: "r-fr",
                host_user_id: "friend1",
                protocol_id: null,
                status: "active",
                visibility: "friends",
                seats_left: 2,
              },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({ friends: ["friend1", "friend2"], requested: [], incoming: [] }),
      );
    });

    const data = await loadTogetherLobby(new AbortController().signal);
    expect(data).toEqual({
      invitations: [
        { roomId: "r-inv", hostUserId: "host1", protocolId: "alpha", status: "waiting" },
      ],
      friendRooms: [
        { roomId: "r-fr", hostUserId: "friend1", protocolId: null, status: "active", seatsLeft: 2 },
      ],
      friends: ["friend1", "friend2"],
    });
  });

  it("refuses malformed lobby payloads and account-switch races", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => Promise.resolve(jsonResponse(null)));
    await expect(loadTogetherLobby(new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) return Promise.resolve(jsonResponse({ invitations: "bad" }));
      if (url.endsWith("/rooms/friends")) return Promise.resolve(jsonResponse({ rooms: [] }));
      return Promise.resolve(jsonResponse({ friends: [] }));
    });
    await expect(loadTogetherLobby(new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) return Promise.resolve(jsonResponse({ invitations: [] }));
      if (url.endsWith("/rooms/friends")) {
        return Promise.resolve(
          jsonResponse({
            rooms: [{ room_id: "r1", host_user_id: "h1", protocol_id: null, status: "waiting", seats_left: -1 }],
          }),
        );
      }
      return Promise.resolve(jsonResponse({ friends: [] }));
    });
    await expect(loadTogetherLobby(new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    // Account switch while in flight rejects stale response
    vi.spyOn(globalThis, "fetch").mockImplementation(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "next", kind: "session" }));
      return Promise.resolve(jsonResponse({ invitations: [], rooms: [], friends: [] }));
    });
    await expect(loadTogetherLobby(new AbortController().signal)).rejects.toThrow(
      "Account changed while loading lobby",
    );

    // Pre-aborted signal throws immediately
    const aborted = new AbortController();
    aborted.abort();
    await expect(loadTogetherLobby(aborted.signal)).rejects.toThrow();
  });
});

describe("fetchRoomSnapshot", () => {
  it("parses host and non-host snapshots cleanly and strips biometric fields", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        room_id: "r1",
        host_user_id: "host1",
        protocol_id: "alpha",
        max_participants: 6,
        status: "paused",
        join_code: "K7XQ2M",
        started_at: "2026-11-22T22:00:00+00:00",
        paused_at: "2026-11-22T22:00:10+00:00",
        ended_at: null,
        paused_ms: 500,
        participants: [
          { user_id: "host1", display_name: "Ada", evs_score: 0.9, share: "room" },
        ],
      }),
    );

    const snapshot = await fetchRoomSnapshot("r1", new AbortController().signal);
    expect(snapshot).toEqual({
      roomId: "r1",
      hostUserId: "host1",
      protocolId: "alpha",
      maxParticipants: 6,
      joinCode: "K7XQ2M",
      timeline: {
        status: "paused",
        startsAtMs: Date.parse("2026-11-22T22:00:00+00:00"),
        pausedAtMs: Date.parse("2026-11-22T22:00:10+00:00"),
        endedAtMs: null,
        pausedMs: 500,
      },
      participants: [{ userId: "host1", displayName: "Ada" }],
      endedReason: null,
    });

    // Legacy room without paused_ms defaults pausedMs to 0 and strips missing join_code
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        room_id: "r2",
        host_user_id: "host1",
        protocol_id: null,
        max_participants: 4,
        status: "waiting",
        participants: [],
      }),
    );
    const waiting = await fetchRoomSnapshot("r2", new AbortController().signal);
    expect(waiting.joinCode).toBeNull();
    expect(waiting.timeline.pausedMs).toBe(0);
  });

  it("surfaces server room errors and rejects invalid payloads or account switches", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(jsonResponse({ error: "Room not found" }));
    await expect(fetchRoomSnapshot("missing", new AbortController().signal)).rejects.toThrow(
      "Room not found",
    );

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        room_id: "r1",
        host_user_id: "h1",
        protocol_id: null,
        max_participants: 4,
        status: "waiting",
        participants: "not-an-array",
      }),
    );
    await expect(fetchRoomSnapshot("r1", new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        room_id: "r1",
        host_user_id: "h1",
        protocol_id: 123,
        max_participants: 4,
        status: "waiting",
        participants: [],
      }),
    );
    await expect(fetchRoomSnapshot("r1", new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        room_id: "r1",
        host_user_id: "h1",
        protocol_id: null,
        max_participants: 4,
        status: "bogus",
        participants: [],
      }),
    );
    await expect(fetchRoomSnapshot("r1", new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap", kind: "session" }));
      return Promise.resolve(jsonResponse({}));
    });
    await expect(fetchRoomSnapshot("r1", new AbortController().signal)).rejects.toThrow(
      "Account changed while reading room",
    );
  });
});

describe("inviteFriendToRoom", () => {
  it("returns true when invited, false on refusal, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ invited: true }))
      .mockResolvedValueOnce(jsonResponse({ error: "Room not found" }));

    await expect(inviteFriendToRoom("r1", "friend1", new AbortController().signal)).resolves.toBe(true);
    await expect(inviteFriendToRoom("r1", "stranger", new AbortController().signal)).resolves.toBe(false);

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap2", kind: "session" }));
      return Promise.resolve(jsonResponse({ invited: true }));
    });
    await expect(inviteFriendToRoom("r1", "friend1", new AbortController().signal)).rejects.toThrow(
      "Account changed while inviting friend",
    );
  });
});

describe("leaveRoomOverRest", () => {
  it("confirms server leave or absent seat, returns false on unexpected body, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ left: true, status: "waiting" }))
      .mockResolvedValueOnce(jsonResponse({ error: "Room not found" }))
      .mockResolvedValueOnce(jsonResponse({ left: false }));

    await expect(leaveRoomOverRest("r1", new AbortController().signal)).resolves.toBe(true);
    await expect(leaveRoomOverRest("r1", new AbortController().signal)).resolves.toBe(true);
    await expect(leaveRoomOverRest("r1", new AbortController().signal)).resolves.toBe(false);

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap3", kind: "session" }));
      return Promise.resolve(jsonResponse({ left: true }));
    });
    await expect(leaveRoomOverRest("r1", new AbortController().signal)).rejects.toThrow(
      "Account changed while leaving room",
    );
  });
});
