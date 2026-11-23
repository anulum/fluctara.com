// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-owned /session/together workspace coordinator
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, type Protocol } from "@/lib/api";
import type { PreparedAudio } from "@/lib/shared-audio-player";
import {
  fetchRoomSnapshot,
  inviteFriendToRoom,
  leaveRoomOverRest,
  loadTogetherLobby,
  type TogetherLobbyData,
} from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import {
  INITIAL_TOGETHER_STATE,
  reduceTogetherFrame,
  type TogetherSessionState,
} from "@/lib/together/room-reducer";
import { parseTogetherServerFrame, togetherWsUrl } from "@/lib/together/socket";
import { LobbyPanels, type CreateRoomInput } from "./LobbyPanels";
import {
  RoomView,
  type ActiveRoomSnapshot,
  type TogetherSocketState,
} from "./RoomView";

/** Interval in milliseconds between periodic NTP `ping` probes over `/ws/group`. */
export const CLOCK_PING_INTERVAL_MS = 15_000;

/** Bounded backoff delays (milliseconds) before automatic `/ws/group` reconnect stops. */
export const RECONNECT_BACKOFF_MS = [1_000, 2_000, 5_000, 10_000] as const;

/** Props for the account-scoped collective listening workspace. */
export interface TogetherWorkspaceProps {
  /** Signed-in account identifier (changing this remounts the workspace cleanly). */
  account: string;
  /** Default display name pre-filled from the signed-in account. */
  defaultDisplayName: string;
  /** Localised UI strings. */
  messages: TogetherMessages;
  /** Optional protocol catalogue loader override for deterministic tests. */
  loadProtocols?: () => Promise<readonly Protocol[]>;
  /** Optional stream activator override passed through to `RoomView`. */
  activateStream?: (
    protocolId: string,
    durationS: number,
    signal: AbortSignal,
  ) => Promise<PreparedAudio>;
}

const EMPTY_LOBBY: TogetherLobbyData = {
  invitations: [],
  friendRooms: [],
  friends: [],
};

async function defaultLoadProtocols(): Promise<readonly Protocol[]> {
  const response = await api.protocols();
  return [...response.protocols].sort((a, b) => b.popularity_score - a.popularity_score);
}

function sendJson(socket: WebSocket | null, payload: Record<string, unknown>): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(payload));
  return true;
}

/**
 * Own one authenticated account lifetime in `/session/together`: lobby discovery,
 * cookie-authenticated `/ws/group` clock sync, room creation/joining, host controls
 * and synchronised playback with presence only (no biometric readings).
 *
 * @param props Signed-in account metadata, localised messages and optional test hooks.
 * @returns The lobby or active collective room view.
 */
export function TogetherWorkspace({
  account,
  defaultDisplayName,
  messages: m,
  loadProtocols = defaultLoadProtocols,
  activateStream,
}: TogetherWorkspaceProps) {
  const [protocols, setProtocols] = useState<readonly Protocol[]>([]);
  const [loadingProtocols, setLoadingProtocols] = useState(true);
  const [lobby, setLobby] = useState<TogetherLobbyData>(EMPTY_LOBBY);
  const [lobbyRefresh, setLobbyRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [socketState, setSocketState] = useState<TogetherSocketState>("disconnected");
  const [session, setSession] = useState<TogetherSessionState>(INITIAL_TOGETHER_STATE);

  const socketRef = useRef<WebSocket | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const awaitingJoinRef = useRef(false);
  const activeRoomRef = useRef<{ roomId: string; displayName: string } | null>(null);
  const activeDisplayNameRef = useRef(defaultDisplayName);
  const abortRef = useRef<AbortController | null>(null);

  const clearTimers = useCallback(() => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current);
      pingTimerRef.current = null;
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
  }, []);

  const detachSocket = useCallback(() => {
    const existing = socketRef.current;
    socketRef.current = null;
    if (existing) {
      existing.onopen = null;
      existing.onmessage = null;
      existing.onerror = null;
      existing.onclose = null;
      existing.close();
    }
  }, []);

  const closeSocket = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    activeRoomRef.current = null;
    awaitingJoinRef.current = false;
    reconnectAttemptRef.current = 0;
    clearTimers();
    detachSocket();
    setSocketState("disconnected");
  }, [clearTimers, detachSocket]);

  useEffect(() => {
    let active = true;
    void loadProtocols()
      .then((items) => {
        if (active) setProtocols(items);
      })
      .catch(() => {
        if (active) setSession((prev) => ({ ...prev, error: m.genericError }));
      })
      .finally(() => {
        if (active) setLoadingProtocols(false);
      });
    return () => {
      active = false;
    };
  }, [loadProtocols, m.genericError]);

  useEffect(() => {
    const controller = new AbortController();
    void loadTogetherLobby(controller.signal)
      .then((data) => {
        setLobby(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setSession((prev) => ({ ...prev, error: m.genericError }));
      });
    return () => controller.abort();
  }, [account, lobbyRefresh, m.genericError]);

  useEffect(() => {
    return () => {
      closeSocket();
    };
  }, [closeSocket]);

  const hydrateRoom = useCallback((roomId: string, fallbackJoinCode: string | null) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void fetchRoomSnapshot(roomId, controller.signal)
      .then((snapshot) => {
        setSession((prev) => ({
          ...prev,
          room: {
            ...snapshot,
            joinCode: snapshot.joinCode ?? prev.room?.joinCode ?? fallbackJoinCode,
          },
          error: null,
        }));
      })
      .catch(() => {
        // Keep the initial WebSocket room snapshot when REST hydration is unavailable.
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
  }, []);

  const openRoomSocket = useCallback(
    (initialAction: Record<string, unknown>, displayName: string, isReconnect = false) => {
      const connect = (
        action: Record<string, unknown>,
        memberName: string,
        reconnecting: boolean,
      ) => {
        if (reconnecting) {
          clearTimers();
          detachSocket();
        } else {
          closeSocket();
        }
        activeDisplayNameRef.current = memberName;
        setBusy(true);
        setSocketState(reconnecting ? "reconnecting" : "connecting");
        setSession((prev) => ({ ...prev, error: null }));

        const socket = new WebSocket(togetherWsUrl());
        socketRef.current = socket;

        socket.onopen = () => {
          awaitingJoinRef.current = true;
          setSocketState("connected");
          sendJson(socket, { action: "ping", t0: Date.now() });
          sendJson(socket, action);
          pingTimerRef.current = window.setInterval(() => {
            sendJson(socket, { action: "ping", t0: Date.now() });
          }, CLOCK_PING_INTERVAL_MS);
        };

        socket.onmessage = (event: MessageEvent) => {
          let parsedJson: unknown;
          try {
            parsedJson = JSON.parse(String(event.data));
          } catch {
            return;
          }
          const frame = parseTogetherServerFrame(parsedJson);
          if (!frame) return;

          if (frame.type === "room_created") {
            awaitingJoinRef.current = false;
            reconnectAttemptRef.current = 0;
            activeRoomRef.current = { roomId: frame.roomId, displayName: memberName };
            const initialRoom: ActiveRoomSnapshot = {
              roomId: frame.roomId,
              hostUserId: account,
              protocolId: frame.protocolId,
              maxParticipants: frame.maxParticipants,
              joinCode: frame.joinCode,
              timeline: {
                status: "waiting",
                startsAtMs: null,
                pausedAtMs: null,
                endedAtMs: null,
                pausedMs: 0,
              },
              participants: [{ userId: account, displayName: memberName }],
              endedReason: null,
            };
            setSession((prev) => ({ ...prev, room: initialRoom, chatEntries: [], error: null }));
            hydrateRoom(frame.roomId, frame.joinCode);
            return;
          }

          if (frame.type === "joined") {
            awaitingJoinRef.current = false;
            reconnectAttemptRef.current = 0;
            activeRoomRef.current = { roomId: frame.roomId, displayName: memberName };
            setSession((prev) => {
              const same = prev.room?.roomId === frame.roomId ? prev.room : null;
              const nextRoom: ActiveRoomSnapshot = {
                roomId: frame.roomId,
                hostUserId: same?.hostUserId ?? "",
                protocolId: same?.protocolId ?? null,
                maxParticipants: same?.maxParticipants ?? 10,
                joinCode: same?.joinCode ?? null,
                timeline: {
                  status: frame.status ?? "waiting",
                  startsAtMs: frame.timing.startsAtMs,
                  pausedAtMs: frame.timing.pausedAtMs,
                  endedAtMs: null,
                  pausedMs: frame.timing.pausedMs,
                  fallbackPositionMs: frame.timing.positionMs,
                },
                participants: same?.participants ?? [{ userId: account, displayName: memberName }],
                endedReason: null,
              };
              return {
                ...prev,
                room: nextRoom,
                chatEntries: same ? prev.chatEntries : [],
                error: null,
              };
            });
            hydrateRoom(frame.roomId, null);
            return;
          }

          if (frame.type === "session_ended") {
            activeRoomRef.current = null;
          }
          if (frame.type === "error") {
            setBusy(false);
            if (awaitingJoinRef.current) {
              awaitingJoinRef.current = false;
              activeRoomRef.current = null;
            }
          }
          if (frame.type === "left") {
            setBusy(false);
            closeSocket();
            setLobbyRefresh((n) => n + 1);
          }

          setSession((prev) => reduceTogetherFrame(prev, frame, Date.now()));
        };

        socket.onerror = () => {
          setBusy(false);
          setSession((prev) => ({ ...prev, error: m.genericError }));
        };

        socket.onclose = () => {
          clearTimers();
          setBusy(false);
          const target = activeRoomRef.current;
          if (target && reconnectAttemptRef.current < RECONNECT_BACKOFF_MS.length) {
            const delay = RECONNECT_BACKOFF_MS[reconnectAttemptRef.current];
            reconnectAttemptRef.current += 1;
            setSocketState("reconnecting");
            reconnectTimerRef.current = window.setTimeout(() => {
              connect(
                { action: "join", room_id: target.roomId, display_name: target.displayName },
                target.displayName,
                true,
              );
            }, delay);
            return;
          }
          setSocketState("disconnected");
        };
      };

      connect(initialAction, displayName, isReconnect);
    },
    [account, clearTimers, closeSocket, detachSocket, hydrateRoom, m.genericError],
  );

  const handleCreate = (input: CreateRoomInput) => {
    openRoomSocket(
      {
        action: "create",
        protocol_id: input.protocolId,
        max_participants: input.maxParticipants,
        visibility: input.visibility,
        display_name: input.displayName,
      },
      input.displayName,
    );
  };

  const handleJoinByCode = (code: string, displayName: string) => {
    openRoomSocket({ action: "join", code, display_name: displayName }, displayName);
  };

  const handleJoinById = (roomId: string, displayName: string) => {
    openRoomSocket({ action: "join", room_id: roomId, display_name: displayName }, displayName);
  };

  const handleInvite = async (roomId: string, friendId: string): Promise<boolean> => {
    const controller = new AbortController();
    try {
      const ok = await inviteFriendToRoom(roomId, friendId, controller.signal);
      if (!ok) setSession((prev) => ({ ...prev, error: m.genericError }));
      return ok;
    } catch {
      setSession((prev) => ({ ...prev, error: m.genericError }));
      return false;
    }
  };

  const handleLeave = (roomId: string) => {
    if (sendJson(socketRef.current, { action: "leave" })) {
      return;
    }
    clearTimers();
    detachSocket();
    setSocketState("disconnected");
    setBusy(true);
    const controller = new AbortController();
    void leaveRoomOverRest(roomId, controller.signal)
      .then((confirmed) => {
        if (!confirmed) {
          setSession((prev) => ({ ...prev, error: m.genericError }));
          return;
        }
        closeSocket();
        setSession((prev) => ({ ...prev, room: null, chatEntries: [], error: null }));
        setLobbyRefresh((n) => n + 1);
      })
      .catch(() => {
        setSession((prev) => ({ ...prev, error: m.genericError }));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const handleBackToLobby = () => {
    closeSocket();
    setSession((prev) => ({ ...prev, room: null, chatEntries: [], error: null }));
    setLobbyRefresh((n) => n + 1);
  };

  const handleManualReconnect = (roomId: string) => {
    const memberName = activeDisplayNameRef.current;
    reconnectAttemptRef.current = 0;
    activeRoomRef.current = { roomId, displayName: memberName };
    openRoomSocket(
      { action: "join", room_id: roomId, display_name: memberName },
      memberName,
      true,
    );
  };

  const activeRoom = session.room;
  const activeProtocol = activeRoom?.protocolId
    ? protocols.find((item) => item.id === activeRoom.protocolId) ?? null
    : null;
  const protocolName = activeProtocol?.name ?? activeRoom?.protocolId ?? "—";
  const durationMinutes = activeProtocol?.total_duration_minutes ?? 10;

  return (
    <div className="space-y-5">
      {session.error && (
        <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-400">
          {session.error}
        </p>
      )}

      {activeRoom ? (
        <RoomView
          accountId={account}
          room={activeRoom}
          protocolName={protocolName}
          durationMinutes={durationMinutes}
          clock={session.clock}
          socketState={socketState}
          friends={lobby.friends}
          chatEntries={session.chatEntries}
          busy={busy}
          onStart={(leadSeconds) => sendJson(socketRef.current, { action: "start", lead_seconds: leadSeconds })}
          onPause={() => sendJson(socketRef.current, { action: "pause" })}
          onResume={() => sendJson(socketRef.current, { action: "resume" })}
          onEnd={() => sendJson(socketRef.current, { action: "end" })}
          onLeave={() => handleLeave(activeRoom.roomId)}
          onInvite={(friendId) => handleInvite(activeRoom.roomId, friendId)}
          onSendChat={(text) => sendJson(socketRef.current, { action: "chat", text })}
          onBackToLobby={handleBackToLobby}
          onReconnect={() => handleManualReconnect(activeRoom.roomId)}
          messages={m}
          activateStream={activateStream}
        />
      ) : (
        <LobbyPanels
          defaultDisplayName={defaultDisplayName}
          protocols={protocols}
          loadingProtocols={loadingProtocols}
          invitations={lobby.invitations}
          friendRooms={lobby.friendRooms}
          busy={busy}
          onCreate={handleCreate}
          onJoinByCode={handleJoinByCode}
          onJoinById={handleJoinById}
          onRefresh={() => setLobbyRefresh((n) => n + 1)}
          messages={m}
        />
      )}
    </div>
  );
}
