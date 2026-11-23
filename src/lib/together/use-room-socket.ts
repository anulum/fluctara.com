// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Managed /ws/group socket lifecycle, clock pings and bounded reconnect hook
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import type { ActiveRoomSnapshot, TogetherSocketState } from "@/components/together/RoomView";
import { reduceTogetherFrame, type TogetherSessionState } from "./room-reducer";
import { parseTogetherServerFrame, togetherWsUrl } from "./socket";

/** Interval in milliseconds between periodic NTP `ping` probes over `/ws/group`. */
export const CLOCK_PING_INTERVAL_MS = 15_000;

/** Bounded backoff delays (milliseconds) before automatic `/ws/group` reconnect stops. */
export const RECONNECT_BACKOFF_MS = [1_000, 2_000, 5_000, 10_000] as const;

/** Options passed from `TogetherWorkspace` into the `/ws/group` connection hook. */
export interface UseTogetherRoomSocketOptions {
  /** Signed-in account identifier. */
  account: string;
  /** Default display name pre-filled from the signed-in account. */
  defaultDisplayName: string;
  /** Caller-safe fallback error text on transport failure. */
  genericError: string;
  /** Session state setter owned by the workspace. */
  setSession: Dispatch<SetStateAction<TogetherSessionState>>;
  /** Busy flag setter owned by the workspace. */
  setBusy: Dispatch<SetStateAction<boolean>>;
  /** Fetch the scoped REST snapshot after room creation or join. */
  hydrateRoom: (roomId: string, fallbackJoinCode: string | null) => void;
  /** Abort any in-flight room hydration request before closing the socket. */
  onAbortHydration: () => void;
  /** Trigger a lobby refresh after leaving a room. */
  onRefreshLobby: () => void;
  /** Called when the server announces the active room was deleted by its host. */
  onRoomDeleted?: () => void;
}

/** Control surface returned by {@link useTogetherRoomSocket}. */
export interface TogetherRoomSocketHandle {
  /** Current WebSocket lifecycle state for UI indicators and audio gating. */
  readonly socketState: TogetherSocketState;
  /** Open `/ws/group` and send an initial `create` or `join` action. */
  readonly openRoomSocket: (
    initialAction: Record<string, unknown>,
    displayName: string,
    isReconnect?: boolean,
  ) => void;
  /** Cancel timers, close any live socket, and clear active-room tracking. */
  readonly closeSocket: () => void;
  /** Cancel pending reconnect timers and detach any socket before a REST leave fallback. */
  readonly detachBeforeRestLeave: () => void;
  /** Send a JSON action frame if the socket is open; returns `false` when offline. */
  readonly sendAction: (payload: Record<string, unknown>) => boolean;
  /** Reset backoff attempts and manually reconnect to `roomId` by id. */
  readonly reconnectRoom: (roomId: string) => void;
}

function sendJson(socket: WebSocket | null, payload: Record<string, unknown>): boolean {
  if (!socket || socket.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(payload));
  return true;
}

/**
 * Own one `/ws/group` WebSocket lifecycle: NTP clock pings, 30-second released-band status
 * polls, bounded exponential-backoff reconnect by `room_id`, and validated frame dispatch.
 *
 * @param options Account context, state setters and hydration/lobby hooks from the workspace.
 * @returns Reactive socket status plus actions to open, send, reconnect and tear down.
 */
export function useTogetherRoomSocket({
  account,
  defaultDisplayName,
  genericError,
  setSession,
  setBusy,
  hydrateRoom,
  onAbortHydration,
  onRefreshLobby,
  onRoomDeleted,
}: UseTogetherRoomSocketOptions): TogetherRoomSocketHandle {
  const [socketState, setSocketState] = useState<TogetherSocketState>("disconnected");

  const socketRef = useRef<WebSocket | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef(0);
  const awaitingJoinRef = useRef(false);
  const activeRoomRef = useRef<{ roomId: string; displayName: string } | null>(null);
  const activeDisplayNameRef = useRef(defaultDisplayName);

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
    onAbortHydration();
    activeRoomRef.current = null;
    awaitingJoinRef.current = false;
    reconnectAttemptRef.current = 0;
    clearTimers();
    detachSocket();
    setSocketState("disconnected");
  }, [clearTimers, detachSocket, onAbortHydration]);

  const detachBeforeRestLeave = useCallback(() => {
    clearTimers();
    detachSocket();
    setSocketState("disconnected");
  }, [clearTimers, detachSocket]);

  useEffect(() => {
    return () => {
      closeSocket();
    };
  }, [closeSocket]);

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
          let pingCount = 0;
          pingTimerRef.current = window.setInterval(() => {
            pingCount += 1;
            sendJson(socket, { action: "ping", t0: Date.now() });
            if (pingCount % 2 === 0 && activeRoomRef.current) {
              sendJson(socket, { action: "status" });
            }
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
              intensity: 1,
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
              myEvsShare: "none",
              mySelfReportShare: "none",
              groupAvg: null,
              groupSync: null,
              groupCalm: null,
              groupAlert: null,
              endedReason: null,
            };
            setSession((prev) => ({
              ...prev,
              room: initialRoom,
              chatEntries: [],
              error: null,
              biometricChoiceNeeded: false,
            }));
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
                protocolId: frame.protocolId ?? same?.protocolId ?? null,
                intensity: frame.intensity ?? same?.intensity ?? 1,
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
                myEvsShare: same?.myEvsShare ?? "none",
                mySelfReportShare: same?.mySelfReportShare ?? "none",
                groupAvg: same?.groupAvg ?? null,
                groupSync: same?.groupSync ?? null,
                groupCalm: same?.groupCalm ?? null,
                groupAlert: same?.groupAlert ?? null,
                endedReason: null,
              };
              return {
                ...prev,
                room: nextRoom,
                chatEntries: same ? prev.chatEntries : [],
                error: null,
                biometricChoiceNeeded: false,
              };
            });
            hydrateRoom(frame.roomId, null);
            sendJson(socket, { action: "status" });
            return;
          }

          if (frame.type === "session_ended") {
            activeRoomRef.current = null;
            sendJson(socket, { action: "status" });
          }
          if (
            frame.type === "share_set" ||
            frame.type === "self_report_share_set" ||
            (frame.type === "participant_left" && frame.left)
          ) {
            sendJson(socket, { action: "status" });
          }
          if (frame.type === "error") {
            setBusy(false);
            if (awaitingJoinRef.current) {
              awaitingJoinRef.current = false;
              activeRoomRef.current = null;
            }
          }
          if (frame.type === "left" || frame.type === "room_deleted") {
            setBusy(false);
            closeSocket();
            onRefreshLobby();
            if (frame.type === "room_deleted") {
              onRoomDeleted?.();
            }
          }

          setSession((prev) => reduceTogetherFrame(prev, frame, Date.now()));
        };

        socket.onerror = () => {
          setBusy(false);
          setSession((prev) => ({ ...prev, error: genericError }));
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
    [
      account,
      clearTimers,
      closeSocket,
      detachSocket,
      genericError,
      hydrateRoom,
      onRefreshLobby,
      onRoomDeleted,
      setBusy,
      setSession,
    ],
  );

  const sendAction = useCallback(
    (payload: Record<string, unknown>) => sendJson(socketRef.current, payload),
    [],
  );

  const reconnectRoom = useCallback(
    (roomId: string) => {
      const memberName = activeDisplayNameRef.current;
      reconnectAttemptRef.current = 0;
      activeRoomRef.current = { roomId, displayName: memberName };
      openRoomSocket(
        { action: "join", room_id: roomId, display_name: memberName },
        memberName,
        true,
      );
    },
    [openRoomSocket],
  );

  return {
    socketState,
    openRoomSocket,
    closeSocket,
    detachBeforeRestLeave,
    sendAction,
    reconnectRoom,
  };
}
