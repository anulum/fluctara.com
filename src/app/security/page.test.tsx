// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the security (2FA) screen
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1" } as { id: string } | null,
  hydrated: true,
  logoutAll: vi.fn(),
}));
const apiMock = vi.hoisted(() => ({
  mfaStatus: vi.fn(),
  mfaEnroll: vi.fn(),
  mfaEnable: vi.fn(),
  mfaDisable: vi.fn(),
  mfaRegenerateRecoveryCodes: vi.fn(),
  // The page also renders the passkey section, which reads its own list.
  passkeys: vi.fn(),
  passkeyRegistrationOptions: vi.fn(),
  passkeyRegistrationVerify: vi.fn(),
  passkeyDelete: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({
    user: authState.user,
    hydrated: authState.hydrated,
    logoutAll: authState.logoutAll,
  }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import SecurityPage from "./page";

beforeEach(() => {
  sessionStorage.clear();
  router.replace.mockReset();
  apiMock.mfaRegenerateRecoveryCodes.mockReset();
  authState.user = { id: "1" };
  authState.hydrated = true;
  authState.logoutAll.mockReset().mockResolvedValue(undefined);
  Object.values(apiMock).forEach((f) => {
    f.mockReset();
  });
  // The passkey section is part of this page now; its own behaviour is covered
  // in PasskeyControls.test.tsx, and here it only needs a list to render from.
  apiMock.passkeys.mockResolvedValue({ passkeys: [] });
});
afterEach(() => cleanup());

async function beginTotpEnroll(
  user: ReturnType<typeof userEvent.setup>,
  password = "correct horse",
) {
  await user.click(await screen.findByRole("button", { name: "Enable two-factor" }));
  await user.type(screen.getByLabelText("Confirm your password"), password);
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

async function beginTotpEnrollSync(password = "correct horse") {
  fireEvent.click(await screen.findByRole("button", { name: "Enable two-factor" }));
  fireEvent.change(screen.getByLabelText("Confirm your password"), {
    target: { value: password },
  });
  // The enrolment may answer at once, so its update belongs to this click.
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
  });
}

describe("SecurityPage", () => {
  it("redirects to /login without a user", () => {
    authState.user = null;
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    render(<SecurityPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("enrols, enables and shows recovery codes", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    apiMock.mfaEnroll.mockResolvedValue({
      secret: "JBSWY3DPEHPK3PXP",
      provisioning_uri: "otpauth://totp/Fluctara:a@b.c?secret=JBSWY3DPEHPK3PXP",
      enrollment_id: "enroll-1",
    });
    apiMock.mfaEnable.mockResolvedValue({
      enabled: true,
      recovery_codes: ["aaaa-bbbb", "cccc-dddd"],
    });
    const user = userEvent.setup();
    render(<SecurityPage />);

    await beginTotpEnroll(user, "correct horse");
    expect(apiMock.mfaEnroll).toHaveBeenCalledWith("correct horse");
    // The setup key is shown for the authenticator app.
    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Authentication code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(apiMock.mfaEnable).toHaveBeenCalledWith("123456", "enroll-1");
    // The one-time recovery codes appear.
    expect(await screen.findByText("aaaa-bbbb")).toBeInTheDocument();
    expect(screen.getByText("cccc-dddd")).toBeInTheDocument();
  });

  it("disables 2FA with a current code when enabled", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    apiMock.mfaDisable.mockResolvedValue({ enabled: false });
    const user = userEvent.setup();
    render(<SecurityPage />);
    const codeField = await screen.findByLabelText("Authentication code");
    await user.type(codeField, "424242");
    await user.click(screen.getByRole("button", { name: "Disable two-factor" }));
    expect(apiMock.mfaDisable).toHaveBeenCalledWith("424242");
  });

  it("revokes all device sessions from the account security screen", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    const user = userEvent.setup();
    render(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Sign out all devices" }));
    expect(authState.logoutAll).toHaveBeenCalledTimes(1);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("surfaces an enrollment error, clears password, and allows cancelling reauth", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    apiMock.mfaEnroll.mockRejectedValue(new Error("Password reauthentication failed"));
    const user = userEvent.setup();
    render(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Enable two-factor" }));
    expect(screen.getByRole("button", { name: "Continue" })).toBeDisabled();
    await user.type(screen.getByLabelText("Confirm your password"), "wrong password");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await waitFor(() =>
      expect(screen.getByText("Password reauthentication failed")).toBeInTheDocument(),
    );
    expect(screen.getByLabelText("Confirm your password")).toHaveValue("");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByRole("button", { name: "Enable two-factor" })).toBeInTheDocument();
  });

  it("clears TOTP setup keys and one-time recovery codes immediately on account switch", async () => {
    const user = userEvent.setup();
    authState.user = { id: "alice" };
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    apiMock.mfaEnroll.mockResolvedValue({
      secret: "ALICE-SECRET-KEY",
      provisioning_uri: "otpauth://totp/Fluctara:alice@example.test?secret=ALICE-SECRET-KEY",
    });
    apiMock.mfaEnable.mockResolvedValue({
      enabled: true,
      recovery_codes: ["rec-1111", "rec-2222"],
    });

    // 1. Account switch while TOTP setup secret is on screen clears it on frame 0.
    const { rerender, unmount } = render(<SecurityPage />);
    await beginTotpEnroll(user);
    expect(await screen.findByText("ALICE-SECRET-KEY")).toBeInTheDocument();

    let resolveBobStatus!: (v: { enabled: boolean }) => void;
    apiMock.mfaStatus.mockImplementationOnce(
      () =>
        new Promise((res) => {
          resolveBobStatus = res;
        }),
    );
    authState.user = { id: "bob" };
    rerender(<SecurityPage />);
    expect(screen.queryByText("ALICE-SECRET-KEY")).not.toBeInTheDocument();
    await act(async () => {
      resolveBobStatus({ enabled: false });
      await Promise.resolve();
    });
    expect(await screen.findByRole("button", { name: "Enable two-factor" })).toBeInTheDocument();
    unmount();

    // 2. Account switch while one-time recovery codes are on screen clears them on frame 0.
    authState.user = { id: "alice" };
    apiMock.mfaStatus.mockResolvedValueOnce({ enabled: false }).mockResolvedValueOnce({ enabled: true });
    const second = render(<SecurityPage />);
    await beginTotpEnroll(user);
    await user.type(await screen.findByLabelText("Authentication code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(await screen.findByText("rec-1111")).toBeInTheDocument();

    authState.user = { id: "bob" };
    second.rerender(<SecurityPage />);
    expect(screen.queryByText("rec-1111")).not.toBeInTheDocument();
    expect(screen.queryByText("rec-2222")).not.toBeInTheDocument();
    second.unmount();

    // 3. Clicking "Done — I saved them" dismisses recovery codes cleanly.
    authState.user = { id: "alice" };
    apiMock.mfaStatus.mockResolvedValueOnce({ enabled: false }).mockResolvedValueOnce({ enabled: true });
    render(<SecurityPage />);
    await beginTotpEnroll(user);
    await user.type(await screen.findByLabelText("Authentication code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(await screen.findByText("rec-1111")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done — I saved them" }));
    expect(screen.queryByText("rec-1111")).not.toBeInTheDocument();
  });

  it("discards late MFA and sign-out settlements on unmount and surfaces active failures", async () => {
    // Active error paths (including non-Error fallback and refreshStatus failure).
    apiMock.mfaStatus.mockRejectedValueOnce("opaque-status-error");
    const s0 = render(<SecurityPage />);
    expect(await screen.findByText("Could not read status")).toBeInTheDocument();
    s0.unmount();

    apiMock.mfaStatus.mockResolvedValueOnce({ enabled: false }).mockRejectedValueOnce(new Error("refresh failed"));
    apiMock.mfaEnroll.mockResolvedValue({ secret: "SEC", provisioning_uri: "otpauth://totp/x" });
    apiMock.mfaEnable.mockRejectedValueOnce(new Error("bad totp")).mockResolvedValueOnce({
      enabled: true,
      recovery_codes: ["c1"],
    });
    const s1 = render(<SecurityPage />);
    await beginTotpEnrollSync();
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "000000" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(await screen.findByText("bad totp")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(await screen.findByText("refresh failed")).toBeInTheDocument();
    s1.unmount();

    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    apiMock.mfaDisable.mockRejectedValueOnce(new Error("disable failed"));
    authState.logoutAll.mockRejectedValueOnce(new Error("logout failed"));
    const s2 = render(<SecurityPage />);
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Disable two-factor" }));
    expect(await screen.findByText("disable failed")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Sign out all devices" }));
    expect(await screen.findByText("logout failed")).toBeInTheDocument();
    s2.unmount();

    // Unmount during pending initial status (resolve + reject).
    let resStatus!: (v: { enabled: boolean }) => void;
    apiMock.mfaStatus.mockImplementationOnce(() => new Promise((r) => { resStatus = r; }));
    const u1 = render(<SecurityPage />);
    u1.unmount();
    await act(async () => { resStatus({ enabled: true }); await Promise.resolve(); });

    let rejStatus!: (e: unknown) => void;
    apiMock.mfaStatus.mockImplementationOnce(() => new Promise((_r, j) => { rejStatus = j; }));
    const u2 = render(<SecurityPage />);
    u2.unmount();
    await act(async () => { rejStatus(new Error("late")); await Promise.resolve(); });

    // Unmount during pending mfaEnroll (resolve + reject).
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    let resEnroll!: (v: { secret: string; provisioning_uri: string }) => void;
    apiMock.mfaEnroll.mockImplementationOnce(() => new Promise((r) => { resEnroll = r; }));
    const u3 = render(<SecurityPage />);
    await beginTotpEnrollSync();
    u3.unmount();
    await act(async () => { resEnroll({ secret: "LATE", provisioning_uri: "otpauth://late" }); await Promise.resolve(); });

    let rejEnroll!: (e: unknown) => void;
    apiMock.mfaEnroll.mockImplementationOnce(() => new Promise((_r, j) => { rejEnroll = j; }));
    const u4 = render(<SecurityPage />);
    await beginTotpEnrollSync();
    u4.unmount();
    await act(async () => { rejEnroll(new Error("late enroll")); await Promise.resolve(); });

    // Unmount during pending mfaEnable (resolve + reject) and post-enable refreshStatus (resolve + reject).
    apiMock.mfaEnroll.mockResolvedValue({ secret: "SEC", provisioning_uri: "otpauth://x" });
    let resEnable!: (v: { enabled: boolean; recovery_codes: string[] }) => void;
    apiMock.mfaEnable.mockImplementationOnce(() => new Promise((r) => { resEnable = r; }));
    const u5 = render(<SecurityPage />);
    await beginTotpEnrollSync();
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    u5.unmount();
    await act(async () => { resEnable({ enabled: true, recovery_codes: ["x"] }); await Promise.resolve(); });

    let rejEnable!: (e: unknown) => void;
    apiMock.mfaEnable.mockImplementationOnce(() => new Promise((_r, j) => { rejEnable = j; }));
    const u6 = render(<SecurityPage />);
    await beginTotpEnrollSync();
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    u6.unmount();
    await act(async () => { rejEnable(new Error("late enable")); await Promise.resolve(); });

    let resRefresh!: (v: { enabled: boolean }) => void;
    apiMock.mfaStatus
      .mockResolvedValueOnce({ enabled: false })
      .mockImplementationOnce(() => new Promise((r) => { resRefresh = r; }));
    apiMock.mfaEnable.mockResolvedValueOnce({ enabled: true, recovery_codes: ["x"] });
    const u6b = render(<SecurityPage />);
    await beginTotpEnrollSync();
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    await waitFor(() => expect(resRefresh).toBeDefined());
    u6b.unmount();
    await act(async () => { resRefresh({ enabled: true }); await Promise.resolve(); });

    let rejRefresh!: (e: unknown) => void;
    apiMock.mfaStatus
      .mockResolvedValueOnce({ enabled: false })
      .mockImplementationOnce(() => new Promise((_r, j) => { rejRefresh = j; }));
    apiMock.mfaEnable.mockResolvedValueOnce({ enabled: true, recovery_codes: ["x"] });
    const u6c = render(<SecurityPage />);
    await beginTotpEnrollSync();
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify & enable" }));
    await waitFor(() => expect(rejRefresh).toBeDefined());
    u6c.unmount();
    await act(async () => { rejRefresh(new Error("late refresh")); await Promise.resolve(); });

    // Unmount during pending mfaDisable (resolve + reject).
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    let resDisable!: (v: { enabled: boolean }) => void;
    apiMock.mfaDisable.mockImplementationOnce(() => new Promise((r) => { resDisable = r; }));
    const u7 = render(<SecurityPage />);
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Disable two-factor" }));
    u7.unmount();
    await act(async () => { resDisable({ enabled: false }); await Promise.resolve(); });

    let rejDisable!: (e: unknown) => void;
    apiMock.mfaDisable.mockImplementationOnce(() => new Promise((_r, j) => { rejDisable = j; }));
    const u8 = render(<SecurityPage />);
    fireEvent.change(await screen.findByLabelText("Authentication code"), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: "Disable two-factor" }));
    u8.unmount();
    await act(async () => { rejDisable(new Error("late disable")); await Promise.resolve(); });

    // Unmount during pending logoutAll (resolve + reject) must not redirect the next screen.
    router.replace.mockClear();
    let resLogout!: () => void;
    authState.logoutAll.mockImplementationOnce(() => new Promise<void>((r) => { resLogout = r; }));
    const u9 = render(<SecurityPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out all devices" }));
    u9.unmount();
    await act(async () => { resLogout(); await Promise.resolve(); });
    expect(router.replace).not.toHaveBeenCalled();

    let rejLogout!: (e: unknown) => void;
    authState.logoutAll.mockImplementationOnce(() => new Promise<void>((_r, j) => { rejLogout = j; }));
    const u10 = render(<SecurityPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out all devices" }));
    u10.unmount();
    await act(async () => { rejLogout(new Error("late logout")); await Promise.resolve(); });
  });
});

describe("the passkey section", () => {
  it("is on the page, so the account has one place for its credentials", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    render(<SecurityPage />);
    expect(await screen.findByRole("heading", { name: "Passkeys" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Two-factor/ })).toBeInTheDocument();
  });

  it("surfaces a visible queued-notice status when security email delivery defers", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    apiMock.mfaDisable.mockResolvedValue({
      enabled: false,
      notification_queued: false,
      security_notice_status: "queued",
    });
    const user = userEvent.setup();
    render(<SecurityPage />);
    await user.type(await screen.findByLabelText("Authentication code"), "654321");
    await user.click(screen.getByRole("button", { name: "Disable two-factor" }));
    expect((await screen.findByRole("status")).textContent).toMatch(/queued for retry/i);
  });

  it("keeps only non-secret enrollment_id across an interrupted enable response and supports reauth recovery", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    apiMock.mfaEnroll.mockResolvedValue({
      secret: "TOPSECRETBASE32VALUE",
      provisioning_uri: "otpauth://totp/Fluctara:a@b.c?secret=TOPSECRETBASE32VALUE",
      enrollment_id: "enroll-uuid-42",
    });
    apiMock.mfaEnable.mockRejectedValueOnce(new Error("Network connection dropped"));

    const user = userEvent.setup();
    const view = render(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Enable two-factor" }));
    await user.type(screen.getByLabelText("Confirm your password"), "correct-password");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.type(await screen.findByLabelText("Authentication code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & enable" }));

    expect(await screen.findByRole("button", { name: "Sign in again" })).toBeInTheDocument();
    // Only the non-secret enrollment_id is stored; the TOTP secret MUST NEVER touch storage.
    expect(sessionStorage.getItem("fluctara.mfa-pending-enrollment.v1:1")).toBe("enroll-uuid-42");
    expect(JSON.stringify(sessionStorage)).not.toContain("TOPSECRETBASE32VALUE");

    await user.click(screen.getByRole("button", { name: "Sign in again" }));
    expect(sessionStorage.getItem("fluctara.post-login-return.v1")).toBe("/security");
    expect(router.replace).toHaveBeenCalledWith("/login");
    view.unmount();

    // After standard login + MFA verify, returning to /security offers recovery of the 10 codes.
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    apiMock.mfaEnable.mockResolvedValueOnce({
      enabled: true,
      recovered: true,
      recovery_codes: ["AAAA-BBBB-CCCC-DDDD", "EEEE-FFFF-GGGG-HHHH"],
    });
    render(<SecurityPage />);
    await user.type(
      await screen.findByLabelText("Recovery handoff authentication code"),
      "654321",
    );
    await user.click(screen.getByRole("button", { name: "Recover setup codes" }));
    expect(apiMock.mfaEnable).toHaveBeenLastCalledWith("654321", "enroll-uuid-42");
    expect(await screen.findByText("AAAA-BBBB-CCCC-DDDD")).toBeInTheDocument();
    expect(sessionStorage.getItem("fluctara.mfa-pending-enrollment.v1:1")).toBeNull();
  });

  it("exposes recovery-code regeneration with password + TOTP and surfaces queued notices", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: true });
    apiMock.mfaRegenerateRecoveryCodes.mockResolvedValue({
      enabled: true,
      recovery_codes: ["1111-2222-3333-4444", "5555-6666-7777-8888"],
      notification_queued: false,
      security_notice_status: "queued",
    });

    const user = userEvent.setup();
    render(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Regenerate recovery codes" }));
    await user.type(
      screen.getByLabelText("Current password to regenerate recovery codes"),
      "my-password",
    );
    await user.type(
      screen.getByLabelText("Authenticator code to regenerate recovery codes"),
      "246810",
    );
    await user.click(screen.getByRole("button", { name: "Confirm regeneration" }));

    expect(apiMock.mfaRegenerateRecoveryCodes).toHaveBeenCalledWith("my-password", "246810");
    expect(await screen.findByText("1111-2222-3333-4444")).toBeInTheDocument();
    expect((await screen.findByRole("status")).textContent).toMatch(/queued for retry/i);
  });
});