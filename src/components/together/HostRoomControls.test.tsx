// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for HostRoomControls
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { CONFIRM_RESET_MS, HostRoomControls } from "./HostRoomControls";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("HostRoomControls", () => {
  const m = togetherMessages("en");

  it("shows host-only join code, copy, invite, clamped start lead, pause/resume/end, and back-to-lobby", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const onStart = vi.fn();
    const onPause = vi.fn();
    const onResume = vi.fn();
    const onEnd = vi.fn();
    const onLeave = vi.fn();
    const onInvite = vi.fn(() => Promise.resolve(true));
    const onBackToLobby = vi.fn();

    const baseProps = {
      isHost: true,
      joinCode: "K7XQ2M",
      friends: ["friend-a", "friend-b"],
      busy: false,
      onStart,
      onPause,
      onResume,
      onEnd,
      onLeave,
      onInvite,
      onBackToLobby,
      messages: m,
    };

    const { rerender } = render(<HostRoomControls {...baseProps} status="waiting" />);

    expect(screen.getByTestId("host-join-code")).toHaveTextContent("K7XQ2M");
    fireEvent.click(screen.getByRole("button", { name: m.copyCode }));
    await waitFor(() => expect(screen.getByRole("button", { name: m.codeCopied })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith("K7XQ2M");

    // Select second friend and invite
    fireEvent.change(screen.getByLabelText(m.inviteFriendLabel), { target: { value: "friend-b" } });
    fireEvent.submit(screen.getByRole("button", { name: m.inviteButton }).closest("form")!);
    await waitFor(() => expect(screen.getByText(m.invitationSent)).toBeInTheDocument());
    expect(onInvite).toHaveBeenCalledWith("friend-b");

    // Clamp lead seconds to [2, 30] and start
    fireEvent.change(screen.getByLabelText(m.leadSecondsLabel), { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: m.startButton }));
    expect(onStart).toHaveBeenCalledWith(30);

    // Active -> pause and end
    rerender(<HostRoomControls {...baseProps} status="active" />);
    fireEvent.click(screen.getByRole("button", { name: m.pauseButton }));
    expect(onPause).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: m.endButton }));
    expect(onEnd).toHaveBeenCalledTimes(1);

    // Paused -> resume
    rerender(<HostRoomControls {...baseProps} status="paused" />);
    fireEvent.click(screen.getByRole("button", { name: m.resumeButton }));
    expect(onResume).toHaveBeenCalledTimes(1);

    // Ended -> hides code/invite/leave and shows Back to lobby + two-step host Delete room
    const onDelete = vi.fn();
    rerender(<HostRoomControls {...baseProps} status="ended" onDelete={onDelete} />);
    expect(screen.queryByTestId("host-join-code")).not.toBeInTheDocument();

    // First click arms inline confirm without calling onDelete; Cancel disarms with zero calls
    fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: m.cancelActionButton }));
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: m.deleteRoomButton })).toBeInTheDocument();

    // Blur inside confirmation keeps it open; blur outside disarms it
    fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
    const confirmBtn = screen.getByRole("button", { name: m.deleteRoomConfirmButton });
    const cancelBtn = screen.getByRole("button", { name: m.cancelActionButton });
    fireEvent.blur(confirmBtn, { relatedTarget: cancelBtn });
    expect(screen.getByRole("button", { name: m.deleteRoomConfirmButton })).toBeInTheDocument();
    fireEvent.blur(cancelBtn, { relatedTarget: null });
    expect(screen.queryByRole("button", { name: m.deleteRoomConfirmButton })).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();

    // Auto-reset timer disarms confirmation after CONFIRM_RESET_MS
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
    expect(screen.getByRole("button", { name: m.deleteRoomConfirmButton })).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(CONFIRM_RESET_MS);
    });
    vi.useRealTimers();
    expect(screen.queryByRole("button", { name: m.deleteRoomConfirmButton })).not.toBeInTheDocument();
    expect(onDelete).not.toHaveBeenCalled();

    // Confirming calls onDelete exactly once
    fireEvent.click(screen.getByRole("button", { name: m.deleteRoomButton }));
    fireEvent.click(screen.getByRole("button", { name: m.deleteRoomConfirmButton }));
    expect(onDelete).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: m.backToLobby }));
    expect(onBackToLobby).toHaveBeenCalledTimes(1);
  });

  it("hides host controls and join code from non-host participants and handles empty friends + clipboard failure", async () => {
    const onLeave = vi.fn();
    const onInvite = vi.fn(() => Promise.resolve(false));
    const noop = vi.fn();

    render(
      <HostRoomControls
        isHost={false}
        joinCode={null}
        status="active"
        friends={["friend-a"]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={onLeave}
        onInvite={onInvite}
        onBackToLobby={noop}
        messages={m}
      />,
    );
    expect(screen.queryByTestId("host-join-code")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: m.pauseButton })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: m.endButton })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: m.leaveButton }));
    expect(onLeave).toHaveBeenCalledTimes(1);
    cleanup();

    // Host with zero friends sees empty note, and rejected clipboard stays uncopied
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: () => Promise.reject(new Error("denied")) },
    });
    const { rerender } = render(
      <HostRoomControls
        isHost
        joinCode="ABCDEF"
        status="waiting"
        friends={[]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={onInvite}
        onBackToLobby={noop}
        messages={m}
      />,
    );
    expect(screen.getByText(m.noFriendsYet)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: m.copyCode }));
    await waitFor(() => expect(screen.getByRole("button", { name: m.copyCode })).toBeInTheDocument());

    // Missing clipboard API does not throw; false invite response does not show confirmation
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
    rerender(
      <HostRoomControls
        isHost
        joinCode="ABCDEF"
        status="waiting"
        friends={["f1"]}
        busy={false}
        onStart={noop}
        onPause={noop}
        onResume={noop}
        onEnd={noop}
        onLeave={noop}
        onInvite={onInvite}
        onBackToLobby={noop}
        messages={m}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: m.copyCode }));
    fireEvent.submit(screen.getByRole("button", { name: m.inviteButton }).closest("form")!);
    await waitFor(() => expect(onInvite).toHaveBeenCalledWith("f1"));
    expect(screen.queryByText(m.invitationSent)).not.toBeInTheDocument();
  });
});
