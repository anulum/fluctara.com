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
import { ResponseSharingCard } from "./ResponseSharingCard";

afterEach(cleanup);

describe("ResponseSharingCard", () => {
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
    expect(screen.getByText(m.roomBandHidden)).toBeInTheDocument();
    expect(screen.getByText(m.scopeNoneHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeAggregateHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeHostHint)).toBeInTheDocument();
    expect(screen.getByText(m.scopeRoomHint)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(new RegExp(m.scopeAggregateLabel)));
    expect(onChangeEvsShare).toHaveBeenCalledWith("aggregate");
  });

  it("displays the rounded room band and biometric consent link when required", () => {
    const m = togetherMessages("sk");
    render(
      <ResponseSharingCard
        evsShare="room"
        groupAvg={70}
        biometricChoiceNeeded={true}
        onChangeEvsShare={vi.fn()}
        messages={m}
      />,
    );

    expect(screen.getByTestId("together-room-band")).toHaveTextContent("70 / 100");
    expect(screen.getByText(m.roomBandPolicyNote)).toBeInTheDocument();
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(m.biometricChoiceNotice);
    const link = screen.getByRole("link", { name: m.privacyLinkLabel });
    expect(link).toHaveAttribute("href", "/privacy");

    for (const radio of screen.getAllByRole("radio")) {
      expect(radio).toBeEnabled();
    }
  });
});
