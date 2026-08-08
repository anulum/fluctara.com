// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the password reset client flow
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  confirmPasswordReset: vi.fn(),
  requestPasswordReset: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

import ResetPasswordClient from "./ResetPasswordClient";

beforeEach(() => {
  apiMock.confirmPasswordReset.mockReset();
  apiMock.requestPasswordReset.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("ResetPasswordClient", () => {
  it("requests a reset email without exposing account existence", async () => {
    apiMock.requestPasswordReset.mockResolvedValue({ status: "reset_if_needed" });
    const user = userEvent.setup();

    render(<ResetPasswordClient initialEmail="" initialToken="" />);
    expect(screen.getByLabelText("Email")).toHaveAttribute("autocomplete", "email");
    await user.type(screen.getByLabelText("Email"), "r@b.c");
    await user.click(screen.getByRole("button", { name: "Send reset email" }));

    expect(apiMock.requestPasswordReset).toHaveBeenCalledWith("r@b.c");
    expect(
      await screen.findByText("If this account can be reset, a reset email has been sent."),
    ).toBeInTheDocument();
  });

  it("confirms a complete reset link and returns the user to sign in", async () => {
    apiMock.confirmPasswordReset.mockResolvedValue({ password_reset: true });
    const user = userEvent.setup();

    render(<ResetPasswordClient initialEmail="r@b.c" initialToken="reset-token-value" />);
    expect(screen.getByLabelText("New password")).toHaveAttribute(
      "autocomplete",
      "new-password",
    );
    await user.type(screen.getByLabelText("New password"), "newsecret1");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(apiMock.confirmPasswordReset).toHaveBeenCalledWith(
      "r@b.c",
      "reset-token-value",
      "newsecret1",
    );
    expect(await screen.findByText("Your password has been reset.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("shows an incomplete-link state without confirming a token", () => {
    render(<ResetPasswordClient initialEmail="" initialToken="reset-token-value" />);

    expect(screen.getByText("Request a new reset link.")).toBeInTheDocument();
    expect(apiMock.confirmPasswordReset).not.toHaveBeenCalled();
  });

  it("keeps failed confirmation generic", async () => {
    apiMock.confirmPasswordReset.mockRejectedValue(
      new Error("Invalid or expired password reset token"),
    );
    const user = userEvent.setup();

    render(<ResetPasswordClient initialEmail="r@b.c" initialToken="expired-reset-token" />);
    await user.type(screen.getByLabelText("New password"), "newsecret1");
    await user.click(screen.getByRole("button", { name: "Reset password" }));

    expect(await screen.findByText("Invalid or expired password reset token")).toBeInTheDocument();
  });
});
