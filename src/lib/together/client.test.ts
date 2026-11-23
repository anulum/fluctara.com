// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for /session/together authenticated REST client
import { afterEach, describe, expect, it, vi } from "vitest";
import { BiometricChoiceRequired } from "../privacy-choice";
import { SESSION_EPOCH_KEY } from "../session-transition";
import {
  adaptRoomOverRest,
  deleteRoomOverRest,
  fetchHostRoomResponses,
  fetchRoomSnapshot,
  inviteFriendToRoom,
  leaveRoomOverRest,
  loadTogetherLobby,
  setEvsShareOverRest,
  setSelfReportShareOverRest,
  submitRoomCheckIn,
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
      if (url.endsWith("/history")) {
        return Promise.resolve(
          jsonResponse({
            rooms: [
              {
                room_id: "r-past",
                host_user_id: "host1",
                protocol_id: "alpha",
                created_at: "2026-11-23T08:00:00Z",
                started_at: "2026-11-23T08:01:00Z",
                ended_at: "2026-11-23T08:20:00Z",
                members: 3,
                seat: { user_id: "u1", display_name: "Ada", evs_score: 72, calm: 4, alert: 3, note: "calm" },
                group_avg: 70,
                group_sync: 0.6,
                group_calm: 4.0,
                group_alert: 3.5,
              },
              {
                room_id: "r-hosted",
                host_user_id: "u1",
                protocol_id: null,
                created_at: "2026-11-23T07:00:00Z",
                started_at: null,
                ended_at: null,
                members: 1,
                seat: null,
                group_avg: null,
                group_sync: null,
                group_calm: null,
                group_alert: null,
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
      pastRooms: [
        {
          roomId: "r-past",
          hostUserId: "host1",
          protocolId: "alpha",
          createdAt: "2026-11-23T08:00:00Z",
          startedAt: "2026-11-23T08:01:00Z",
          endedAt: "2026-11-23T08:20:00Z",
          members: 3,
          seat: { userId: "u1", displayName: "Ada", evsScore: 72, calm: 4, alert: 3, note: "calm" },
          groupAvg: 70,
          groupSync: 0.6,
          groupCalm: 4.0,
          groupAlert: 3.5,
        },
        {
          roomId: "r-hosted",
          hostUserId: "u1",
          protocolId: null,
          createdAt: "2026-11-23T07:00:00Z",
          startedAt: null,
          endedAt: null,
          members: 1,
          seat: null,
          groupAvg: null,
          groupSync: null,
          groupCalm: null,
          groupAlert: null,
        },
      ],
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
      if (url.endsWith("/history")) return Promise.resolve(jsonResponse({ rooms: [] }));
      return Promise.resolve(jsonResponse({ friends: [] }));
    });
    await expect(loadTogetherLobby(new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) return Promise.resolve(jsonResponse({ invitations: [] }));
      if (url.endsWith("/rooms/friends")) return Promise.resolve(jsonResponse({ rooms: [] }));
      if (url.endsWith("/history")) return Promise.resolve(jsonResponse({ rooms: "bad" }));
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
      if (url.endsWith("/history")) return Promise.resolve(jsonResponse({ rooms: [] }));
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
  it("parses host and non-host snapshots cleanly including scoped EVS and viewer share", async () => {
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
          {
            user_id: "host1",
            display_name: "Ada",
            evs_score: 74,
            calm: 4,
            alert: 3,
            note: "steady",
            share: "room",
            self_report_share: "host",
          },
          { user_id: "guest2", display_name: "Bram", evs_score: null, calm: null, alert: null, note: null },
        ],
      }),
    );

    const snapshot = await fetchRoomSnapshot("r1", new AbortController().signal);
    expect(snapshot).toEqual({
      roomId: "r1",
      hostUserId: "host1",
      protocolId: "alpha",
      intensity: 1,
      maxParticipants: 6,
      joinCode: "K7XQ2M",
      timeline: {
        status: "paused",
        startsAtMs: Date.parse("2026-11-22T22:00:00+00:00"),
        pausedAtMs: Date.parse("2026-11-22T22:00:10+00:00"),
        endedAtMs: null,
        pausedMs: 500,
      },
      participants: [
        {
          userId: "host1",
          displayName: "Ada",
          evsScore: 74,
          calm: 4,
          alert: 3,
          note: "steady",
          share: "room",
          selfReportShare: "host",
        },
        { userId: "guest2", displayName: "Bram", evsScore: null, calm: null, alert: null, note: null },
      ],
      myEvsShare: "room",
      mySelfReportShare: "host",
      groupAvg: null,
      groupSync: null,
      groupCalm: null,
      groupAlert: null,
      endedReason: null,
    });

    // Legacy room without paused_ms defaults pausedMs to 0, scopes to none, and strips missing join_code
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
    expect(waiting.myEvsShare).toBe("none");
    expect(waiting.mySelfReportShare).toBe("none");
    expect(waiting.groupAvg).toBeNull();
    expect(waiting.groupCalm).toBeNull();
    expect(waiting.groupAlert).toBeNull();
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

describe("setEvsShareOverRest, setSelfReportShareOverRest & submitRoomCheckIn", () => {
  it("updates EVS scope over REST, maps 403 biometric refusal, handles refusals and account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ share: "none" }))
      .mockResolvedValueOnce(jsonResponse({ error: "Room not found" }))
      .mockResolvedValueOnce(
        jsonResponse(
          { detail: { code: "privacy_choice_required", purpose: "PUR-BIOMETRIC", reason: "missing_grant" } },
          403,
        ),
      );

    await expect(
      setEvsShareOverRest("r1", "none", new AbortController().signal),
    ).resolves.toBe("none");
    await expect(
      setEvsShareOverRest("r1", "none", new AbortController().signal),
    ).resolves.toBeNull();
    await expect(
      setEvsShareOverRest("r1", "host", new AbortController().signal),
    ).rejects.toBeInstanceOf(BiometricChoiceRequired);

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap4b", kind: "session" }));
      return Promise.resolve(jsonResponse({ share: "room" }));
    });
    await expect(
      setEvsShareOverRest("r1", "room", new AbortController().signal),
    ).rejects.toThrow("Account changed while updating sharing scope");
  });

  it("updates self-report scope over REST, handles refusals, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ self_report_share: "host" }))
      .mockResolvedValueOnce(jsonResponse({ error: "Room not found" }));

    await expect(
      setSelfReportShareOverRest("r1", "host", new AbortController().signal),
    ).resolves.toBe("host");
    await expect(
      setSelfReportShareOverRest("r1", "host", new AbortController().signal),
    ).resolves.toBeNull();

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap4", kind: "session" }));
      return Promise.resolve(jsonResponse({ self_report_share: "room" }));
    });
    await expect(
      setSelfReportShareOverRest("r1", "room", new AbortController().signal),
    ).rejects.toThrow("Account changed while updating sharing scope");
  });

  it("submits check-ins over REST, handles waiting/refused replies, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ checked_in: true }))
      .mockResolvedValueOnce(jsonResponse({ checked_in: false }));

    await expect(
      submitRoomCheckIn("r1", { calm: 4, alert: 3, note: "calm" }, new AbortController().signal),
    ).resolves.toBe(true);
    await expect(
      submitRoomCheckIn("r1", { calm: 4 }, new AbortController().signal),
    ).resolves.toBe(false);

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap5", kind: "session" }));
      return Promise.resolve(jsonResponse({ checked_in: true }));
    });
    await expect(
      submitRoomCheckIn("r1", { note: "hello" }, new AbortController().signal),
    ).rejects.toThrow("Account changed while submitting check-in");
  });
});

describe("fetchHostRoomResponses", () => {
  it("parses host-scoped participants and released bands, refuses errors/malformed payloads and account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          room_id: "r1",
          status: "active",
          group_avg: 70,
          group_sync: 0.5,
          group_calm: 4.0,
          group_alert: null,
          participants: [
            {
              user_id: "u1",
              display_name: "Ada",
              evs_score: 68.5,
              calm: 4,
              alert: 3,
              note: "for host",
            },
            {
              user_id: "u2",
              display_name: "Bram",
              evs_score: null,
              calm: null,
              alert: null,
              note: null,
            },
          ],
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ error: "Room not found" }))
      .mockResolvedValueOnce(jsonResponse({ room_id: "r1", status: "active", participants: "bad" }));

    const ok = await fetchHostRoomResponses("r1", new AbortController().signal);
    expect(ok).toEqual({
      roomId: "r1",
      status: "active",
      groupAvg: 70,
      groupSync: 0.5,
      groupCalm: 4.0,
      groupAlert: null,
      participants: [
        { userId: "u1", displayName: "Ada", evsScore: 68.5, calm: 4, alert: 3, note: "for host" },
        { userId: "u2", displayName: "Bram", evsScore: null, calm: null, alert: null, note: null },
      ],
    });
    await expect(fetchHostRoomResponses("r1", new AbortController().signal)).rejects.toThrow(
      "Room not found",
    );
    await expect(fetchHostRoomResponses("r1", new AbortController().signal)).rejects.toThrow(
      "Invalid collective session response",
    );

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap6", kind: "session" }));
      return Promise.resolve(jsonResponse({ room_id: "r1", status: "waiting", participants: [] }));
    });
    await expect(fetchHostRoomResponses("r1", new AbortController().signal)).rejects.toThrow(
      "Account changed while reading host responses",
    );
  });
});

describe("adaptRoomOverRest", () => {
  it("adapts protocol/intensity over REST, handles false/malformed replies, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          adapted: true,
          protocol_id: "theta_6hz",
          intensity: 1.2,
          server_ms: 10_000,
          starts_at_ms: 15_000,
          countdown_ms: 5_000,
          position_ms: 0,
          paused_ms: 0,
          paused_at_ms: null,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ adapted: false }))
      .mockResolvedValueOnce(jsonResponse({ adapted: true, protocol_id: "theta_6hz", intensity: "bad" }));

    const ok = await adaptRoomOverRest(
      "r1",
      { protocolId: "theta_6hz", intensity: 1.2, leadSeconds: 5 },
      new AbortController().signal,
    );
    expect(ok).toEqual({
      protocolId: "theta_6hz",
      intensity: 1.2,
      timing: {
        serverMs: 10_000,
        startsAtMs: 15_000,
        pausedAtMs: null,
        countdownMs: 5_000,
        positionMs: 0,
        pausedMs: 0,
      },
    });
    await expect(
      adaptRoomOverRest("r1", { protocolId: "calm" }, new AbortController().signal),
    ).resolves.toBeNull();
    await expect(
      adaptRoomOverRest("r1", { intensity: 0.8 }, new AbortController().signal),
    ).rejects.toThrow("Invalid collective session response");

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap7", kind: "session" }));
      return Promise.resolve(jsonResponse({ adapted: true, intensity: 1.0 }));
    });
    await expect(
      adaptRoomOverRest("r1", { intensity: 1.0 }, new AbortController().signal),
    ).rejects.toThrow("Account changed while adapting room");
  });
});

describe("deleteRoomOverRest", () => {
  it("deletes waiting/ended rooms over REST, returns false when refused, and rejects account switches", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ deleted: true }))
      .mockResolvedValueOnce(jsonResponse({ deleted: false }));

    await expect(deleteRoomOverRest("r1", new AbortController().signal)).resolves.toBe(true);
    await expect(deleteRoomOverRest("r1", new AbortController().signal)).resolves.toBe(false);

    vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => {
      localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id: "swap8", kind: "session" }));
      return Promise.resolve(jsonResponse({ deleted: true }));
    });
    await expect(deleteRoomOverRest("r1", new AbortController().signal)).rejects.toThrow(
      "Account changed while deleting room",
    );
  });
});
