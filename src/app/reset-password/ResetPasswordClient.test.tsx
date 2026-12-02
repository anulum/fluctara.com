// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for password reset and verified-email passkey recovery
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  requestPasswordReset: vi.fn(),
  confirmPasswordReset: vi.fn(),
  passkeyRecoveryRequest: vi.fn(),
  passkeyRecoveryOptions: vi.fn(),
  passkeyRecoveryVerify: vi.fn(),
}));
const webauthn = vi.hoisted(() => ({
  createPasskey: vi.fn(),
  passkeysSupported: vi.fn(() => true),
}));

vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/webauthn", async () => {
  const actual = await vi.importActual<typeof import("@/lib/webauthn")>("@/lib/webauthn");
  return {
    ...actual,
    createPasskey: webauthn.createPasskey,
    passkeysSupported: webauthn.passkeysSupported,
  };
});

import ResetPasswordClient from "./ResetPasswordClient";

beforeEach(() => {
  for (const fn of Object.values(apiMock)) fn.mockReset();
  webauthn.createPasskey.mockReset();
  webauthn.passkeysSupported.mockReturnValue(true);
});

afterEach(cleanup);

describe("ResetPasswordClient", () => {
  it("requests password reset and switches cleanly to passkey recovery request", async () => {
    const user = userEvent.setup();
    apiMock.requestPasswordReset.mockResolvedValue({ status: "reset_if_needed" });
    apiMock.passkeyRecoveryRequest.mockResolvedValue({ status: "recovery_if_needed" });
    render(<ResetPasswordClient initialEmail="" initialToken="" />);

    await user.type(screen.getByLabelText("Email"), "a@b.test");
    await user.click(screen.getByRole("button", { name: "Send reset email" }));
    expect(apiMock.requestPasswordReset).toHaveBeenCalledWith("a@b.test");
    expect(await screen.findByText(/reset email has been sent/i)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Passkey recovery" }));
    await user.click(screen.getByRole("button", { name: "Send recovery email" }));
    expect(apiMock.passkeyRecoveryRequest).toHaveBeenCalledWith("a@b.test");
    expect(await screen.findByText(/passkey recovery email has been sent/i)).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: "Password reset" }));
    expect(screen.getByRole("heading", { name: "Reset password" })).toBeInTheDocument();
  });

  it("completes verified-email passkey recovery and confirms replacement enrolment", async () => {
    const user = userEvent.setup();
    apiMock.passkeyRecoveryOptions.mockResolvedValue({
      ceremony_token: "rec-cer-1",
      options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "cred-new" });
    apiMock.passkeyRecoveryVerify.mockResolvedValue({ recovered: true, credential_id: "cred-new" });

    render(
      <ResetPasswordClient
        initialEmail="nova@fluctara.test"
        initialToken="valid-recovery-token"
        initialMode="passkey"
      />,
    );
    await user.type(screen.getByLabelText("Name your replacement passkey"), "New phone");
    await user.click(screen.getByRole("button", { name: "Register replacement passkey" }));

    expect(apiMock.passkeyRecoveryOptions).toHaveBeenCalledWith(
      "nova@fluctara.test",
      "valid-recovery-token",
    );
    expect(apiMock.passkeyRecoveryVerify).toHaveBeenCalledWith(
      "nova@fluctara.test",
      "valid-recovery-token",
      "rec-cer-1",
      { id: "cred-new" },
      "New phone",
    );
    expect(await screen.findByRole("heading", { name: "Passkey recovered" })).toBeInTheDocument();
  });

  it("completes password reset and reports unsupported browser or failure states", async () => {
    const user = userEvent.setup();
    apiMock.confirmPasswordReset.mockResolvedValue({ password_reset: true });
    render(<ResetPasswordClient initialEmail="a@b.test" initialToken="tok-1" />);
    await user.type(screen.getByLabelText("New password"), "new-password-123");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByText("Your password has been reset.")).toBeInTheDocument();
    cleanup();

    webauthn.passkeysSupported.mockReturnValue(false);
    render(
      <ResetPasswordClient
        initialEmail="nova@fluctara.test"
        initialToken="tok-2"
        initialMode="passkey"
      />,
    );
    expect(screen.getByText(/cannot create passkeys/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Register replacement passkey" })).toBeDisabled();
    cleanup();

    webauthn.passkeysSupported.mockReturnValue(true);
    apiMock.passkeyRecoveryOptions.mockRejectedValue("bad");
    render(
      <ResetPasswordClient
        initialEmail="nova@fluctara.test"
        initialToken="tok-3"
        initialMode="passkey"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Register replacement passkey" }));
    expect(await screen.findByText("Could not recover passkey")).toBeInTheDocument();
  });

  it("prompts for a new recovery link when token is present without email", () => {
    render(<ResetPasswordClient initialEmail="" initialToken="orphan-tok" />);
    expect(screen.getByText("Request a new recovery link.")).toBeInTheDocument();
  });
});

  it("covers request/confirm error branches, default passkey label, and server snapshot", async () => {
    const { renderToStaticMarkup } = await import("react-dom/server");
    expect(renderToStaticMarkup(<ResetPasswordClient initialEmail="" initialToken="" />)).toContain(
      "Reset password",
    );
    const user = userEvent.setup();
    apiMock.requestPasswordReset.mockRejectedValueOnce(new Error("Rate limited"));
    render(<ResetPasswordClient initialEmail="a@b.test" initialToken="" />);
    await user.click(screen.getByRole("button", { name: "Send reset email" }));
    expect(await screen.findByText("Rate limited")).toBeInTheDocument();
    apiMock.requestPasswordReset.mockRejectedValueOnce("raw-err");
    await user.click(screen.getByRole("button", { name: "Send reset email" }));
    expect(await screen.findByText("Could not request a recovery email")).toBeInTheDocument();
    cleanup();

    apiMock.confirmPasswordReset.mockRejectedValueOnce("raw-pw-err");
    render(<ResetPasswordClient initialEmail="a@b.test" initialToken="tok-pw" />);
    await user.type(screen.getByLabelText("New password"), "password-123");
    await user.click(screen.getByRole("button", { name: "Reset password" }));
    expect(await screen.findByText("Could not reset password")).toBeInTheDocument();
    cleanup();

    apiMock.passkeyRecoveryOptions.mockResolvedValue({
      ceremony_token: "rec-default",
      options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "cred-def" });
    apiMock.passkeyRecoveryVerify.mockResolvedValue({ recovered: true, credential_id: "cred-def" });
    render(
      <ResetPasswordClient
        initialEmail="nova@fluctara.test"
        initialToken="tok-def"
        initialMode="passkey"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Register replacement passkey" }));
    expect(apiMock.passkeyRecoveryVerify).toHaveBeenCalledWith(
      "nova@fluctara.test",
      "tok-def",
      "rec-default",
      { id: "cred-def" },
      "Recovered passkey",
    );
    cleanup();

    apiMock.passkeyRecoveryOptions.mockRejectedValueOnce(new Error("Token expired"));
    render(
      <ResetPasswordClient
        initialEmail="nova@fluctara.test"
        initialToken="tok-exp"
        initialMode="passkey"
      />,
    );
    await user.click(screen.getByRole("button", { name: "Register replacement passkey" }));
    expect(await screen.findByText("Token expired")).toBeInTheDocument();
  });
