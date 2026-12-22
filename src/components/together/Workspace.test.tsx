// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for TogetherWorkspace full host/guest lifecycle over /ws/group and REST
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, type Protocol } from "@/lib/api";
import { announceWithdrawal, onWithdrawal } from "@/lib/privacy-choice";
import { togetherMessages } from "@/lib/together/messages";
import { CLOCK_PING_INTERVAL_MS, RECONNECT_BACKOFF_MS, TogetherWorkspace } from "./Workspace";

class FakeWebSocket {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  readyState = FakeWebSocket.OPEN;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  readonly sent: Record<string, unknown>[] = [];
  closed = false;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(): void {
    this.closed = true;
    this.readyState = FakeWebSocket.CLOSED;
  }

  emitOpen(): void {
    this.onopen?.(new Event("open"));
  }

  emitRaw(data: string): void {
    this.onmessage?.(new MessageEvent("message", { data }));
  }

  emitJson(payload: Record<string, unknown>): void {
    this.emitRaw(JSON.stringify(payload));
  }

  emitError(): void {
    this.onerror?.(new Event("error"));
  }

  emitClose(): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.(new Event("close") as CloseEvent);
  }
}

const PROTOCOLS: Protocol[] = [
  {
    id: "alpha_10",
    name: "Alpha Calm",
    category: "relaxation",
    difficulty: "beginner",
    total_duration_minutes: 12,
    phases: [],
    popularity_score: 50,
  },
  {
    id: "theta_6",
    name: "Theta Deep",
    category: "meditation",
    difficulty: "beginner",
    total_duration_minutes: 20,
    phases: [],
    popularity_score: 90,
  },
];

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.useRealTimers();
  cleanup();
  vi.restoreAllMocks();
});

function stubWebSocket(sockets: FakeWebSocket[]): () => void {
  const OrigWs = globalThis.WebSocket;
  const FakeWs = vi.fn(function (this: unknown, url: string) {
    const ws = new FakeWebSocket(url);
    sockets.push(ws);
    return ws;
  }) as unknown as typeof WebSocket;
  Object.assign(FakeWs, { OPEN: 1, CLOSED: 3 });
  vi.stubGlobal("WebSocket", FakeWs);
  return () => vi.stubGlobal("WebSocket", OrigWs);
}

describe("TogetherWorkspace", () => {
  const m = togetherMessages("en");

  it("hosts a room, syncs clock pings, invites a friend, runs start/pause/resume/chat/end and returns to lobby", async () => {
    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    try {
      vi.spyOn(api, "protocols").mockResolvedValue({ protocols: PROTOCOLS, total: PROTOCOLS.length });
      let hostResponsesFail = false;
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) {
        return Promise.resolve(
          jsonRes({
            invitations: [
              { room_id: "r-inv", host_user_id: "friend1", protocol_id: "alpha_10", status: "waiting" },
            ],
          }),
        );
      }
      if (url.endsWith("/rooms/friends")) {
        return Promise.resolve(
          jsonRes({
            rooms: [
              { room_id: "r-fr", host_user_id: "friend1", protocol_id: "alpha_10", status: "waiting", seats_left: 2 },
            ],
          }),
        );
      }
      if (url.endsWith("/gamification/friends")) {
        return Promise.resolve(jsonRes({ friends: ["friend1"], requested: [], incoming: [] }));
      }
      if (url.endsWith("/history")) {
        return Promise.resolve(jsonRes({ rooms: [] }));
      }
      if (url.endsWith("/rooms/r-host/invite") && init?.method === "POST") {
        return Promise.resolve(jsonRes({ invited: true }));
      }
      if (url.endsWith("/rooms/r-host/responses")) {
        if (hostResponsesFail) return Promise.reject(new Error("down"));
        return Promise.resolve(
          jsonRes({
            room_id: "r-host",
            status: "waiting",
            group_avg: 70,
            group_calm: 4.0,
            group_alert: 3.0,
            participants: [
              {
                user_id: "host1",
                display_name: "Ada",
                evs_score: 72,
                calm: 4,
                alert: 3,
                note: "Host overview note",
              },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonRes({
          room_id: "r-host",
          host_user_id: "host1",
          protocol_id: "theta_6",
          max_participants: 10,
          status: "waiting",
          join_code: "K7XQ2M",
          started_at: null,
          paused_at: null,
          ended_at: null,
          paused_ms: 0,
          participants: [{ user_id: "host1", display_name: "Ada" }],
        }),
      );
    });

      render(
        <TogetherWorkspace
          account="host1"
          defaultDisplayName="Ada"
          messages={m}
          activateStream={async () => ({ src: "/stream.wav", started: async () => {}, cancel: async () => {} })}
        />,
      );

    await waitFor(() => expect(screen.getByText("Theta Deep (20 min)")).toBeInTheDocument());

    // Create room -> opens /ws/group, sends initial ping + create
    fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);
    expect(sockets).toHaveLength(1);
    const ws = sockets[0];
    expect(ws.url).toContain("/ws/group");
    expect(ws.url).not.toContain("token");

    act(() => ws.emitOpen());
    expect(ws.sent[0]).toMatchObject({ action: "ping" });
    expect(ws.sent[1]).toMatchObject({
      action: "create",
      protocol_id: "theta_6",
      max_participants: 10,
      visibility: "invite",
      display_name: "Ada",
    });

    // Server answers pong + room_created + ignores invalid/biometric JSON cleanly
    act(() => {
      ws.emitRaw("{bad json");
      ws.emitJson({ type: "evs_update", evs_score: 0.9 });
      ws.emitJson({ type: "pong", t0: ws.sent[0].t0 as number, server_ms: Date.now() + 25 });
      ws.emitJson({
        type: "room_created",
        room_id: "r-host",
        protocol_id: "theta_6",
        max_participants: 10,
        join_code: "K7XQ2M",
      });
    });

    expect(await screen.findByTestId("host-join-code")).toHaveTextContent("K7XQ2M");

    // Change EVS share scope -> handle PUR-BIOMETRIC refusal -> confirm share_set -> receive released band
    const sharingCard = screen.getByRole("region", { name: m.sharingHeading });
    fireEvent.click(within(sharingCard).getByLabelText(new RegExp(m.scopeAggregateLabel)));
    expect(ws.sent.at(-1)).toEqual({ action: "share", share: "aggregate" });
    act(() => {
      ws.emitJson({
        type: "error",
        code: "privacy_choice_required",
        purpose: "PUR-BIOMETRIC",
        reason: "missing_grant",
      });
    });
    expect(screen.getByRole("link", { name: m.privacyLinkLabel })).toHaveAttribute("href", "/privacy");

    act(() => {
      ws.emitJson({ type: "share_set", share: "aggregate" });
      ws.emitJson({ type: "group_update", group_avg: 70 });
    });
    expect(screen.queryByRole("link", { name: m.privacyLinkLabel })).not.toBeInTheDocument();
    expect(screen.getByTestId("together-room-band")).toHaveTextContent("70 / 100");

    // Change self-report share scope & send live calm/alert feelings over WS
    const selfReportCard = screen.getByRole("region", { name: m.selfReportHeading });
    fireEvent.click(within(selfReportCard).getByLabelText(m.scopeHostLabel));
    expect(ws.sent.at(-1)).toEqual({ action: "self_report_share", share: "host" });
    act(() => {
      ws.emitJson({ type: "self_report_share_set", share: "host" });
    });
    const calmGroup = screen.getByRole("group", { name: m.calmLabel });
    fireEvent.click(calmGroup.querySelectorAll("button")[3]);
    expect(ws.sent.at(-1)).toEqual({ action: "feeling", calm: 4 });
    const alertGroup = screen.getByRole("group", { name: m.alertLabel });
    fireEvent.click(alertGroup.querySelectorAll("button")[1]);
    expect(ws.sent.at(-1)).toEqual({ action: "feeling", alert: 2 });
    act(() => {
      ws.emitJson({
        type: "feeling_update",
        user_id: "u-host",
        calm: 4,
        alert: 2,
        group_calm: 3.5,
        group_alert: 2.5,
      });
    });
    expect(screen.getByTestId("together-calm-band")).toHaveTextContent("3.5 / 5");
    expect(screen.getByTestId("together-alert-band")).toHaveTextContent("2.5 / 5");

    // Presence-only participant drop keeps seat without polling status; explicit leave polls status
    const statusBeforeLeave = ws.sent.filter((item) => item.action === "status").length;
    act(() => {
      ws.emitJson({ type: "participant_joined", user_id: "u-guest", display_name: "Bram" });
      ws.emitJson({ type: "participant_left", user_id: "u-guest", left: false });
    });
    expect(ws.sent.filter((item) => item.action === "status")).toHaveLength(statusBeforeLeave);
    act(() => {
      ws.emitJson({ type: "participant_left", user_id: "u-guest", left: true });
    });
    expect(ws.sent.filter((item) => item.action === "status")).toHaveLength(statusBeforeLeave + 1);

    // Host responses overview renders permitted values and refreshes cleanly (including error handling)
    const hostPanel = screen.getByRole("region", { name: m.hostResponsesHeading });
    expect(await within(hostPanel).findByText(/Host overview note/)).toBeInTheDocument();
    expect(within(hostPanel).getByTestId("host-responses-evs-band")).toHaveTextContent("70 / 100");
    hostResponsesFail = true;
    fireEvent.click(within(hostPanel).getByRole("button", { name: m.hostResponsesRefresh }));
    expect(await within(hostPanel).findByRole("alert")).toHaveTextContent(m.hostResponsesError);
    hostResponsesFail = false;

    // Invite friend1
    fireEvent.submit(screen.getByRole("button", { name: m.inviteButton }).closest("form")!);
    expect(await screen.findByText(m.invitationSent)).toBeInTheDocument();

    // Host starts -> pauses -> resumes -> chats -> ends -> back to lobby
    fireEvent.click(screen.getByRole("button", { name: m.startButton }));
    expect(ws.sent.at(-1)).toEqual({ action: "start", lead_seconds: 5 });

    act(() => {
      ws.emitJson({
        type: "session_started",
        room_id: "r-host",
        protocol_id: "theta_6",
        server_ms: Date.now(),
        starts_at_ms: Date.now() + 5_000,
        countdown_ms: 5_000,
        position_ms: 0,
        paused_ms: 0,
        paused_at_ms: null,
      });
    });

    fireEvent.click(screen.getByRole("button", { name: m.pauseButton }));
    expect(ws.sent.at(-1)).toEqual({ action: "pause" });
    act(() => {
      ws.emitJson({
        type: "session_paused",
        room_id: "r-host",
        server_ms: Date.now(),
        starts_at_ms: Date.now() + 4_000,
        countdown_ms: 4_000,
        position_ms: 0,
        paused_ms: 0,
        paused_at_ms: Date.now(),
      });
    });

    fireEvent.click(screen.getByRole("button", { name: m.resumeButton }));
    expect(ws.sent.at(-1)).toEqual({ action: "resume" });
    act(() => {
      ws.emitJson({
        type: "session_resumed",
        room_id: "r-host",
        server_ms: Date.now(),
        starts_at_ms: Date.now() + 4_000,
        countdown_ms: 4_000,
        position_ms: 0,
        paused_ms: 0,
        paused_at_ms: null,
      });
    });

    const chatInput = screen.getByLabelText(m.chatPlaceholder);
    fireEvent.change(chatInput, { target: { value: "Hello circle" } });
    fireEvent.submit(chatInput.closest("form")!);
    expect(ws.sent.at(-1)).toEqual({ action: "chat", text: "Hello circle" });

    fireEvent.click(screen.getByRole("button", { name: m.endButton }));
    expect(ws.sent.at(-1)).toEqual({ action: "end" });
    act(() => {
      ws.emitJson({ type: "session_ended", room_id: "r-host", reason: null });
    });

      announceWithdrawal("PUR-BIOMETRIC");
      await waitFor(() => expect(within(sharingCard).getByRole("radio", { name: /Private/ })).toBeChecked());
      expect(screen.getByTestId("together-room-band")).toHaveTextContent("—");
      expect(within(selfReportCard).getByLabelText(m.scopeHostLabel)).toBeChecked();

      fireEvent.click(screen.getByRole("button", { name: m.backToLobby }));
      expect(await screen.findByText(m.createHeading)).toBeInTheDocument();
    } finally {
      restoreWs();
    }
  });

  it("joins by code and invitation, handles periodic pings, errors, leave (live + disconnected), and socket failures", async () => {
    vi.useFakeTimers();
    const sockets: FakeWebSocket[] = [];
    let failRoomFetch = false;
    let inviteMode: "false" | "throw" = "false";
    let leaveMode: "ok" | "false" | "throw" = "throw";
    let evsShareMode: "ok" | "false" | "biometric" | "throw" = "throw";
    let selfShareMode: "ok" | "false" | "throw" = "throw";
    let checkInMode: "ok" | "false" | "throw" = "throw";
    let roomFetchStatus: "waiting" | "active" = "waiting";
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) {
        return Promise.resolve(
          jsonRes({
            invitations: [
              { room_id: "r-inv", host_user_id: "host2", protocol_id: null, status: "waiting" },
            ],
          }),
        );
      }
      if (url.endsWith("/rooms/friends")) {
        return Promise.resolve(jsonRes({ rooms: [] }));
      }
      if (url.endsWith("/gamification/friends")) {
        return Promise.resolve(jsonRes({ friends: ["f1"], requested: [], incoming: [] }));
      }
      if (url.endsWith("/history")) {
        return Promise.resolve(jsonRes({ rooms: [] }));
      }
      if (url.endsWith("/invite")) {
        if (inviteMode === "throw") return Promise.reject(new Error("net"));
        return Promise.resolve(jsonRes({ error: "Room not found" }));
      }
      if (url.endsWith("/leave")) {
        if (leaveMode === "throw") return Promise.reject(new Error("net"));
        if (leaveMode === "false") return Promise.resolve(jsonRes({ left: false }));
        return Promise.resolve(jsonRes({ left: true, status: "waiting" }));
      }
      if (url.endsWith("/share")) {
        if (evsShareMode === "throw") return Promise.reject(new Error("net"));
        if (evsShareMode === "biometric") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                detail: {
                  code: "privacy_choice_required",
                  purpose: "PUR-BIOMETRIC",
                  reason: "missing_grant",
                },
              }),
              { status: 403, headers: { "Content-Type": "application/json" } },
            ),
          );
        }
        if (evsShareMode === "false") return Promise.resolve(jsonRes({ error: "Room not found" }));
        return Promise.resolve(jsonRes({ share: "host" }));
      }
      if (url.endsWith("/self-report-share")) {
        if (selfShareMode === "throw") return Promise.reject(new Error("net"));
        if (selfShareMode === "false") return Promise.resolve(jsonRes({ error: "Room not found" }));
        return Promise.resolve(jsonRes({ self_report_share: "host" }));
      }
      if (url.endsWith("/checkin")) {
        if (checkInMode === "throw") return Promise.reject(new Error("net"));
        if (checkInMode === "false") return Promise.resolve(jsonRes({ checked_in: false }));
        return Promise.resolve(jsonRes({ checked_in: true }));
      }
      if (failRoomFetch) return Promise.reject(new Error("offline"));
      return Promise.resolve(
        jsonRes({
          room_id: "r-inv",
          host_user_id: "guest1",
          protocol_id: "custom_unlisted",
          max_participants: 4,
          status: roomFetchStatus,
          join_code: null,
          started_at: null,
          paused_at: null,
          ended_at: null,
          paused_ms: 0,
          participants: [{ user_id: "guest1", display_name: "Bram" }],
        }),
      );
    });

    const restoreWs = stubWebSocket(sockets);

    try {
      render(
        <TogetherWorkspace
          account="guest1"
          defaultDisplayName="Bram"
          messages={m}
          loadProtocols={async () => []}
          activateStream={async () => ({ src: "/stream.wav", started: async () => {}, cancel: async () => {} })}
        />,
      );

      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Refresh lobby button
      fireEvent.click(screen.getByRole("button", { name: m.refreshLobby }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Join by code -> socket closes before opening (handshake drop), then retry -> server error frame
      const codeInput = screen.getByLabelText(m.joinCodeLabel);
      fireEvent.change(codeInput, { target: { value: "BAD123" } });
      fireEvent.submit(codeInput.closest("form")!);
      expect(sockets).toHaveLength(1);
      act(() => {
        sockets[0].emitClose();
      });

      fireEvent.submit(codeInput.closest("form")!);
      expect(sockets).toHaveLength(2);
      act(() => {
        sockets[1].emitOpen();
        vi.advanceTimersByTime(CLOCK_PING_INTERVAL_MS);
        sockets[1].emitJson({ type: "error", msg: "cannot join room" });
      });
      expect(screen.getByRole("alert")).toHaveTextContent("cannot join room");

      // Join invitation -> hydrate fails gracefully and keeps fallback room
      failRoomFetch = true;
      fireEvent.click(screen.getByRole("button", { name: m.joinInvitationButton }));
      expect(sockets).toHaveLength(3);
      const ws2 = sockets[2];
      act(() => {
        ws2.emitOpen();
        ws2.emitJson({
          type: "joined",
          room_id: "r-inv",
          status: null,
          server_ms: 1000,
          starts_at_ms: null,
          paused_at_ms: null,
          countdown_ms: null,
          position_ms: null,
          paused_ms: 0,
        });
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Live leave sends action: "leave", then server confirms "left" -> returns to lobby
      fireEvent.click(screen.getByRole("button", { name: m.leaveButton }));
      expect(ws2.sent.at(-1)).toEqual({ action: "leave" });
      act(() => ws2.emitJson({ type: "left", room_id: "r-inv" }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText(m.createHeading)).toBeInTheDocument();

      // Rejoin with successful hydration where guest1 is host & protocol is not in catalogue
      failRoomFetch = false;
      fireEvent.click(screen.getByRole("button", { name: m.joinInvitationButton }));
      const ws3 = sockets[3];
      act(() => {
        ws3.emitOpen();
        ws3.emitJson({
          type: "joined",
          room_id: "r-inv",
          status: "waiting",
          server_ms: 1000,
          starts_at_ms: null,
          paused_at_ms: null,
          countdown_ms: null,
          position_ms: null,
          paused_ms: 0,
        });
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getAllByText("custom_unlisted").length).toBeGreaterThan(0);

      // Invite returns false -> shows generic error
      fireEvent.submit(screen.getByRole("button", { name: m.inviteButton }).closest("form")!);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      // Invite throws -> shows generic error
      inviteMode = "throw";
      fireEvent.submit(screen.getByRole("button", { name: m.inviteButton }).closest("form")!);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Transition room to active before socket closes so check-in form is available
      roomFetchStatus = "active";
      act(() => {
        ws3.emitJson({
          type: "session_started",
          room_id: "r-inv",
          protocol_id: null,
          server_ms: Date.now(),
          starts_at_ms: Date.now(),
          countdown_ms: 0,
          position_ms: 0,
          paused_ms: 0,
          paused_at_ms: null,
        });
      });

      // Socket error & close -> leaving while disconnected uses POST /rooms/{id}/leave
      act(() => {
        ws3.emitError();
        ws3.emitClose();
      });

      // EVS share fallback over REST while disconnected (throw, biometric 403, false, ok)
      const evsCard = screen.getByRole("region", { name: m.sharingHeading });
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeHostLabel)));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      evsShareMode = "biometric";
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeAggregateLabel)));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(within(evsCard).getByRole("link", { name: m.privacyLinkLabel })).toHaveAttribute(
        "href",
        "/privacy",
      );

      evsShareMode = "false";
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeRoomLabel)));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getAllByRole("alert").some((el) => el.textContent?.includes(m.genericError))).toBe(true);

      evsShareMode = "ok";
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeHostLabel)));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(within(evsCard).getByLabelText(new RegExp(m.scopeHostLabel))).toBeChecked();

      // Self-report share fallback over REST while disconnected (throw, false, ok)
      const selfCard = screen.getByRole("region", { name: m.selfReportHeading });
      fireEvent.click(within(selfCard).getByLabelText(m.scopeHostLabel));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      selfShareMode = "false";
      fireEvent.click(within(selfCard).getByLabelText(m.scopeAggregateLabel));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      selfShareMode = "ok";
      fireEvent.click(within(selfCard).getByLabelText(m.scopeHostLabel));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(within(selfCard).getByLabelText(m.scopeHostLabel)).toBeChecked();

      // Check-in submit over REST (throw, false, ok)
      fireEvent.change(screen.getByLabelText(m.checkInNoteLabel), {
        target: { value: "Quiet" },
      });
      const saveCheckIn = screen.getByRole("button", { name: m.checkInSaveButton });
      fireEvent.submit(saveCheckIn.closest("form")!);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      checkInMode = "false";
      fireEvent.submit(saveCheckIn.closest("form")!);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      checkInMode = "ok";
      fireEvent.submit(saveCheckIn.closest("form")!);
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText(m.checkInSavedNotice)).toBeInTheDocument();

      // Failed REST leave keeps room mounted with error so user can retry
      fireEvent.click(screen.getByRole("button", { name: m.leaveButton }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: m.leaveButton })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: m.reconnectButton })).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(m.genericError);

      // Unrecognised REST leave payload also keeps room mounted with error
      leaveMode = "false";
      fireEvent.click(screen.getByRole("button", { name: m.leaveButton }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("button", { name: m.leaveButton })).toBeInTheDocument();

      // Chromium covers the live socket. Hold a disconnected REST reply past
      // withdrawal here because its delivery order cannot be forced on a real network.
      const late = Promise.withResolvers<Response>();
      vi.spyOn(globalThis, "fetch").mockImplementationOnce(() => late.promise);
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeRoomLabel)));
      await act(async () => {
        const delivered = Promise.withResolvers<void>();
        const stop = onWithdrawal("PUR-BIOMETRIC", delivered.resolve);
        announceWithdrawal("PUR-BIOMETRIC");
        await delivered.promise;
        stop();
        late.resolve(jsonRes({ share: "room" }));
      });
      expect(within(evsCard).getByRole("radio", { name: /Private/ })).toBeChecked();
      expect(within(evsCard).getByRole("link", { name: m.privacyLinkLabel })).toBeVisible();

      // Confirmed REST leave clears room and returns to lobby (and ignores late REST share replies)
      let resolveLateEvsShare!: (res: Response) => void;
      let resolveLateShare!: (res: Response) => void;
      evsShareMode = "ok";
      selfShareMode = "ok";
      vi.spyOn(globalThis, "fetch")
        .mockImplementationOnce(
          () =>
            new Promise<Response>((resolve) => {
              resolveLateEvsShare = resolve;
            }),
        )
        .mockImplementationOnce(
          () =>
            new Promise<Response>((resolve) => {
              resolveLateShare = resolve;
            }),
        );
      fireEvent.click(within(evsCard).getByLabelText(new RegExp(m.scopeRoomLabel)));
      fireEvent.click(within(selfCard).getByLabelText(m.scopeRoomLabel));

      leaveMode = "ok";
      fireEvent.click(screen.getByRole("button", { name: m.leaveButton }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText(m.createHeading)).toBeInTheDocument();

      resolveLateEvsShare(jsonRes({ share: "room" }));
      resolveLateShare(jsonRes({ self_report_share: "room" }));
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText(m.createHeading)).toBeInTheDocument();
    } finally {
      restoreWs();
    }
  });

  it("handles protocol and lobby load rejections cleanly", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("down"));
    render(
      <TogetherWorkspace
        account="u-err"
        defaultDisplayName="Err"
        messages={m}
        loadProtocols={() => Promise.reject(new Error("down"))}
      />,
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(m.genericError);
  });

  it("replaces pending lobby and guest room reads after withdrawal", async () => {
    // The real room chain cannot reliably hold the lobby and join reads
    // across two separate withdrawals. Capture their actual abort signals here.
    const requests: Array<{ url: string; signal: RequestInit["signal"] }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      requests.push({ url: String(input), signal: init?.signal });
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("cancelled")));
      });
    });
    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    try {
      render(<TogetherWorkspace account="guest" defaultDisplayName="Guest" messages={m}
        loadProtocols={async () => PROTOCOLS} />);
      await waitFor(() => expect(requests).toHaveLength(4));
      announceWithdrawal("PUR-BIOMETRIC");
      await waitFor(() => expect(requests).toHaveLength(8));
      expect(requests.slice(0, 4).every(({ signal }) => signal?.aborted)).toBe(true);
      fireEvent.change(screen.getByLabelText(m.joinCodeLabel), { target: { value: "K7XQ2M" } });
      fireEvent.submit(screen.getByLabelText(m.joinCodeLabel).closest("form")!);
      act(() => {
        sockets[0].emitOpen();
        sockets[0].emitJson({ type: "joined", room_id: "r-slow", status: "waiting" });
      });
      const reads = () => requests.filter(({ url }) => url.endsWith("/rooms/r-slow"));
      await waitFor(() => expect(reads()).toHaveLength(1));
      announceWithdrawal("PUR-BIOMETRIC");
      await waitFor(() => expect(reads()).toHaveLength(2));
      expect(reads().map(({ signal }) => signal?.aborted)).toEqual([true, false]);
      expect(sockets[0].sent.at(-1)).toEqual({ action: "status" });
    } finally {
      restoreWs();
    }
  });

  it("ignores late protocol, lobby and room-hydration settlements after unmount", async () => {
    let resolveProtocols!: (value: readonly Protocol[]) => void;
    let rejectProtocols!: (reason: Error) => void;
    const requests: {
      url: string;
      signal: RequestInit["signal"];
      response: PromiseWithResolvers<Response>;
    }[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const response = Promise.withResolvers<Response>();
      requests.push({ url: String(input), signal: init?.signal, response });
      return response.promise;
    });

    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    try {
      const view1 = render(
        <TogetherWorkspace
          account="u-unmount-1"
          defaultDisplayName="Ada"
          messages={m}
          loadProtocols={() =>
            new Promise<readonly Protocol[]>((resolve) => {
              resolveProtocols = resolve;
            })
          }
        />,
      );
      // Start joining a room so fetchRoomSnapshot is in flight when unmounted
      fireEvent.change(screen.getByLabelText(m.joinCodeLabel), { target: { value: "K7XQ2M" } });
      fireEvent.submit(screen.getByLabelText(m.joinCodeLabel).closest("form")!);
      act(() => {
        sockets[0].emitOpen();
        sockets[0].emitJson({
          type: "joined",
          room_id: "r-slow",
          status: "waiting",
          server_ms: 1000,
          starts_at_ms: null,
          paused_at_ms: null,
          countdown_ms: null,
          position_ms: null,
          paused_ms: 0,
        });
      });
      await waitFor(() => expect(requests).toHaveLength(5));
      const room = requests.find(({ url }) => url.endsWith("/rooms/r-slow"));
      expect(room).toBeDefined();
      view1.unmount();
      expect(requests.map(({ signal }) => signal?.aborted)).toEqual(Array(5).fill(true));
      await act(async () => {
        resolveProtocols(PROTOCOLS);
        for (const request of requests.splice(0)) {
          request.response.resolve(jsonRes(request === room ? {
            room_id: "r-slow",
            host_user_id: "u-unmount-1",
            protocol_id: null,
            max_participants: 4,
            status: "waiting",
            join_code: null,
            participants: [],
          } : { invitations: [], rooms: [], friends: [] }));
        }
      });
    } finally {
      restoreWs();
    }

    const view2 = render(
      <TogetherWorkspace
        account="u-unmount-2"
        defaultDisplayName="Ada"
        messages={m}
        loadProtocols={() =>
          new Promise<readonly Protocol[]>((_, reject) => {
            rejectProtocols = reject;
          })
        }
      />,
    );
    await waitFor(() => expect(requests).toHaveLength(4));
    view2.unmount();
    expect(requests.map(({ signal }) => signal?.aborted)).toEqual(Array(4).fill(true));
    await act(async () => {
      rejectProtocols(new Error("late"));
      for (const request of requests) request.response.reject(new Error("late"));
    });
  });

  it("pauses audio on unexpected close, auto-reconnects by room_id with bounded backoff, updates timeline, and offers manual reconnect", async () => {
    vi.useFakeTimers();
    const now = 1_700_000_000_000;
    vi.setSystemTime(now);

    let isPaused = true;
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(() => {
      isPaused = false;
      return Promise.resolve();
    });
    const pauseSpy = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {
      isPaused = true;
    });
    Object.defineProperty(HTMLMediaElement.prototype, "paused", {
      configurable: true,
      get: () => isPaused,
    });

    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    let currentStatus: "active" | "paused" = "active";
    let currentPausedAt: string | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      const url = String(input);
      if (url.endsWith("/rooms/invitations")) return Promise.resolve(jsonRes({ invitations: [] }));
      if (url.endsWith("/rooms/friends")) return Promise.resolve(jsonRes({ rooms: [] }));
      if (url.endsWith("/gamification/friends")) {
        return Promise.resolve(jsonRes({ friends: [], requested: [], incoming: [] }));
      }
      if (url.endsWith("/history")) {
        return Promise.resolve(jsonRes({ rooms: [] }));
      }
      return Promise.resolve(
        jsonRes({
          room_id: "r-rec",
          host_user_id: "host1",
          protocol_id: "theta_6",
          max_participants: 6,
          status: currentStatus,
          join_code: "K7XQ2M",
          started_at: new Date(now - 5_000).toISOString(),
          paused_at: currentPausedAt,
          ended_at: null,
          paused_ms: 0,
          participants: [{ user_id: "host1", display_name: "Ada" }],
        }),
      );
    });

    try {
      render(
        <TogetherWorkspace
          account="host1"
          defaultDisplayName="Ada"
          messages={m}
          loadProtocols={async () => PROTOCOLS}
          activateStream={async () => ({
            src: "/api/v1/stream/audio?token=sync",
            started: async () => {},
            cancel: async () => {},
          })}
        />,
      );
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });

      // Open room as host and start playback immediately
      fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);
      expect(sockets).toHaveLength(1);
      act(() => {
        sockets[0].emitOpen();
        sockets[0].emitJson({
          type: "room_created",
          room_id: "r-rec",
          protocol_id: "theta_6",
          max_participants: 6,
          join_code: "K7XQ2M",
        });
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Unexpected drop -> audio pauses immediately and enters bounded-backoff reconnecting state
      act(() => {
        sockets[0].emitClose();
      });
      expect(pauseSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText(m.wsReconnecting)).toBeInTheDocument();
      expect(screen.getByText(m.disconnectedAudioPaused)).toBeInTheDocument();

      // Advance first backoff step -> reconnect socket sends join by room_id and receives paused timeline
      currentStatus = "paused";
      currentPausedAt = new Date(now + 1_000).toISOString();
      act(() => {
        vi.advanceTimersByTime(RECONNECT_BACKOFF_MS[0]);
      });
      expect(sockets).toHaveLength(2);
      const reconnWs = sockets[1];
      act(() => {
        reconnWs.emitOpen();
      });
      expect(reconnWs.sent[1]).toEqual({
        action: "join",
        room_id: "r-rec",
        display_name: "Ada",
      });
      act(() => {
        reconnWs.emitJson({
          type: "joined",
          room_id: "r-rec",
          status: "paused",
          server_ms: now + 1_000,
          starts_at_ms: now - 5_000,
          paused_at_ms: now + 1_000,
          countdown_ms: 0,
          position_ms: 6_000,
          paused_ms: 0,
        });
      });
      await act(async () => {
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByText(m.wsConnected)).toBeInTheDocument();
      expect(screen.getByText("Paused · 0:06")).toBeInTheDocument();
      expect(screen.getByTestId("host-join-code")).toHaveTextContent("K7XQ2M");

      // Joined immediately requests status once; first 15 s tick sends ping only; second 15 s tick (30 s) polls status again
      expect(reconnWs.sent.filter((item) => item.action === "status")).toHaveLength(1);
      act(() => {
        vi.advanceTimersByTime(CLOCK_PING_INTERVAL_MS);
      });
      expect(reconnWs.sent.filter((item) => item.action === "status")).toHaveLength(1);
      act(() => {
        vi.advanceTimersByTime(CLOCK_PING_INTERVAL_MS);
      });
      expect(reconnWs.sent.filter((item) => item.action === "status")).toHaveLength(2);

      // A normal server error AFTER joined must NOT disable auto-reconnect on a future drop
      act(() => {
        reconnWs.emitJson({ type: "error", msg: "only the host can end" });
      });
      expect(screen.getByRole("alert")).toHaveTextContent("only the host can end");

      // Accept-then-close server (onopen without joined) must STILL hit the 4-retry bound
      for (const delay of RECONNECT_BACKOFF_MS) {
        act(() => {
          sockets[sockets.length - 1].emitClose();
        });
        expect(screen.getByText(m.wsReconnecting)).toBeInTheDocument();
        act(() => {
          vi.advanceTimersByTime(delay);
        });
        act(() => {
          sockets[sockets.length - 1].emitOpen();
        });
      }
      const exhaustedCount = sockets.length;
      act(() => {
        sockets[sockets.length - 1].emitClose();
      });
      expect(screen.getByText(m.wsDisconnected)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(sockets).toHaveLength(exhaustedCount);

      // Manual Reconnect button retries cleanly; a server refusal stops auto-retry on close
      fireEvent.click(screen.getByRole("button", { name: m.reconnectButton }));
      expect(sockets).toHaveLength(exhaustedCount + 1);
      const manualWs = sockets[sockets.length - 1];
      act(() => {
        manualWs.emitOpen();
        manualWs.emitJson({ type: "error", msg: "cannot join room" });
        manualWs.emitClose();
      });
      expect(screen.getByRole("alert")).toHaveTextContent("cannot join room");
      expect(screen.getByText(m.wsDisconnected)).toBeInTheDocument();
      act(() => {
        vi.advanceTimersByTime(60_000);
      });
      expect(sockets).toHaveLength(exhaustedCount + 1);
    } finally {
      restoreWs();
    }
  });

  it("adapts protocol/intensity over WebSocket when online and falls back to REST when offline", async () => {
    const m = togetherMessages("en");
    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    let adaptCall = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/invitations")) return Promise.resolve(jsonRes({ invitations: [] }));
      if (url.endsWith("/friends")) return Promise.resolve(jsonRes({ rooms: [], friends: [] }));
      if (url.endsWith("/history")) return Promise.resolve(jsonRes({ rooms: [] }));
      if (url.endsWith("/rooms/r-adapt/responses")) {
        return Promise.resolve(
          jsonRes({
            room_id: "r-adapt",
            status: "active",
            group_avg: 70,
            group_sync: 0.6,
            group_calm: 4.0,
            group_alert: 3.5,
            participants: [{ user_id: "host1", display_name: "Ada", evs_score: 70, calm: 4, alert: 3, note: null }],
          }),
        );
      }
      if (url.endsWith("/rooms/r-adapt/adapt") && init?.method === "POST") {
        adaptCall += 1;
        if (adaptCall === 1) {
          return Promise.resolve(
            jsonRes({
              adapted: true,
              protocol_id: "alpha_10",
              intensity: 0.7,
              server_ms: Date.now(),
              starts_at_ms: Date.now() + 5_000,
              countdown_ms: 5_000,
              position_ms: 0,
              paused_ms: 0,
              paused_at_ms: null,
            }),
          );
        }
        if (adaptCall === 2) return Promise.resolve(jsonRes({ adapted: false }));
        return Promise.reject(new Error("network down"));
      }
      if (url.endsWith("/rooms/r-adapt")) {
        return Promise.resolve(
          jsonRes({
            room_id: "r-adapt",
            host_user_id: "host1",
            protocol_id: "theta_6",
            intensity: 1.0,
            max_participants: 6,
            join_code: "K7XQ2M",
            status: "active",
            started_at: new Date(Date.now() - 5_000).toISOString(),
            paused_at: null,
            ended_at: null,
            paused_ms: 0,
            participants: [{ user_id: "host1", display_name: "Ada", evs_score: null, share: "none", self_report_share: "none" }],
          }),
        );
      }
      return Promise.resolve(jsonRes({}));
    });

    try {
      render(
        <TogetherWorkspace
          account="host1"
          defaultDisplayName="Ada"
          messages={m}
          loadProtocols={async () => PROTOCOLS}
          activateStream={async () => ({
            src: "/api/v1/stream/audio?token=ad",
            started: async () => {},
            cancel: async () => {},
          })}
        />,
      );
      await waitFor(() => expect(screen.getByRole("button", { name: m.createButton })).toBeEnabled());
      fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);
      act(() => {
        sockets[0].emitOpen();
        sockets[0].emitJson({
          type: "room_created",
          room_id: "r-adapt",
          protocol_id: "theta_6",
          max_participants: 6,
          join_code: "K7XQ2M",
        });
      });

      const adaptRegion = await screen.findByRole("region", { name: m.adaptHeading });
      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptProtocolLabel), {
        target: { value: "alpha_10" },
      });
      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptIntensityLabel), {
        target: { value: "1.2" },
      });
      fireEvent.click(within(adaptRegion).getByRole("button", { name: m.adaptApplyButton }));
      expect(sockets[0].sent.at(-1)).toEqual({
        action: "adapt",
        protocol_id: "alpha_10",
        intensity: 1.2,
        lead_seconds: 5,
      });

      // Server confirms over WS; room sync band also arrives
      act(() => {
        sockets[0].emitJson({
          type: "session_adapted",
          room_id: "r-adapt",
          status: "active",
          protocol_id: "alpha_10",
          intensity: 1.2,
          server_ms: Date.now(),
          starts_at_ms: Date.now() + 5_000,
          countdown_ms: 5_000,
          position_ms: 0,
          paused_ms: 0,
        });
        sockets[0].emitJson({ type: "group_sync", group_sync: 0.8 });
      });
      expect(screen.getByTestId("together-room-sync")).toHaveTextContent("+0.8");
      expect(screen.getByTestId("together-room-intensity")).toHaveTextContent("1.2×");

      // Drop socket -> REST fallback applies, refuses, and handles network error
      act(() => {
        sockets[0].emitClose();
      });
      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptIntensityLabel), {
        target: { value: "0.7" },
      });
      fireEvent.click(within(adaptRegion).getByRole("button", { name: m.adaptApplyButton }));
      await waitFor(() =>
        expect(screen.getByTestId("together-room-intensity")).toHaveTextContent("0.7×"),
      );

      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptIntensityLabel), {
        target: { value: "1.1" },
      });
      fireEvent.click(within(adaptRegion).getByRole("button", { name: m.adaptApplyButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptIntensityLabel), {
        target: { value: "1.3" },
      });
      fireEvent.click(within(adaptRegion).getByRole("button", { name: m.adaptApplyButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      // Protocol-only adaptation (no intensity key)
      fireEvent.change(within(adaptRegion).getByLabelText(m.adaptProtocolLabel), {
        target: { value: "theta_6" },
      });
      fireEvent.click(within(adaptRegion).getByRole("button", { name: m.adaptApplyButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));
    } finally {
      restoreWs();
    }
  });

  it("handles host room deletion (WS + REST fallback) and past room host delete / member seat removal", async () => {
    const m = togetherMessages("en");
    const sockets: FakeWebSocket[] = [];
    const restoreWs = stubWebSocket(sockets);
    let deleteMode: "ok" | "false" | "throw" = "ok";
    let pastRooms = [
      {
        room_id: "r-past-host",
        host_user_id: "host1",
        protocol_id: "alpha_10",
        created_at: "2026-11-23T08:00:00Z",
        started_at: "2026-11-23T08:01:00Z",
        ended_at: "2026-11-23T08:15:00Z",
        members: 2,
        seat: null,
        group_avg: 70,
        group_sync: 0.5,
        group_calm: 4.0,
        group_alert: 3.5,
      },
      {
        room_id: "r-past-seat",
        host_user_id: "other-host",
        protocol_id: "theta_6",
        created_at: "2026-11-23T07:00:00Z",
        started_at: "2026-11-23T07:01:00Z",
        ended_at: "2026-11-23T07:20:00Z",
        members: 2,
        seat: { user_id: "host1", display_name: "Ada", evs_score: 75, calm: 4, alert: 3, note: "mine" },
        group_avg: null,
        group_sync: null,
        group_calm: null,
        group_alert: null,
      },
    ];

    vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
      const url = String(input);
      if (url.endsWith("/invitations")) return Promise.resolve(jsonRes({ invitations: [] }));
      if (url.endsWith("/friends")) return Promise.resolve(jsonRes({ rooms: [], friends: [] }));
      if (url.endsWith("/history")) return Promise.resolve(jsonRes({ rooms: pastRooms }));
      if (url.endsWith("/rooms/r-past-host") && init?.method === "DELETE") {
        if (deleteMode === "throw") return Promise.reject(new Error("down"));
        if (deleteMode === "false") return Promise.resolve(jsonRes({ deleted: false }));
        pastRooms = pastRooms.filter((r) => r.room_id !== "r-past-host");
        return Promise.resolve(jsonRes({ deleted: true }));
      }
      if (url.endsWith("/rooms/r-past-seat/leave") && init?.method === "POST") {
        pastRooms = pastRooms.filter((r) => r.room_id !== "r-past-seat");
        return Promise.resolve(jsonRes({ left: true }));
      }
      if (url.endsWith("/rooms/r-del") && init?.method === "DELETE") {
        if (deleteMode === "throw") return Promise.reject(new Error("down"));
        if (deleteMode === "false") return Promise.resolve(jsonRes({ deleted: false }));
        return Promise.resolve(jsonRes({ deleted: true }));
      }
      if (url.endsWith("/rooms/r-del/responses")) {
        return Promise.resolve(
          jsonRes({ room_id: "r-del", status: "waiting", group_avg: null, group_sync: null, group_calm: null, group_alert: null, participants: [] }),
        );
      }
      if (url.endsWith("/rooms/r-del")) {
        return Promise.resolve(
          jsonRes({
            room_id: "r-del",
            host_user_id: "host1",
            protocol_id: "theta_6",
            intensity: 1,
            max_participants: 4,
            join_code: "DEL123",
            status: "waiting",
            started_at: null,
            paused_at: null,
            ended_at: null,
            paused_ms: 0,
            participants: [{ user_id: "host1", display_name: "Ada" }],
          }),
        );
      }
      return Promise.resolve(jsonRes({}));
    });

    try {
      render(
        <TogetherWorkspace
          account="host1"
          defaultDisplayName="Ada"
          messages={m}
          loadProtocols={async () => PROTOCOLS}
          activateStream={async () => ({
            src: "/api/v1/stream/audio?token=del",
            started: async () => {},
            cancel: async () => {},
          })}
        />,
      );

      // Past rooms panel shows both rooms; handle false, error, then successful host delete & member seat removal
      const historyRegion = await screen.findByRole("region", { name: m.pastRoomsHeading });
      deleteMode = "false";
      fireEvent.click(await within(historyRegion).findByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.deleteRoomConfirmButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      deleteMode = "throw";
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.deleteRoomConfirmButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      deleteMode = "ok";
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.deleteRoomConfirmButton }));
      await waitFor(() =>
        expect(within(historyRegion).queryByRole("button", { name: m.deleteRoomButton })).not.toBeInTheDocument(),
      );

      fireEvent.click(within(historyRegion).getByRole("button", { name: m.removeSeatButton }));
      fireEvent.click(within(historyRegion).getByRole("button", { name: m.removeSeatConfirmButton }));
      await waitFor(() => expect(screen.getByText(m.noPastRooms)).toBeInTheDocument());

      // Open a waiting room -> delete over WS -> room_deleted returns to lobby
      fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);
      act(() => {
        sockets[0].emitOpen();
        sockets[0].emitJson({
          type: "room_created",
          room_id: "r-del",
          protocol_id: "theta_6",
          max_participants: 4,
          join_code: "DEL123",
        });
      });
      fireEvent.click(await screen.findByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomConfirmButton }));
      expect(sockets[0].sent.at(-1)).toEqual({ action: "delete" });
      act(() => {
        sockets[0].emitJson({ type: "room_deleted", room_id: "r-del" });
      });
      await screen.findByRole("button", { name: m.createButton });
      expect(screen.getByText(m.roomDeletedNotice)).toBeInTheDocument();

      // Open another waiting room -> drop socket -> delete falls back to REST (false, throw, true)
      fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);
      act(() => {
        sockets[1].emitOpen();
        sockets[1].emitJson({
          type: "room_created",
          room_id: "r-del",
          protocol_id: "theta_6",
          max_participants: 4,
          join_code: "DEL123",
        });
        sockets[1].emitClose();
      });

      deleteMode = "false";
      fireEvent.click(await screen.findByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomConfirmButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      deleteMode = "throw";
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomConfirmButton }));
      await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(m.genericError));

      deleteMode = "ok";
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
      fireEvent.click(screen.getByRole("button", { name: m.deleteRoomConfirmButton }));
      await screen.findByRole("button", { name: m.createButton });
    } finally {
      restoreWs();
    }
  });
});
