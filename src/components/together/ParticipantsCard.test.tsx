// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for ParticipantsCard
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { togetherMessages } from "@/lib/together/messages";
import { ParticipantsCard } from "./ParticipantsCard";

afterEach(cleanup);

describe("ParticipantsCard", () => {
  const m = togetherMessages("en");

  it("renders participant names, capacity, host/self badges, and zero share controls", () => {
    render(
      <ParticipantsCard
        participants={[
          { userId: "host1", displayName: "Ada" },
          { userId: "guest2", displayName: "Bram" },
        ]}
        maxParticipants={6}
        hostUserId="host1"
        currentUserId="guest2"
        messages={m}
      />,
    );
    expect(screen.getByText("2 / 6")).toBeInTheDocument();
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByText("Bram")).toBeInTheDocument();
    expect(screen.getByText(m.hostBadge)).toBeInTheDocument();
    expect(screen.getByText(m.youBadge)).toBeInTheDocument();
    expect(screen.queryByText(/evs/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/aggregate/i)).not.toBeInTheDocument();
  });
});
