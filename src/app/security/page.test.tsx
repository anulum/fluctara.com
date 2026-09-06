// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the security (2FA) screen
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
  router.replace.mockReset();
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
    });
    apiMock.mfaEnable.mockResolvedValue({
      enabled: true,
      recovery_codes: ["aaaa-bbbb", "cccc-dddd"],
    });
    const user = userEvent.setup();
    render(<SecurityPage />);

    await user.click(await screen.findByRole("button", { name: "Enable two-factor" }));
    // The setup key is shown for the authenticator app.
    expect(await screen.findByText("JBSWY3DPEHPK3PXP")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Authentication code"), "123456");
    await user.click(screen.getByRole("button", { name: "Verify & enable" }));
    expect(apiMock.mfaEnable).toHaveBeenCalledWith("123456");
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

  it("surfaces an enrollment error", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    apiMock.mfaEnroll.mockRejectedValue(new Error("Rust engine not available"));
    const user = userEvent.setup();
    render(<SecurityPage />);
    await user.click(await screen.findByRole("button", { name: "Enable two-factor" }));
    await waitFor(() =>
      expect(screen.getByText("Rust engine not available")).toBeInTheDocument(),
    );
  });
});

describe("the passkey section", () => {
  it("is on the page, so the account has one place for its credentials", async () => {
    apiMock.mfaStatus.mockResolvedValue({ enabled: false });
    render(<SecurityPage />);
    expect(await screen.findByRole("heading", { name: "Passkeys" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Two-factor/ })).toBeInTheDocument();
  });
});
