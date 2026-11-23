// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for RoomView active room composition and 250 ms timeline ticker
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { RoomView, type ActiveRoomSnapshot } from "./RoomView";

afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("RoomView", () => {
  const m = togetherMessages("en");
  const noop = vi.fn();
  const noopInvite = vi.fn(() => Promise.resolve(true));

  const activeRoom: ActiveRoomSnapshot = {
    roomId: "r1",
    hostUserId: "host1",
    protocolId: null,
    intensity: 1,
    maxParticipants: 4,
    joinCode: "K7XQ2M",
    timeline: {
      status: "active",
      startsAtMs: 10_000,
      pausedAtMs: null,
      endedAtMs: null,
      pausedMs: 0,
    },
    participants: [
      { userId: "host1", displayName: "Ada" },
      { userId: "guest2", displayName: "Bram" },
    ],
    myEvsShare: "none",
    mySelfReportShare: "none",
    groupAvg: null,
    groupSync: null,
    groupCalm: null,
    groupAlert: null,
    endedReason: null,
  };

  it("ticks through countdown into synchronised playback and shows socket states and host-left notice", () => {
    vi.useFakeTimers();
    let clockNow = 6_000;

    const { rerender } = render(
      <RoomView
        accountId="host1"
        room={activeRoom}
        protocolName="Alpha Calm"
        durationMinutes={10}
        clock={{ samples: [{ offsetMs: 1_000, rttMs: 20 }], offsetMs: 1_000, bestRttMs: 20 }}
        socketState="connecting"
        friends={[]}
        chatEntries={[]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={noopInvite}
        onSendChat={noop}
        onBackToLobby={noop}
        biometricChoiceNeeded={false}
        onChangeEvsShare={noop}
        onChangeSelfReportShare={noop}
        onSendFeeling={noop}
        onSubmitCheckIn={noopInvite}
        hostResponses={{
          roomId: "r1",
          status: "active",
          groupAvg: 70,
          groupSync: 0.4,
          groupCalm: 3.5,
          groupAlert: null,
          participants: [{ userId: "host1", displayName: "Ada", evsScore: 70, calm: 4, alert: 3, note: "Ready" }],
        }}
        onRefreshHostResponses={noop}
        onAdapt={noop}
        messages={m}
        nowMs={() => clockNow}
      />,
    );

    expect(screen.getByRole("region", { name: m.hostResponsesHeading })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: m.adaptHeading })).toBeInTheDocument();

    // Server now is 6000 + 1000 = 7000 -> 3s countdown before startsAtMs=10000
    expect(screen.getByText("Starting in 0:03")).toBeInTheDocument();
    expect(screen.getByText(m.wsConnecting)).toBeInTheDocument();

    // Advance local clock past start and tick interval
    clockNow = 14_000;
    act(() => {
      vi.advanceTimersByTime(250);
    });
    // Server now is 15000 -> 5s into playback
    expect(screen.getByText("Playing · 0:05")).toBeInTheDocument();

    // Connected state and host-left ended room
    rerender(
      <RoomView
        accountId="guest2"
        room={{
          ...activeRoom,
          joinCode: null,
          timeline: {
            status: "ended",
            startsAtMs: 10_000,
            pausedAtMs: null,
            endedAtMs: 15_000,
            pausedMs: 0,
          },
          endedReason: "host_left",
        }}
        protocolName="Alpha Calm"
        durationMinutes={10}
        clock={{ samples: [], offsetMs: 0, bestRttMs: null }}
        socketState="connected"
        friends={[]}
        chatEntries={[]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={noopInvite}
        onSendChat={noop}
        onBackToLobby={noop}
        biometricChoiceNeeded={false}
        onChangeEvsShare={noop}
        onChangeSelfReportShare={noop}
        onSendFeeling={noop}
        onSubmitCheckIn={noopInvite}
        messages={m}
      />,
    );
    expect(screen.getByText(m.wsConnected)).toBeInTheDocument();
    expect(screen.getByText(m.hostLeftNotice)).toBeInTheDocument();
    expect(screen.getByText("Ended · 0:05")).toBeInTheDocument();

    // Reconnecting socket label
    rerender(
      <RoomView
        accountId="guest2"
        room={{ ...activeRoom, timeline: { ...activeRoom.timeline, status: "waiting" } }}
        protocolName="Alpha Calm"
        durationMinutes={10}
        clock={{ samples: [], offsetMs: 0, bestRttMs: null }}
        socketState="reconnecting"
        friends={[]}
        chatEntries={[]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={noopInvite}
        onSendChat={noop}
        onBackToLobby={noop}
        biometricChoiceNeeded={false}
        onChangeEvsShare={noop}
        onChangeSelfReportShare={noop}
        onSendFeeling={noop}
        onSubmitCheckIn={noopInvite}
        messages={m}
      />,
    );
    expect(screen.getByText(m.wsReconnecting)).toBeInTheDocument();

    // Disconnected socket label + manual Reconnect button when room is open
    const onReconnect = vi.fn();
    rerender(
      <RoomView
        accountId="guest2"
        room={{ ...activeRoom, timeline: { ...activeRoom.timeline, status: "waiting" } }}
        protocolName="Alpha Calm"
        durationMinutes={10}
        clock={{ samples: [], offsetMs: 0, bestRttMs: null }}
        socketState="disconnected"
        friends={[]}
        chatEntries={[]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={noopInvite}
        onSendChat={noop}
        onBackToLobby={noop}
        biometricChoiceNeeded={false}
        onChangeEvsShare={noop}
        onChangeSelfReportShare={noop}
        onSendFeeling={noop}
        onSubmitCheckIn={noopInvite}
        onReconnect={onReconnect}
        messages={m}
      />,
    );
    expect(screen.getByText(m.wsDisconnected)).toBeInTheDocument();
    screen.getByRole("button", { name: m.reconnectButton }).click();
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });
});
