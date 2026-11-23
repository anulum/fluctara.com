// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for RoomChatPanel
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { RoomChatPanel } from "./RoomChatPanel";

afterEach(cleanup);

describe("RoomChatPanel", () => {
  const m = togetherMessages("en");

  it("renders empty state, ignores blank drafts, and sends trimmed messages", () => {
    const onSend = vi.fn();
    const { rerender } = render(
      <RoomChatPanel entries={[]} canSend onSend={onSend} messages={m} />,
    );
    expect(screen.getByText(m.noChatYet)).toBeInTheDocument();

    const input = screen.getByLabelText(m.chatPlaceholder);
    const form = input.closest("form")!;
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(form);
    expect(onSend).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  Ready to begin  " } });
    fireEvent.submit(form);
    expect(onSend).toHaveBeenCalledWith("Ready to begin");
    expect(input).toHaveValue("");

    rerender(
      <RoomChatPanel
        entries={[{ id: "1", userId: "u1", senderName: "Ada", text: "Ready to begin" }]}
        canSend={false}
        onSend={onSend}
        messages={m}
      />,
    );
    expect(screen.getByText("Ada:")).toBeInTheDocument();
    expect(screen.getByText("Ready to begin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: m.chatSend })).toBeDisabled();
  });
});
