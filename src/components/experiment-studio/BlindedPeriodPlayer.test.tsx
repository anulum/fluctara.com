// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Today's concealed session tests
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  playbackTicket: vi.fn(),
  blindedAudio: vi.fn(),
  confirmPlayback: vi.fn(),
}));
vi.mock("@/lib/experiment-studio-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/experiment-studio-api")>()),
  experimentStudioApi: api,
}));

import { BlindedPeriodPlayer } from "./BlindedPeriodPlayer";

const ticket = {
  ticket_id: "f".repeat(64),
  period_index: 1,
  study_day: 1,
  session_minutes: 20,
  expires_at: "2026-12-17T08:00:00Z",
};

beforeEach(() => {
  api.playbackTicket.mockResolvedValue(ticket);
  api.blindedAudio.mockResolvedValue(new Blob(["RIFF"]));
  api.confirmPlayback.mockResolvedValue({ ...ticket, listened_seconds: 75, confirmed_at: "now" });
  URL.createObjectURL = vi.fn(() => "blob:session");
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  Object.values(api).forEach((mock) => mock.mockReset());
});

/** Set the sound's position and report it as the browser would. */
function playTo(audio: HTMLAudioElement, seconds: number) {
  Object.defineProperty(audio, "currentTime", { configurable: true, value: seconds });
  fireEvent.timeUpdate(audio);
}

describe("BlindedPeriodPlayer", () => {
  it("loads today's ticket and sound, counts the played seconds across loops, and confirms", async () => {
    const user = userEvent.setup();
    const onConfirmed = vi.fn();
    const { unmount } = render(<BlindedPeriodPlayer studyId="study-one" periodIndex={1} onConfirmed={onConfirmed} />);
    expect(screen.getByText(/Condition concealed until the study ends/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    const audio = (await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement;
    expect(api.blindedAudio).toHaveBeenCalledWith("study-one", 1, ticket.ticket_id);
    expect(audio).toHaveAttribute("src", "blob:session");
    expect(audio).toHaveAttribute("loop");
    const confirm = screen.getByRole("button", { name: "Confirm today's session" });
    expect(confirm).toBeDisabled();

    playTo(audio, 15);
    playTo(audio, 19.5);
    playTo(audio, 0.5);
    playTo(audio, 60.5);
    fireEvent.seeked(audio);
    playTo(audio, 60.5);
    expect(screen.getByText("Played 1 of 20 minutes")).toBeInTheDocument();
    await user.click(confirm);
    expect(api.confirmPlayback).toHaveBeenCalledWith("study-one", 1, {
      ticket_id: ticket.ticket_id,
      listened_seconds: 80,
    });
    expect(onConfirmed).toHaveBeenCalledWith(expect.objectContaining({ listened_seconds: 75 }));
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:session");
  });

  it("ignores time updates during forward and backward seeks and resumes from the new position", async () => {
    const user = userEvent.setup();
    render(<BlindedPeriodPlayer studyId="s" periodIndex={1} onConfirmed={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    const audio = (await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement;
    const confirm = screen.getByRole("button", { name: "Confirm today's session" });

    fireEvent.seeking(audio);
    playTo(audio, 14);
    fireEvent.seeked(audio);
    expect(confirm).toBeDisabled();
    playTo(audio, 16);
    fireEvent.seeking(audio);
    playTo(audio, 9);
    playTo(audio, 4);
    fireEvent.seeked(audio);
    playTo(audio, 5);
    await user.click(confirm);
    expect(api.confirmPlayback).toHaveBeenCalledWith("s", 1, {
      ticket_id: ticket.ticket_id,
      listened_seconds: 3,
    });
  });

  it("caps the claimed seconds at the server's limit", async () => {
    const user = userEvent.setup();
    render(<BlindedPeriodPlayer studyId="s" periodIndex={1} onConfirmed={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    const audio = (await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement;
    playTo(audio, 4_000);
    await user.click(screen.getByRole("button", { name: "Confirm today's session" }));
    expect(api.confirmPlayback).toHaveBeenCalledWith("s", 1, { ticket_id: ticket.ticket_id, listened_seconds: 3_600 });
  });

  it.each([
    [new Error("this period is not today's intervention period"), "this period is not today's intervention period"],
    ["offline", "Could not load today's session"],
  ])("reports a session that cannot be loaded", async (cause, message) => {
    api.playbackTicket.mockRejectedValueOnce(cause);
    const user = userEvent.setup();
    render(<BlindedPeriodPlayer studyId="s" periodIndex={1} onConfirmed={vi.fn()} />);
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(screen.getByRole("button", { name: "Load today's session" })).toBeEnabled();
  });

  it.each([
    [new Error("the ticket does not open this period today"), "the ticket does not open this period today"],
    ["offline", "Could not confirm the session"],
  ])("reports a confirmation the server refuses", async (cause, message) => {
    api.confirmPlayback.mockRejectedValueOnce(cause);
    const user = userEvent.setup();
    const onConfirmed = vi.fn();
    render(<BlindedPeriodPlayer studyId="s" periodIndex={1} onConfirmed={onConfirmed} />);
    await user.click(screen.getByRole("button", { name: "Load today's session" }));
    playTo((await screen.findByLabelText("Concealed session sound")) as HTMLAudioElement, 30);
    await user.click(screen.getByRole("button", { name: "Confirm today's session" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirm today's session" })).toBeEnabled());
    expect(onConfirmed).not.toHaveBeenCalled();
  });
});
