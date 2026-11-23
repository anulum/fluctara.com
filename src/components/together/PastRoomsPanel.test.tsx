// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for PastRoomsPanel
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/api";
import type { PastRoomSummary } from "@/lib/together/client";
import { togetherMessages } from "@/lib/together/messages";
import { CONFIRM_RESET_MS } from "./HostRoomControls";
import { PastRoomsPanel } from "./PastRoomsPanel";

const en = togetherMessages("en");
const sk = togetherMessages("sk");

const PROTOCOLS: Protocol[] = [
  {
    id: "calm-alpha",
    name: "Calm Alpha",
    category: "focus",
    difficulty: "beginner",
    total_duration_minutes: 15,
    phases: [],
    popularity_score: 10,
  },
];

describe("PastRoomsPanel", () => {
  afterEach(cleanup);

  it("renders empty state when there are no ended rooms", () => {
    render(
      <PastRoomsPanel
        accountId="u1"
        pastRooms={[]}
        protocols={PROTOCOLS}
        busy={false}
        onDeleteRoom={vi.fn()}
        onRemoveSeat={vi.fn()}
        messages={en}
      />,
    );

    expect(screen.getByText(en.noPastRooms)).toBeInTheDocument();
    expect(screen.getByText(en.pastRoomsHint)).toBeInTheDocument();
  });

  it("renders host and member past rooms with own seat, bands, and role-scoped actions", () => {
    const onDeleteRoom = vi.fn();
    const onRemoveSeat = vi.fn();
    const rooms: PastRoomSummary[] = [
      {
        roomId: "r-host",
        hostUserId: "u1",
        protocolId: "calm-alpha",
        createdAt: "2026-11-23T08:00:00Z",
        startedAt: "2026-11-23T08:01:00Z",
        endedAt: "2026-11-23T08:20:00Z",
        members: 3,
        seat: null,
        groupAvg: 70,
        groupSync: 0.6,
        groupCalm: 4.0,
        groupAlert: 3.5,
      },
      {
        roomId: "r-member",
        hostUserId: "host-other",
        protocolId: "custom-proto",
        createdAt: "2026-11-23T07:00:00Z",
        startedAt: null,
        endedAt: null,
        members: 2,
        seat: {
          userId: "u1",
          displayName: "Ada",
          evsScore: 74.2,
          calm: 4,
          alert: 3,
          note: "Rested well",
        },
        groupAvg: null,
        groupSync: null,
        groupCalm: null,
        groupAlert: null,
      },
      {
        roomId: "r-bare",
        hostUserId: "host-other",
        protocolId: null,
        createdAt: "",
        startedAt: null,
        endedAt: null,
        members: 1,
        seat: {
          userId: "u1",
          displayName: "Ada",
          evsScore: null,
          calm: null,
          alert: null,
          note: null,
        },
        groupAvg: null,
        groupSync: null,
        groupCalm: null,
        groupAlert: null,
      },
    ];

    render(
      <PastRoomsPanel
        accountId="u1"
        pastRooms={rooms}
        protocols={PROTOCOLS}
        busy={false}
        onDeleteRoom={onDeleteRoom}
        onRemoveSeat={onRemoveSeat}
        messages={sk}
      />,
    );

    expect(screen.getByText("Calm Alpha")).toBeInTheDocument();
    expect(screen.getByText("custom-proto")).toBeInTheDocument();
    expect(screen.getByText("70 / 100")).toBeInTheDocument();
    expect(screen.getByText("+0.6")).toBeInTheDocument();
    expect(screen.getByText("4.0 / 5")).toBeInTheDocument();
    expect(screen.getByText("3.5 / 5")).toBeInTheDocument();
    expect(screen.getByText("Rested well")).toBeInTheDocument();

    // Host Delete: one click calls nothing, Cancel calls nothing, Confirm calls once
    fireEvent.click(screen.getByRole("button", { name: sk.deleteRoomButton }));
    expect(onDeleteRoom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: sk.cancelActionButton }));
    expect(onDeleteRoom).not.toHaveBeenCalled();

    // Blur inside keeps confirmation; blur outside disarms
    fireEvent.click(screen.getByRole("button", { name: sk.deleteRoomButton }));
    const deleteConfirm = screen.getByRole("button", { name: sk.deleteRoomConfirmButton });
    const deleteCancel = screen.getByRole("button", { name: sk.cancelActionButton });
    fireEvent.blur(deleteConfirm, { relatedTarget: deleteCancel });
    expect(screen.getByRole("button", { name: sk.deleteRoomConfirmButton })).toBeInTheDocument();
    fireEvent.blur(deleteCancel, { relatedTarget: null });
    expect(screen.queryByRole("button", { name: sk.deleteRoomConfirmButton })).not.toBeInTheDocument();
    expect(onDeleteRoom).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: sk.deleteRoomButton }));
    fireEvent.click(screen.getByRole("button", { name: sk.deleteRoomConfirmButton }));
    expect(onDeleteRoom).toHaveBeenCalledTimes(1);
    expect(onDeleteRoom).toHaveBeenCalledWith("r-host");

    // Member Remove my seat: one click calls nothing, Cancel calls nothing, timeout disarms, Confirm calls once
    const removeButtons = screen.getAllByRole("button", { name: sk.removeSeatButton });
    expect(removeButtons).toHaveLength(2);
    fireEvent.click(removeButtons[0]);
    expect(onRemoveSeat).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: sk.cancelActionButton }));
    expect(onRemoveSeat).not.toHaveBeenCalled();

    vi.useFakeTimers();
    fireEvent.click(screen.getAllByRole("button", { name: sk.removeSeatButton })[0]);
    expect(screen.getByRole("button", { name: sk.removeSeatConfirmButton })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(CONFIRM_RESET_MS);
    });
    vi.useRealTimers();
    expect(screen.queryByRole("button", { name: sk.removeSeatConfirmButton })).not.toBeInTheDocument();
    expect(onRemoveSeat).not.toHaveBeenCalled();

    fireEvent.click(screen.getAllByRole("button", { name: sk.removeSeatButton })[0]);
    fireEvent.click(screen.getByRole("button", { name: sk.removeSeatConfirmButton }));
    expect(onRemoveSeat).toHaveBeenCalledTimes(1);
    expect(onRemoveSeat).toHaveBeenCalledWith("r-member");
  });
});
