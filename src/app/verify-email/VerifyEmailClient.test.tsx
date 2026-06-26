// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the email verification client flow
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  resendVerification: vi.fn(),
  verifyEmail: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));

import VerifyEmailClient from "./VerifyEmailClient";

beforeEach(() => {
  apiMock.resendVerification.mockReset();
  apiMock.verifyEmail.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("VerifyEmailClient", () => {
  it("verifies a complete email link and offers sign in", async () => {
    apiMock.verifyEmail.mockResolvedValue({ email_verified: true });

    render(<VerifyEmailClient initialEmail="r@b.c" initialToken="token-value" />);

    expect(await screen.findByText("Your email address is verified. You can sign in now."))
      .toBeInTheDocument();
    expect(apiMock.verifyEmail).toHaveBeenCalledWith("r@b.c", "token-value");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it("shows an incomplete-link state without calling the backend", () => {
    render(<VerifyEmailClient initialEmail="" initialToken="" />);

    expect(screen.getByText("This verification link is incomplete.")).toBeInTheDocument();
    expect(apiMock.verifyEmail).not.toHaveBeenCalled();
  });

  it("allows a new verification request without exposing account existence", async () => {
    apiMock.resendVerification.mockResolvedValue({ status: "verification_if_needed" });
    const user = userEvent.setup();

    render(<VerifyEmailClient initialEmail="" initialToken="" />);
    await user.type(screen.getByLabelText("Email"), "r@b.c");
    await user.click(screen.getByRole("button", { name: "Send verification email" }));

    expect(apiMock.resendVerification).toHaveBeenCalledWith("r@b.c");
    expect(
      await screen.findByText("If this account needs verification, a new email has been sent."),
    ).toBeInTheDocument();
  });

  it("keeps failed tokens generic and lets the user request a new email", async () => {
    apiMock.verifyEmail.mockRejectedValue(new Error("Invalid or expired verification token"));

    render(<VerifyEmailClient initialEmail="r@b.c" initialToken="expired" />);

    expect(await screen.findByText("This verification link could not be used.")).toBeInTheDocument();
    expect(screen.getByDisplayValue("r@b.c")).toBeInTheDocument();
  });
});
