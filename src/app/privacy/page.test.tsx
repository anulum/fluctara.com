// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy choices and browser-data screen tests
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "u1" } as { id: string } | null,
  hydrated: true,
  logout: vi.fn(),
}));
const apiMock = vi.hoisted(() => ({
  privacyRegistry: vi.fn(),
  privacyConsents: vi.fn(),
  recordPrivacyConsent: vi.fn(),
  withdrawPrivacyConsent: vi.fn(),
}));
const browserMock = vi.hoisted(() => ({
  gpc: false,
  clearFunctionalBrowserData: vi.fn(),
  clearAllBrowserData: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/privacy-controls", () => ({
  globalPrivacyControlEnabled: () => browserMock.gpc,
  clearFunctionalBrowserData: browserMock.clearFunctionalBrowserData,
  clearAllBrowserData: browserMock.clearAllBrowserData,
}));

import PrivacyPage from "./page";

const DEVICE_PURPOSE = {
  id: "PUR-DEVICE",
  label: "Connected device and provider operation",
  grant_mode: "active_explicit_grant",
  allowed_actions: ["collect"],
  withdrawal_effect: "revoke_disconnect_purge_tokens_and_stop_ingest",
  retention_profile: "RET-DEVICE",
  optional: true,
  recipients: ["fluctara_service", "selected_connected_device_providers"],
};
const REGISTRY = {
  schema_version: "fluctara.rights.registry_projection.v1",
  purpose_registry_version: "2026-07-30.1",
  retention_registry_version: "2026-07-30.1",
  manifest_version: "2026-07-30.1",
  purposes: [DEVICE_PURPOSE],
  retention_profiles: [
    {
      id: "RET-DEVICE",
      trigger: "withdrawal",
      action: "delete",
      period: "immediate",
      approved: true,
    },
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "u1" };
  authState.hydrated = true;
  authState.logout.mockReset();
  browserMock.gpc = false;
  browserMock.clearFunctionalBrowserData.mockReset().mockResolvedValue({
    storageKeys: ["fluctara-theme"],
    caches: ["fluctara-shell-v3"],
    serviceWorkers: 1,
  });
  browserMock.clearAllBrowserData.mockReset().mockResolvedValue({
    storageKeys: ["fluctara_csrf"],
    caches: [],
    serviceWorkers: 0,
  });
  apiMock.privacyRegistry.mockReset().mockResolvedValue(REGISTRY);
  apiMock.privacyConsents.mockReset().mockResolvedValue([]);
  apiMock.recordPrivacyConsent.mockReset().mockResolvedValue({
    purpose_id: "PUR-DEVICE",
    notice_version: "2026-07-30.1",
    granted: true,
    decision_code: "user.choice",
    policy_region: "ch",
    decision_source: "user.explicit_choice",
    expires_at: "2027-08-01T00:00:00+00:00",
    state: "granted",
    created_at: "2026-08-01T00:00:00+00:00",
  });
  apiMock.withdrawPrivacyConsent.mockReset().mockResolvedValue({ withdrawn: true });
});

afterEach(() => cleanup());

describe("PrivacyPage", () => {
  it("redirects signed-out visitors to login", () => {
    authState.user = null;
    render(<PrivacyPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("records an available purpose with explicit region and notice context", async () => {
    const user = userEvent.setup();
    render(<PrivacyPage />);
    expect(await screen.findByText("Connected device and provider operation")).toBeInTheDocument();
    expect(screen.getByText(/no tracking banner is shown/i)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Policy region recorded with new choices"), "ch");
    await user.click(screen.getByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(apiMock.recordPrivacyConsent).toHaveBeenCalledWith({
        purpose: "PUR-DEVICE",
        granted: true,
        notice_version: "2026-07-30.1",
        policy_region: "ch",
      }),
    );
  });

  it("withdraws an active purpose through the dedicated server operation", async () => {
    apiMock.privacyConsents.mockResolvedValue([
      {
        purpose_id: "PUR-DEVICE",
        notice_version: "2026-07-30.1",
        granted: true,
        decision_code: "user.choice",
        policy_region: "ch",
        decision_source: "user.explicit_choice",
        expires_at: "2027-08-01T00:00:00+00:00",
        state: "granted",
        created_at: "2026-08-01T00:00:00+00:00",
      },
    ]);
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Withdraw" }));
    expect(apiMock.withdrawPrivacyConsent).toHaveBeenCalledWith("PUR-DEVICE");
  });

  it("records GPC denials without loading or enabling optional vendors", async () => {
    browserMock.gpc = true;
    apiMock.privacyRegistry.mockResolvedValue({
      ...REGISTRY,
      purposes: [
        {
          ...DEVICE_PURPOSE,
          id: "PUR-ANALYTICS",
          label: "Optional product analytics",
          retention_profile: "RET-ANALYTICS",
        },
        {
          ...DEVICE_PURPOSE,
          id: "PUR-TELEMETRY",
          label: "Optional external telemetry",
          retention_profile: "RET-TELEMETRY",
        },
      ],
      retention_profiles: [
        { id: "RET-ANALYTICS", trigger: "expiry", action: "delete", period: "pending", approved: false },
        { id: "RET-TELEMETRY", trigger: "expiry", action: "delete", period: "pending", approved: false },
      ],
    });
    render(<PrivacyPage />);
    expect(await screen.findByText(/Global Privacy Control is active/)).toBeInTheDocument();
    await waitFor(() => expect(apiMock.recordPrivacyConsent).toHaveBeenCalledTimes(2));
    expect(apiMock.recordPrivacyConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        purpose: "PUR-ANALYTICS",
        granted: false,
        source: "browser.gpc",
      }),
    );
    expect(
      screen.getAllByRole<HTMLButtonElement>("button", { name: "Allow" }).every((button) => button.disabled),
    ).toBe(true);
  });

  it("clears functional state or signs out with full browser cleanup", async () => {
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await screen.findByText("Browser storage");
    await user.click(screen.getByRole("button", { name: "Clear preferences & offline data" }));
    expect(browserMock.clearFunctionalBrowserData).toHaveBeenCalledOnce();
    expect(await screen.findByText(/Cleared 1 local keys, 1 caches and 1 service workers/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out & clear all browser data" }));
    expect(authState.logout).toHaveBeenCalledOnce();
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith("/login");
  });
});
