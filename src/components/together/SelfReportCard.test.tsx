// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for SelfReportCard (calm/alert 1–5, self_report_share, check-in)
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { SelfReportCard } from "./SelfReportCard";

afterEach(cleanup);

describe("SelfReportCard", () => {
  it("hides check-in while waiting, changes self-report scope, and sends live calm/alert feelings", () => {
    const m = togetherMessages("en");
    const onChangeSelfReportShare = vi.fn();
    const onSendFeeling = vi.fn();
    const onSubmitCheckIn = vi.fn(() => Promise.resolve(true));

    render(
      <SelfReportCard
        selfReportShare="none"
        myCalm={null}
        myAlert={null}
        myNote={null}
        groupCalm={null}
        groupAlert={null}
        roomStatus="waiting"
        connected={true}
        onChangeSelfReportShare={onChangeSelfReportShare}
        onSendFeeling={onSendFeeling}
        onSubmitCheckIn={onSubmitCheckIn}
        messages={m}
      />,
    );

    expect(screen.getByTestId("together-calm-band")).toHaveTextContent("—");
    expect(screen.getByTestId("together-alert-band")).toHaveTextContent("—");
    expect(screen.queryByLabelText(m.checkInNoteLabel)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(m.scopeHostLabel));
    expect(onChangeSelfReportShare).toHaveBeenCalledWith("host");

    const calmGroup = screen.getByRole("group", { name: m.calmLabel });
    fireEvent.click(calmGroup.querySelectorAll("button")[3]); // 4
    expect(onSendFeeling).toHaveBeenCalledWith(4, null);

    const alertGroup = screen.getByRole("group", { name: m.alertLabel });
    fireEvent.click(alertGroup.querySelectorAll("button")[1]); // 2
    expect(onSendFeeling).toHaveBeenCalledWith(null, 2);
  });

  it("displays 0.5-point bands, skips empty check-in, and submits active/post-session check-ins", async () => {
    const m = togetherMessages("sk");
    const onSendFeeling = vi.fn();
    const onSubmitCheckIn = vi
      .fn<() => Promise<boolean>>()
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    render(
      <SelfReportCard
        selfReportShare="room"
        myCalm={null}
        myAlert={null}
        myNote={null}
        groupCalm={3.5}
        groupAlert={4.5}
        roomStatus="ended"
        connected={false}
        onChangeSelfReportShare={vi.fn()}
        onSendFeeling={onSendFeeling}
        onSubmitCheckIn={onSubmitCheckIn}
        messages={m}
      />,
    );

    expect(screen.getByTestId("together-calm-band")).toHaveTextContent("3.5 / 5");
    expect(screen.getByTestId("together-alert-band")).toHaveTextContent("4.5 / 5");
    expect(screen.getByText(m.checkInHeading)).toBeInTheDocument();
    expect(screen.getByText(m.checkInNotePrivacyHint)).toBeInTheDocument();

    // Empty check-in does nothing
    const saveButton = screen.getByRole("button", { name: m.checkInSaveButton });
    fireEvent.submit(saveButton.closest("form")!);
    expect(onSubmitCheckIn).not.toHaveBeenCalled();

    // Clicking calm/alert after end updates local draft without emitting live socket feeling
    const calmGroup = screen.getByRole("group", { name: m.calmLabel });
    const alertGroup = screen.getByRole("group", { name: m.alertLabel });
    fireEvent.click(calmGroup.querySelectorAll("button")[4]); // 5
    fireEvent.click(alertGroup.querySelectorAll("button")[2]); // 3
    expect(onSendFeeling).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(m.checkInNoteLabel), {
      target: { value: "  Calm and steady  " },
    });

    // First submit returns false -> saved notice stays hidden
    fireEvent.submit(saveButton.closest("form")!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(onSubmitCheckIn).toHaveBeenCalledWith({
      calm: 5,
      alert: 3,
      note: "Calm and steady",
    });
    expect(screen.queryByText(m.checkInSavedNotice)).not.toBeInTheDocument();

    // Second submit returns true -> saved confirmation appears
    fireEvent.submit(saveButton.closest("form")!);
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText(m.checkInSavedNotice)).toBeInTheDocument();
  });
});
