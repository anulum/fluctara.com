// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for ResponseSharingCard
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { ResponseSharingCard, formatSyncBand } from "./ResponseSharingCard";

afterEach(cleanup);

describe("ResponseSharingCard", () => {
  it("formats released synchrony bands without -0.0", () => {
    expect(formatSyncBand(null)).toBe("—");
    expect(formatSyncBand(-0)).toBe("0.0");
    expect(formatSyncBand(0)).toBe("0.0");
    expect(formatSyncBand(0.8)).toBe("+0.8");
    expect(formatSyncBand(-0.3)).toBe("-0.3");
  });

  it("renders all four scopes with explanations, handles changes, and shows hidden-band copy", () => {
    const m = togetherMessages("en");
    const onChangeEvsShare = vi.fn();
    render(
      <ResponseSharingCard
        evsShare="none"
        groupAvg={null}
        biometricChoiceNeeded={false}
        onChangeEvsShare={onChangeEvsShare}
        messages={m}
      />,
    );

    expect(screen.getByTestId("together-room-band")).toHaveTextContent("—");
    expect(screen.getByTestId("together-room-sync")).toHaveTextContent("—");
    expect(screen.getByText(m.roomBandHidden, { exact: false })).toBeInTheDocument();
    expect(screen.getByText(m.scopeNoneHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeAggregateHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeHostHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeRoomHint)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(new RegExp(m.scopeAggregateLabel)));
    expect(onChangeEvsShare).toHaveBeenCalledWith("aggregate");
  });

  it("displays the rounded room band, synchrony band, and biometric consent link when required", () => {
    const m = togetherMessages("sk");
    render(
      <ResponseSharingCard
        evsShare="room"
        groupAvg={70}
        groupSync={-0.3}
        biometricChoiceNeeded={true}
        onChangeEvsShare={vi.fn()}
        messages={m}
      />,
    );

    expect(screen.getByTestId("together-room-band")).toHaveTextContent("70 / 100");
    expect(screen.getByTestId("together-room-sync")).toHaveTextContent("-0.3");
    expect(screen.getByText(m.roomBandPolicyNote, { exact: false })).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(togetherMessages("en").biometricChoiceNotice);
    const link = screen.getByRole("link", { name: m.privacyLinkLabel });
    expect(link).toHaveAttribute("href", "/privacy");

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeEnabled();
    }
  });
});
