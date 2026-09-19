// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Verified email-change UI tests
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requestEmailChange: vi.fn(),
  confirmEmailChange: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock("@/lib/api", () => ({
  api: {
    requestEmailChange: mocks.requestEmailChange,
    confirmEmailChange: mocks.confirmEmailChange,
  },
}));
vi.mock("@/lib/auth", () => ({ useAuth: mocks.useAuth }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => <header>Fluctara</header> }));

import EmailChangeClient from "./EmailChangeClient";

beforeEach(() => {
  mocks.requestEmailChange.mockReset();
  mocks.confirmEmailChange.mockReset();
  mocks.useAuth.mockReturnValue({ hydrated: true, user: { id: "owner-1", email: "old@b.c" } });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("EmailChangeClient", () => {
  it("requests a new-address proof with a fresh password and clears the password", async () => {
    mocks.requestEmailChange.mockResolvedValue({ status: "confirmation_if_available" });
    const user = userEvent.setup();
    render(<EmailChangeClient initialEmail="" initialToken="" />);

    await user.type(screen.getByLabelText("New email"), "new@b.c");
    await user.type(screen.getByLabelText("Current password"), "current-password");
    await user.click(screen.getByRole("button", { name: "Send confirmation link" }));

    expect(mocks.requestEmailChange).toHaveBeenCalledWith("new@b.c", "current-password");
    expect(screen.getByLabelText("Current password")).toHaveValue("");
    expect(await screen.findByText(/If the address is available/)).toBeInTheDocument();
  });

  it("does not consume a confirmation link until the signed-in user clicks", async () => {
    const replaceState = vi.spyOn(window.history, "replaceState");
    mocks.confirmEmailChange.mockResolvedValue({
      email_changed: true,
      grant_suspended: true,
      operator_suspended: true,
    });
    const user = userEvent.setup();
    render(<EmailChangeClient initialEmail="new@b.c" initialToken="proof-token" />);

    expect(mocks.confirmEmailChange).not.toHaveBeenCalled();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/account/email-change");
    await user.click(screen.getByRole("button", { name: "Confirm email change" }));
    expect(mocks.confirmEmailChange).toHaveBeenCalledWith("new@b.c", "proof-token");
    expect(await screen.findByText(/Any lifetime grant and operator role remain paused/))
      .toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in with your new email" }))
      .toHaveAttribute("href", "/login");
  });

  it("requires the same signed-in account before confirmation", () => {
    mocks.useAuth.mockReturnValue({ hydrated: true, user: null });
    render(<EmailChangeClient initialEmail="new@b.c" initialToken="proof-token" />);
    expect(screen.getByText(/Sign in to the account that requested this change/))
      .toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm email change" })).not.toBeInTheDocument();
    expect(mocks.confirmEmailChange).not.toHaveBeenCalled();
  });
});
