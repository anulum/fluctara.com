// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for public optional-mail unsubscribe confirmation
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  confirmPublicMailUnsubscribe: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

import UnsubscribeClient from "./UnsubscribeClient";

beforeEach(() => {
  apiMock.confirmPublicMailUnsubscribe.mockReset().mockResolvedValue({
    unsubscribed: true,
    purpose: "digest",
  });
});

afterEach(() => cleanup());

describe("UnsubscribeClient", () => {
  it("confirms a public unsubscribe token without requiring login", async () => {
    render(<UnsubscribeClient initialToken="public-token-value" />);

    expect(apiMock.confirmPublicMailUnsubscribe).toHaveBeenCalledWith("public-token-value");
    expect(await screen.findByRole("heading", { name: "Digest summaries unsubscribed" }))
      .toBeInTheDocument();
    expect(screen.getByText("This browser did not need to sign in.")).toBeInTheDocument();
  });

  it("shows a fail-closed state for invalid or missing links", async () => {
    apiMock.confirmPublicMailUnsubscribe.mockRejectedValueOnce(
      new Error("Invalid or expired unsubscribe link"),
    );
    render(<UnsubscribeClient initialToken="expired-token-value" />);

    expect(await screen.findByRole("heading", { name: "Unsubscribe link could not be used" }))
      .toBeInTheDocument();
    expect(screen.getByText("Invalid or expired unsubscribe link")).toBeInTheDocument();
    cleanup();

    render(<UnsubscribeClient initialToken="" />);
    expect(screen.getByRole("heading", { name: "Unsubscribe link could not be used" }))
      .toBeInTheDocument();
    expect(apiMock.confirmPublicMailUnsubscribe).toHaveBeenCalledTimes(1);
  });
});
