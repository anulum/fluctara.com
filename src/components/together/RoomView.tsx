// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Active room view composing synchronised audio, host controls, roster and chat
"use client";

import { useEffect, useState } from "react";
import type { Protocol } from "@/lib/api";
import type { PreparedAudio } from "@/lib/shared-audio-player";
import {
  computeSynchronisedTimeline,
  estimatedServerNowMs,
  type ClockFilterState,
  type RoomTimelineInput,
} from "@/lib/together/clock";
import type {
  AdaptRoomInput,
  HostRoomResponsesSnapshot,
  RoomCheckInInput,
} from "@/lib/together/client";
import type { TogetherMessages } from "@/lib/together/messages";
import { HostAdaptCard } from "./HostAdaptCard";
import { HostResponsesPanel } from "./HostResponsesPanel";
import { HostRoomControls } from "./HostRoomControls";
import { ParticipantsCard, type RoomMemberItem, type ShareScope } from "./ParticipantsCard";
import { ResponseSharingCard } from "./ResponseSharingCard";
import { RoomChatPanel, type TogetherChatEntry } from "./RoomChatPanel";
import { SelfReportCard } from "./SelfReportCard";
import { SyncedAudioDeck } from "./SyncedAudioDeck";

/** WebSocket connectivity state displayed in the active room header. */
export type TogetherSocketState = "connecting" | "connected" | "reconnecting" | "disconnected";

/** View model for the active collective listening room. */
export interface ActiveRoomSnapshot {
  /** Unique room identifier. */
  readonly roomId: string;
  /** Account identifier of the room host. */
  readonly hostUserId: string;
  /** Protocol identifier, or `null` when none was chosen. */
  readonly protocolId: string | null;
  /** Playback intensity multiplier in `[0.5, 1.5]` (default `1.0`). */
  readonly intensity: number;
  /** Maximum capacity (2–10). */
  readonly maxParticipants: number;
  /** Host-only six-character join code, or `null` for non-host members. */
  readonly joinCode: string | null;
  /** Timeline fields used to compute countdown and playback position. */
  readonly timeline: RoomTimelineInput;
  /** Seated participants with any server-permitted EVS scores. */
  readonly participants: readonly RoomMemberItem[];
  /** Signed-in viewer's active EVS sharing scope (`none` by default). */
  readonly myEvsShare: ShareScope;
  /** Signed-in viewer's active self-report sharing scope (`none` by default). */
  readonly mySelfReportShare: ShareScope;
  /** Released 5-point room EVS band visible to the signed-in viewer, or `null`. */
  readonly groupAvg: number | null;
  /** Released 0.1-point room synchrony band (−1 to 1) visible to the signed-in viewer, or `null`. */
  readonly groupSync: number | null;
  /** Released 0.5-point room calm band visible to the signed-in viewer, or `null`. */
  readonly groupCalm: number | null;
  /** Released 0.5-point room alert band visible to the signed-in viewer, or `null`. */
  readonly groupAlert: number | null;
  /** Optional end reason reported by the server (e.g. `"host_left"`). */
  readonly endedReason: string | null;
}

/** Props for the active collective room screen. */
export interface RoomViewProps {
  /** Signed-in account identifier. */
  accountId: string;
  /** Current room snapshot. */
  room: ActiveRoomSnapshot;
  /** Human-readable title for the room's protocol. */
  protocolName: string;
  /** Protocol duration in minutes for stream preparation. */
  durationMinutes: number;
  /** Rolling NTP clock filter state. */
  clock: ClockFilterState;
  /** WebSocket connectivity state. */
  socketState: TogetherSocketState;
  /** Confirmed friend account identifiers available to invite. */
  friends: readonly string[];
  /** Chat messages received in this room. */
  chatEntries: readonly TogetherChatEntry[];
  /** True while a room action is in flight. */
  busy: boolean;
  /** Host starts the waiting room with `leadSeconds` countdown (2–30). */
  onStart: (leadSeconds: number) => void;
  /** Host pauses the running room. */
  onPause: () => void;
  /** Host resumes the paused room. */
  onResume: () => void;
  /** Host ends the room for everyone. */
  onEnd: () => void;
  /** Current user leaves the room. */
  onLeave: () => void;
  /** Host invites a confirmed friend. */
  onInvite: (friendId: string) => Promise<boolean>;
  /** Send a chat message over the room socket. */
  onSendChat: (text: string) => void;
  /** Return to the lobby once the room ends. */
  onBackToLobby: () => void;
  /** True when the server refused EVS sharing because `PUR-BIOMETRIC` is not granted. */
  biometricChoiceNeeded: boolean;
  /** Change the signed-in participant's EVS sharing scope over `/ws/group`. */
  onChangeEvsShare: (scope: ShareScope) => void;
  /** Change the signed-in participant's self-report sharing scope. */
  onChangeSelfReportShare: (scope: ShareScope) => void;
  /** Send an in-session calm/alert feeling update over `/ws/group`. */
  onSendFeeling: (calm: number | null, alert: number | null) => void;
  /** Submit a session or post-session check-in over REST. */
  onSubmitCheckIn: (input: RoomCheckInInput) => Promise<boolean>;
  /** Latest host-only responses snapshot, or `null` before first fetch / for non-hosts. */
  hostResponses?: HostRoomResponsesSnapshot | null;
  /** True while the host responses panel is refreshing. */
  hostResponsesLoading?: boolean;
  /** Caller-safe error notice for the host responses panel, or `null`. */
  hostResponsesError?: string | null;
  /** Refresh the host-only responses overview from `GET /rooms/{id}/responses`. */
  onRefreshHostResponses?: () => void;
  /** Loaded protocol catalogue for live host adaptation. */
  protocols?: readonly Protocol[];
  /** Adapt a running or paused room's protocol or intensity (host only). */
  onAdapt?: (input: AdaptRoomInput) => void;
  /** Delete a waiting or ended room whole (host only). */
  onDelete?: () => void;
  /** Manually reconnect a dropped room WebSocket after automatic retries end. */
  onReconnect?: () => void;
  /** Localised UI strings. */
  messages: TogetherMessages;
  /** Optional clock reader override for deterministic tests. */
  nowMs?: () => number;
  /** Optional stream activator override passed through to `SyncedAudioDeck`. */
  activateStream?: (
    protocolId: string,
    durationS: number,
    signal: AbortSignal,
  ) => Promise<PreparedAudio>;
}

/**
 * Render the active collective room: status header, synchronised audio deck,
 * host/leave controls, participant roster and room chat.
 *
 * @param props Room snapshot, clock filter, socket state, callbacks and localised labels.
 * @returns The active room workspace.
 */
export function RoomView({
  accountId,
  room,
  protocolName,
  durationMinutes,
  clock,
  socketState,
  friends,
  chatEntries,
  busy,
  onStart,
  onPause,
  onResume,
  onEnd,
  onLeave,
  onInvite,
  onSendChat,
  onBackToLobby,
  biometricChoiceNeeded,
  onChangeEvsShare,
  onChangeSelfReportShare,
  onSendFeeling,
  onSubmitCheckIn,
  hostResponses = null,
  hostResponsesLoading = false,
  hostResponsesError = null,
  onRefreshHostResponses,
  protocols = [],
  onAdapt,
  onDelete,
  onReconnect,
  messages: m,
  nowMs = Date.now,
  activateStream,
}: RoomViewProps) {
  const [tick, setTick] = useState(0);
  const isActive = room.timeline.status === "active";

  useEffect(() => {
    if (!isActive) return;
    const handle = window.setInterval(() => {
      setTick((value) => value + 1);
    }, 250);
    return () => window.clearInterval(handle);
  }, [isActive]);

  // Read `tick` explicitly so each 250 ms active tick recomputes timeline position.
  const currentLocalMs = nowMs() + tick * 0;
  const serverNow = estimatedServerNowMs(currentLocalMs, clock.offsetMs);
  const computed = computeSynchronisedTimeline(room.timeline, serverNow);
  const isHost = room.hostUserId === accountId;
  const selfMember = room.participants.find((member) => member.userId === accountId);

  const socketLabel =
    socketState === "connected"
      ? m.wsConnected
      : socketState === "reconnecting"
        ? m.wsReconnecting
        : socketState === "connecting"
          ? m.wsConnecting
          : m.wsDisconnected;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
        <span className="font-medium">{protocolName}</span>
        <div className="flex items-center gap-3">
          <span role="status" className="text-xs text-muted">
            {socketLabel}
          </span>
          {socketState === "disconnected" && room.timeline.status !== "ended" && onReconnect && (
            <button
              type="button"
              onClick={onReconnect}
              className="min-h-9 rounded-lg border border-border px-3 text-xs font-medium hover:border-accent"
            >
              {m.reconnectButton}
            </button>
          )}
        </div>
      </div>

      {room.endedReason === "host_left" && (
        <p role="status" className="rounded-lg border border-border bg-surface p-3 text-sm">
          {m.hostLeftNotice}
        </p>
      )}

      <SyncedAudioDeck
        accountId={accountId}
        protocolId={room.protocolId}
        protocolName={protocolName}
        durationMinutes={durationMinutes}
        phase={computed.phase}
        positionMs={computed.positionMs}
        countdownMs={computed.countdownMs}
        offsetMs={clock.offsetMs}
        bestRttMs={clock.bestRttMs}
        intensity={room.intensity}
        connected={socketState === "connected"}
        messages={m}
        activateStream={activateStream}
      />

      <HostRoomControls
        isHost={isHost}
        joinCode={room.joinCode}
        status={room.timeline.status}
        friends={friends}
        busy={busy}
        onStart={onStart}
        onPause={onPause}
        onResume={onResume}
        onEnd={onEnd}
        onLeave={onLeave}
        onInvite={onInvite}
        onBackToLobby={onBackToLobby}
        onDelete={onDelete}
        messages={m}
      />

      {isHost &&
        onAdapt &&
        (room.timeline.status === "active" || room.timeline.status === "paused") && (
          <HostAdaptCard
            currentProtocolId={room.protocolId}
            currentIntensity={room.intensity}
            protocols={protocols}
            busy={busy}
            onAdapt={onAdapt}
            messages={m}
          />
        )}

      <ResponseSharingCard
        evsShare={room.myEvsShare}
        groupAvg={room.groupAvg}
        groupSync={room.groupSync}
        biometricChoiceNeeded={biometricChoiceNeeded}
        onChangeEvsShare={onChangeEvsShare}
        messages={m}
      />

      <SelfReportCard
        key={room.roomId}
        selfReportShare={room.mySelfReportShare}
        myCalm={selfMember?.calm ?? null}
        myAlert={selfMember?.alert ?? null}
        myNote={selfMember?.note ?? null}
        groupCalm={room.groupCalm}
        groupAlert={room.groupAlert}
        roomStatus={room.timeline.status}
        connected={socketState === "connected"}
        onChangeSelfReportShare={onChangeSelfReportShare}
        onSendFeeling={onSendFeeling}
        onSubmitCheckIn={onSubmitCheckIn}
        messages={m}
      />

      {isHost && onRefreshHostResponses && (
        <HostResponsesPanel
          snapshot={hostResponses}
          loading={hostResponsesLoading}
          error={hostResponsesError}
          onRefresh={onRefreshHostResponses}
          messages={m}
        />
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <ParticipantsCard
          participants={room.participants}
          maxParticipants={room.maxParticipants}
          hostUserId={room.hostUserId}
          currentUserId={accountId}
          messages={m}
        />
        <RoomChatPanel
          entries={chatEntries}
          canSend={socketState === "connected" && room.timeline.status !== "ended"}
          onSend={onSendChat}
          messages={m}
        />
      </div>
    </div>
  );
}
