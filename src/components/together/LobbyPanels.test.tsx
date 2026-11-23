// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for LobbyPanels
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Protocol } from "@/lib/api";
import { togetherMessages } from "@/lib/together/messages";
import { LobbyPanels } from "./LobbyPanels";

afterEach(cleanup);

const SAMPLE_PROTOCOLS: Protocol[] = [
  {
    id: "alpha_calm",
    name: "Alpha Calm",
    category: "relaxation",
    difficulty: "beginner",
    total_duration_minutes: 15,
    phases: [],
    popularity_score: 90,
  },
  {
    id: "theta_focus",
    name: "Theta Depth",
    category: "meditation",
    difficulty: "intermediate",
    total_duration_minutes: 20,
    phases: [],
    popularity_score: 70,
  },
];

describe("LobbyPanels", () => {
  const m = togetherMessages("en");

  it("creates rooms with clamped capacity and visibility, joins by code, and joins invitations and friends' rooms", () => {
    const onCreate = vi.fn();
    const onJoinByCode = vi.fn();
    const onJoinById = vi.fn();
    const onRefresh = vi.fn();

    render(
      <LobbyPanels
        defaultDisplayName="Ada"
        protocols={SAMPLE_PROTOCOLS}
        loadingProtocols={false}
        invitations={[
          { roomId: "r-inv", hostUserId: "host-1", protocolId: "alpha_calm", status: "waiting" },
          { roomId: "r-null", hostUserId: "host-2", protocolId: null, status: "active" },
        ]}
        friendRooms={[
          { roomId: "r-fr", hostUserId: "friend-1", protocolId: "custom_id", status: "waiting", seatsLeft: 3 },
        ]}
        busy={false}
        onCreate={onCreate}
        onJoinByCode={onJoinByCode}
        onJoinById={onJoinById}
        onRefresh={onRefresh}
        messages={m}
      />,
    );

    fireEvent.change(screen.getByLabelText(m.displayNameLabel), { target: { value: "  Clara  " } });
    fireEvent.change(screen.getByLabelText(m.protocolLabel), { target: { value: "theta_focus" } });
    fireEvent.change(screen.getByLabelText(m.capacityLabel), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(m.visibilityLabel), { target: { value: "friends" } });
    fireEvent.submit(screen.getByRole("button", { name: m.createButton }).closest("form")!);

    expect(onCreate).toHaveBeenCalledWith({
      protocolId: "theta_focus",
      maxParticipants: 10,
      visibility: "friends",
      displayName: "Clara",
    });

    // Blank code ignored; valid code submitted trimmed
    const codeInput = screen.getByLabelText(m.joinCodeLabel);
    const codeForm = codeInput.closest("form")!;
    fireEvent.change(codeInput, { target: { value: "   " } });
    fireEvent.submit(codeForm);
    expect(onJoinByCode).not.toHaveBeenCalled();

    fireEvent.change(codeInput, { target: { value: " k7xq2m " } });
    fireEvent.submit(codeForm);
    expect(onJoinByCode).toHaveBeenCalledWith("k7xq2m", "Clara");

    // Join invitation + friend's open room + refresh
    fireEvent.click(screen.getAllByRole("button", { name: m.joinInvitationButton })[0]);
    expect(onJoinById).toHaveBeenCalledWith("r-inv", "Clara");
    expect(screen.getByText("—")).toBeInTheDocument();
    expect(screen.getByText("custom_id")).toBeInTheDocument();

    const joinButtons = screen.getAllByRole("button", { name: m.joinButton });
    fireEvent.click(joinButtons[joinButtons.length - 1]);
    expect(onJoinById).toHaveBeenCalledWith("r-fr", "Clara");

    fireEvent.click(screen.getByRole("button", { name: m.refreshLobby }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("renders empty states, loading protocols, busy state, and default display name fallback", () => {
    const onCreate = vi.fn();
    render(
      <LobbyPanels
        defaultDisplayName="Ada"
        protocols={[]}
        loadingProtocols
        invitations={[]}
        friendRooms={[]}
        busy
        onCreate={onCreate}
        onJoinByCode={vi.fn()}
        onJoinById={vi.fn()}
        onRefresh={vi.fn()}
        messages={m}
      />,
    );

    expect(screen.getByText(m.loadingProtocols)).toBeInTheDocument();
    expect(screen.getByText(m.noInvitations)).toBeInTheDocument();
    expect(screen.getByText(m.noFriendsRooms)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: m.creatingButton })).toBeDisabled();

    // Clearing display name falls back to defaultDisplayName
    fireEvent.change(screen.getByLabelText(m.displayNameLabel), { target: { value: "   " } });
    fireEvent.submit(screen.getByRole("button", { name: m.creatingButton }).closest("form")!);
    expect(onCreate).toHaveBeenCalledWith({
      protocolId: null,
      maxParticipants: 10,
      visibility: "invite",
      displayName: "Ada",
    });
  });
});
