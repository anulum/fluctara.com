// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Unit tests for HostResponsesPanel
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { HostResponsesPanel } from "./HostResponsesPanel";

afterEach(cleanup);

describe("HostResponsesPanel", () => {
  it("renders empty/loading/error states and triggers refresh", () => {
    const m = togetherMessages("en");
    const onRefresh = vi.fn();

    const { rerender } = render(
      <HostResponsesPanel
        snapshot={null}
        loading={false}
        error={null}
        onRefresh={onRefresh}
        messages={m}
      />,
    );

    expect(screen.getByTestId("host-responses-evs-band")).toHaveTextContent("—");
    expect(screen.getByTestId("host-responses-sync-band")).toHaveTextContent("—");
    expect(screen.getByTestId("host-responses-calm-band")).toHaveTextContent("—");
    expect(screen.getByTestId("host-responses-alert-band")).toHaveTextContent("—");
    expect(screen.getByText(m.hostResponsesEmpty)).toBeInTheDocument();
    expect(screen.getByText(m.hostResponsesHint)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: m.hostResponsesRefresh }));
    expect(onRefresh).toHaveBeenCalledTimes(1);

    rerender(
      <HostResponsesPanel
        snapshot={null}
        loading={true}
        error={m.hostResponsesError}
        onRefresh={onRefresh}
        messages={m}
      />,
    );
    expect(screen.getByRole("button", { name: m.hostResponsesRefreshing })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent(m.hostResponsesError);
  });

  it("renders released bands and host-permitted participant values and notes only", () => {
    const m = togetherMessages("sk");
    render(
      <HostResponsesPanel
        snapshot={{
          roomId: "r1",
          status: "active",
          groupAvg: 70,
          groupSync: 0.6,
          groupCalm: 3.5,
          groupAlert: 4.0,
          participants: [
            {
              userId: "u1",
              displayName: "Ada",
              evsScore: 68.4,
              calm: 4,
              alert: 3,
              note: "Grounded and steady",
            },
            {
              userId: "u2",
              displayName: "Bram",
              evsScore: null,
              calm: null,
              alert: null,
              note: null,
            },
          ],
        }}
        loading={false}
        error={null}
        onRefresh={vi.fn()}
        messages={m}
      />,
    );

    expect(screen.getByTestId("host-responses-evs-band")).toHaveTextContent("70 / 100");
    expect(screen.getByTestId("host-responses-sync-band")).toHaveTextContent("+0.6");
    expect(screen.getByTestId("host-responses-calm-band")).toHaveTextContent("3.5 / 5");
    expect(screen.getByTestId("host-responses-alert-band")).toHaveTextContent("4.0 / 5");
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("68")).toBeInTheDocument();
    expect(screen.getByText("4/5")).toBeInTheDocument();
    expect(screen.getByText("3/5")).toBeInTheDocument();
    expect(screen.getByText(/Grounded and steady/)).toBeInTheDocument();
    expect(screen.getByText("Bram")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(3);
  });
});
