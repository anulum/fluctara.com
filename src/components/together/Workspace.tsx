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
import { BiometricChoiceRequired } from "@/lib/privacy-choice";
import type { PreparedAudio } from "@/lib/shared-audio-player";
import {
  fetchHostRoomResponses,
  fetchRoomSnapshot,
  inviteFriendToRoom,
  leaveRoomOverRest,
  loadTogetherLobby,
  setEvsShareOverRest,
  setSelfReportShareOverRest,
  submitRoomCheckIn,
  type HostRoomResponsesSnapshot,
  type RoomCheckInInput,
  type TogetherLobbyData,
} from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import {
  INITIAL_TOGETHER_STATE,
  applyLocalCheckIn,
  mergeHydratedRoom,
  type TogetherSessionState,
} from "@/lib/together/room-reducer";
import {
  CLOCK_PING_INTERVAL_MS,
  RECONNECT_BACKOFF_MS,
  useTogetherRoomSocket,
} from "@/lib/together/use-room-socket";
import type { ShareScope } from "./ParticipantsCard";
import { LobbyPanels, type CreateRoomInput } from "./LobbyPanels";
import { RoomView } from "./RoomView";

export { CLOCK_PING_INTERVAL_MS, RECONNECT_BACKOFF_MS };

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

/**
 * Own one authenticated account lifetime in `/session/together`: lobby discovery,
 * room creation/joining, REST fallbacks for leave/sharing/check-in, and view routing
 * between the lobby and active collective room.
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
  const [session, setSession] = useState<TogetherSessionState>(INITIAL_TOGETHER_STATE);
  const [hostResponses, setHostResponses] = useState<HostRoomResponsesSnapshot | null>(null);
  const [hostResponsesLoading, setHostResponsesLoading] = useState(false);
  const [hostResponsesError, setHostResponsesError] = useState<{
    roomId: string;
    message: string;
  } | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const hostResponsesAbortRef = useRef<AbortController | null>(null);

  const abortHydration = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    hostResponsesAbortRef.current?.abort();
    hostResponsesAbortRef.current = null;
  }, []);

  const refreshLobby = useCallback(() => {
    setLobbyRefresh((n) => n + 1);
  }, []);

  const hydrateRoom = useCallback((roomId: string, fallbackJoinCode: string | null) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    void fetchRoomSnapshot(roomId, controller.signal)
      .then((snapshot) => {
        setSession((prev) => mergeHydratedRoom(prev, roomId, snapshot, fallbackJoinCode));
      })
      .catch(() => {
        // Keep the initial WebSocket room snapshot when REST hydration is unavailable.
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
  }, []);

  const fetchAndStoreHostResponses = useCallback(
    (roomId: string, controller: AbortController) => {
      void fetchHostRoomResponses(roomId, controller.signal)
        .then((snapshot) => {
          setHostResponses(snapshot);
          setHostResponsesError(null);
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setHostResponsesError({ roomId, message: m.hostResponsesError });
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) {
            setHostResponsesLoading(false);
          }
        });
    },
    [m.hostResponsesError],
  );

  const loadHostResponses = useCallback(
    (roomId: string) => {
      hostResponsesAbortRef.current?.abort();
      const controller = new AbortController();
      hostResponsesAbortRef.current = controller;
      setHostResponsesLoading(true);
      setHostResponsesError(null);
      fetchAndStoreHostResponses(roomId, controller);
    },
    [fetchAndStoreHostResponses],
  );

  const {
    socketState,
    openRoomSocket,
    closeSocket,
    detachBeforeRestLeave,
    sendAction,
    reconnectRoom,
  } = useTogetherRoomSocket({
    account,
    defaultDisplayName,
    genericError: m.genericError,
    setSession,
    setBusy,
    hydrateRoom,
    onAbortHydration: abortHydration,
    onRefreshLobby: refreshLobby,
  });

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
    if (sendAction({ action: "leave" })) {
      return;
    }
    detachBeforeRestLeave();
    setBusy(true);
    const controller = new AbortController();
    void leaveRoomOverRest(roomId, controller.signal)
      .then((confirmed) => {
        if (!confirmed) {
          setSession((prev) => ({ ...prev, error: m.genericError }));
          return;
        }
        closeSocket();
        setSession((prev) => ({
          ...prev,
          room: null,
          chatEntries: [],
          error: null,
          biometricChoiceNeeded: false,
        }));
        refreshLobby();
      })
      .catch(() => {
        setSession((prev) => ({ ...prev, error: m.genericError }));
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const handleEvsShare = (roomId: string, scope: ShareScope) => {
    if (sendAction({ action: "share", share: scope })) {
      return;
    }
    const controller = new AbortController();
    void setEvsShareOverRest(roomId, scope, controller.signal)
      .then((confirmed) => {
        if (!confirmed) {
          setSession((prev) => ({ ...prev, error: m.genericError }));
          return;
        }
        setSession((prev) =>
          prev.room?.roomId === roomId
            ? {
                ...prev,
                room: { ...prev.room, myEvsShare: confirmed },
                biometricChoiceNeeded: false,
                error: null,
              }
            : prev,
        );
      })
      .catch((error: unknown) => {
        if (error instanceof BiometricChoiceRequired) {
          setSession((prev) => ({ ...prev, biometricChoiceNeeded: true }));
          return;
        }
        setSession((prev) => ({ ...prev, error: m.genericError }));
      });
  };

  const handleSelfReportShare = (roomId: string, scope: ShareScope) => {
    if (sendAction({ action: "self_report_share", share: scope })) {
      return;
    }
    const controller = new AbortController();
    void setSelfReportShareOverRest(roomId, scope, controller.signal)
      .then((confirmed) => {
        if (!confirmed) {
          setSession((prev) => ({ ...prev, error: m.genericError }));
          return;
        }
        setSession((prev) =>
          prev.room?.roomId === roomId
            ? { ...prev, room: { ...prev.room, mySelfReportShare: confirmed }, error: null }
            : prev,
        );
      })
      .catch(() => {
        setSession((prev) => ({ ...prev, error: m.genericError }));
      });
  };

  const handleSendFeeling = (calm: number | null, alert: number | null) => {
    const payload: Record<string, unknown> = { action: "feeling" };
    if (calm !== null) payload.calm = calm;
    if (alert !== null) payload.alert = alert;
    sendAction(payload);
  };

  const handleSubmitCheckIn = async (roomId: string, input: RoomCheckInInput): Promise<boolean> => {
    const controller = new AbortController();
    try {
      const ok = await submitRoomCheckIn(roomId, input, controller.signal);
      if (!ok) {
        setSession((prev) => ({ ...prev, error: m.genericError }));
        return false;
      }
      setSession((prev) => applyLocalCheckIn(prev, roomId, account, input));
      hydrateRoom(roomId, null);
      sendAction({ action: "status" });
      return true;
    } catch {
      setSession((prev) => ({ ...prev, error: m.genericError }));
      return false;
    }
  };

  const handleBackToLobby = () => {
    closeSocket();
    setSession((prev) => ({
      ...prev,
      room: null,
      chatEntries: [],
      error: null,
      biometricChoiceNeeded: false,
    }));
    refreshLobby();
  };

  const activeRoom = session.room;
  const activeHostRoom = activeRoom && activeRoom.hostUserId === account ? activeRoom : null;
  const activeHostRoomId = activeHostRoom?.roomId ?? null;
  const activeHostRoomStatus = activeHostRoom?.timeline.status ?? null;

  useEffect(() => {
    if (!activeHostRoomId) {
      hostResponsesAbortRef.current?.abort();
      hostResponsesAbortRef.current = null;
      return;
    }
    hostResponsesAbortRef.current?.abort();
    const controller = new AbortController();
    hostResponsesAbortRef.current = controller;
    fetchAndStoreHostResponses(activeHostRoomId, controller);
    return () => {
      controller.abort();
    };
  }, [activeHostRoomId, activeHostRoomStatus, fetchAndStoreHostResponses]);

  const visibleHostResponses =
    activeHostRoomId && hostResponses?.roomId === activeHostRoomId ? hostResponses : null;
  const visibleHostResponsesError =
    activeHostRoomId && hostResponsesError?.roomId === activeHostRoomId
      ? hostResponsesError.message
      : null;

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
          onStart={(leadSeconds) => sendAction({ action: "start", lead_seconds: leadSeconds })}
          onPause={() => sendAction({ action: "pause" })}
          onResume={() => sendAction({ action: "resume" })}
          onEnd={() => sendAction({ action: "end" })}
          onLeave={() => handleLeave(activeRoom.roomId)}
          onInvite={(friendId) => handleInvite(activeRoom.roomId, friendId)}
          onSendChat={(text) => sendAction({ action: "chat", text })}
          onBackToLobby={handleBackToLobby}
          biometricChoiceNeeded={session.biometricChoiceNeeded}
          onChangeEvsShare={(scope: ShareScope) => handleEvsShare(activeRoom.roomId, scope)}
          onChangeSelfReportShare={(scope: ShareScope) =>
            handleSelfReportShare(activeRoom.roomId, scope)
          }
          onSendFeeling={handleSendFeeling}
          onSubmitCheckIn={(input) => handleSubmitCheckIn(activeRoom.roomId, input)}
          hostResponses={visibleHostResponses}
          hostResponsesLoading={hostResponsesLoading}
          hostResponsesError={visibleHostResponsesError}
          onRefreshHostResponses={() => loadHostResponses(activeRoom.roomId)}
          onReconnect={() => reconnectRoom(activeRoom.roomId)}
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
          onRefresh={refreshLobby}
          messages={m}
        />
      )}
    </div>
  );
}
