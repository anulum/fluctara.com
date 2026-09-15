// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy choices and browser-data screen tests
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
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
  privacySovereignty: vi.fn(),
  appendBodyProfileRevision: vi.fn(),
  deletePrivacyFields: vi.fn(),
  downloadPrivacyExport: vi.fn(),
  deletePrivacyAccount: vi.fn(),
}));
const browserMock = vi.hoisted(() => ({
  gpc: false,
  clearFunctionalBrowserData: vi.fn(),
  clearAllBrowserData: vi.fn(),
  rememberIncompleteCleanup: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));
vi.mock("@/lib/api", () => ({ api: apiMock }));
vi.mock("@/lib/privacy-controls", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/privacy-controls")>();
  return {
    globalPrivacyControlEnabled: () => browserMock.gpc,
    clearFunctionalBrowserData: browserMock.clearFunctionalBrowserData,
    clearAllBrowserData: browserMock.clearAllBrowserData,
    rememberIncompleteCleanup: browserMock.rememberIncompleteCleanup,
    unclearedStoresNotice: actual.unclearedStoresNotice,
  };
});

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
const EMPTY_SOVEREIGNTY = {
  schema_version: "fluctara.user-sovereignty.v1",
  body_and_sensory_profile: null,
  context_profile: null,
  field_deletion_tombstones: [],
  consent_decisions: [],
  derived_data_lineage: [],
  deletion_boundaries: [
    { surface: "backups", effect: "Backups are not rewritten in place." },
    { surface: "downloaded_or_external_copies", effect: "External copies require separate evidence." },
  ],
};

const PERSONAL_SOVEREIGNTY = {
  ...EMPTY_SOVEREIGNTY,
  body_and_sensory_profile: {
    profile_id: "profile-1",
    current_revision: 1,
    revisions: [
      {
        profile_id: "profile-1",
        revision: 1,
        schema_version: "fluctara.body-sensory-profile.v1",
        notice_version: "2026-07-30.1",
        purpose_id: "PUR-PERSONALISE",
        created_at: "2026-08-11T10:00:00Z",
        previous_digest: null,
        digest: "a".repeat(64),
        fields: [
          {
            field_id: "FLD-AUD-BINAURAL",
            path: "auditory.binaural_tolerance",
            state: "value",
            value: "avoid",
            provenance: "self_report",
            measurement_method: null,
            confidence: "declared",
            effective_at: "2026-08-11T10:00:00Z",
            expires_at: "2026-08-12T10:00:00Z",
            correction_of_revision: null,
            category: "auditory",
            explanation: "Selects an allowed binaural presentation.",
            minimisation: "One bounded preference.",
            allowed_values: ["avoid", "low", "medium"],
            max_freshness_hours: 720,
          },
        ],
      },
    ],
  },
  context_profile: {
    context_id: "context-1",
    current_revision: 1,
    events: [],
    snapshot: {
      context_id: "context-1",
      revision: 1,
      as_of: "2026-08-11T10:00:00Z",
      missing_field_ids: [],
      expired_field_ids: [],
      fields: [
        {
          field_id: "CTX-ACTIVITY",
          path: "context.activity",
          purpose_id: "PUR-PERSONALISE",
          state: "value",
          value: "resting",
          source: "self_report",
          quality: "declared",
          observed_at: "2026-08-11T10:00:00Z",
          expires_at: "2026-08-11T10:30:00Z",
          uncertainty: 0.1,
          method: null,
          frame_id: null,
          explanation: "Short-lived activity context.",
          required_for_readiness: true,
        },
      ],
    },
  },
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
    failed: [],
  });
  browserMock.clearAllBrowserData.mockReset().mockResolvedValue({
    storageKeys: ["fluctara_csrf"],
    caches: [],
    serviceWorkers: 0,
    failed: [],
  });
  browserMock.rememberIncompleteCleanup.mockReset();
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
  apiMock.privacySovereignty.mockReset().mockResolvedValue(EMPTY_SOVEREIGNTY);
  apiMock.appendBodyProfileRevision.mockReset().mockResolvedValue({ revision: 2 });
  apiMock.deletePrivacyFields.mockReset().mockResolvedValue({
    deletion: { revision: 2 },
    compiler_reset: {
      required: true,
      consequence: "Earlier requests must be rebuilt.",
    },
  });
  apiMock.downloadPrivacyExport.mockReset().mockResolvedValue(new Blob(["export"]));
  apiMock.deletePrivacyAccount.mockReset().mockResolvedValue({
    job: { job_id: "job-1", operation: "erasure", status: "completed" },
    receipt: {
      status: "completed",
      receipt_digest: "b".repeat(64),
      components: [
        { component_id: "CMP-ORM", component_status: "completed", action_code: "orm.erased", record_count: 4 },
        { component_id: "CMP-BACKUP", component_status: "delayed", action_code: "backup.tombstone_recorded", record_count: 1 },
      ],
    },
    artifacts: {},
  });
  Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn(() => "blob:export") });
  Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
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

  it("clears stated local data while explaining retained downloads", async () => {
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await screen.findByText("Browser storage");
    await user.click(screen.getByRole("button", { name: "Clear preferences, notes & cache" }));
    expect(browserMock.clearFunctionalBrowserData).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Remove individual downloads in Library" })).toHaveAttribute("href", "/library");
    expect(await screen.findByText(/Cleared 1 local keys, 1 caches and 1 service workers/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    expect(authState.logout).toHaveBeenCalledOnce();
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(browserMock.rememberIncompleteCleanup).toHaveBeenCalledWith([]);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("names the stores a local clearing could not clear instead of reporting success", async () => {
    browserMock.clearFunctionalBrowserData.mockResolvedValueOnce({
      storageKeys: ["fluctara-theme"],
      caches: [],
      serviceWorkers: 0,
      failed: ["offline cache", "service workers"],
    });
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Clear preferences, notes & cache" }));
    expect(
      await screen.findByText(
        "Cleared 1 local keys, 0 caches and 0 service workers. This browser still holds Fluctara data that could not be cleared: offline cache, service workers. Remove this site's data in your browser settings.",
      ),
    ).toBeVisible();
  });

  it("keeps an incomplete cleanup for the sign-in page after a confirmed sign-out", async () => {
    browserMock.clearAllBrowserData.mockResolvedValueOnce({
      storageKeys: [],
      caches: [],
      serviceWorkers: 0,
      failed: ["offline cache"],
    });
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
    expect(browserMock.rememberIncompleteCleanup).toHaveBeenCalledWith(["offline cache"]);
    expect(screen.queryByText(/could not be confirmed/)).not.toBeInTheDocument();
  });

  it("does not clear local recovery data or redirect after failed logout", async () => {
    authState.logout.mockRejectedValueOnce(new Error("offline"));
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    expect(
      await screen.findByText("Sign out could not be confirmed. You may still be signed in, and nothing was cleared. Try again when connected."),
    ).toBeVisible();
    expect(browserMock.clearAllBrowserData).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalledWith("/login");
  });

  it("inspects and corrects a field through a new profile revision", async () => {
    apiMock.privacySovereignty.mockResolvedValue(PERSONAL_SOVEREIGNTY);
    const user = userEvent.setup();
    render(<PrivacyPage />);
    const field = await screen.findByRole("heading", { name: "auditory.binaural_tolerance" });
    const card = field.closest("article");
    expect(card).not.toBeNull();
    expect(within(card!).getByText(/source self_report/)).toBeInTheDocument();
    expect(within(card!).getByText("Selects an allowed binaural presentation.")).toBeInTheDocument();
    await user.selectOptions(within(card!).getByLabelText("Correct FLD-AUD-BINAURAL"), "low");
    await user.click(within(card!).getByRole("button", { name: "Save correction" }));
    await waitFor(() => expect(apiMock.appendBodyProfileRevision).toHaveBeenCalledOnce());
    expect(apiMock.appendBodyProfileRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        expected_revision: 1,
        fields: [expect.objectContaining({ field_id: "FLD-AUD-BINAURAL", value: "low", correction_of_revision: 1 })],
      }),
    );
  });

  it("selectively deletes profile and context fields with exact revisions", async () => {
    apiMock.privacySovereignty.mockResolvedValue(PERSONAL_SOVEREIGNTY);
    const user = userEvent.setup();
    render(<PrivacyPage />);
    const profileHeading = await screen.findByRole("heading", { name: "auditory.binaural_tolerance" });
    await user.click(within(profileHeading.closest("article")!).getByRole("button", { name: "Delete this field" }));
    expect(apiMock.deletePrivacyFields).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "body_profile", expected_revision: 1, field_ids: ["FLD-AUD-BINAURAL"] }),
    );
    const contextHeading = screen.getByRole("heading", { name: "context.activity" });
    await user.click(within(contextHeading.closest("article")!).getByRole("button", { name: "Delete this field" }));
    expect(apiMock.deletePrivacyFields).toHaveBeenCalledWith(
      expect.objectContaining({ domain: "context_profile", expected_revision: 1, field_ids: ["CTX-ACTIVITY"] }),
    );
  });

  it("downloads both portable formats", async () => {
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Download machine JSON" }));
    await user.click(screen.getByRole("button", { name: "Download readable text" }));
    expect(apiMock.downloadPrivacyExport).toHaveBeenNthCalledWith(1, "machine");
    expect(apiMock.downloadPrivacyExport).toHaveBeenNthCalledWith(2, "human");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);
  });

  it("requires typed account confirmation and shows per-component deletion truth", async () => {
    const user = userEvent.setup();
    render(<PrivacyPage />);
    const button = await screen.findByRole("button", { name: "Delete account from active stores" });
    expect(button).toBeDisabled();
    await user.type(screen.getByLabelText(/Type DELETE MY ACCOUNT/), "DELETE MY ACCOUNT");
    await user.click(button);
    expect(apiMock.deletePrivacyAccount).toHaveBeenCalledOnce();
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(await screen.findByText(/CMP-BACKUP: delayed/)).toBeInTheDocument();
    expect(screen.queryByText(/does not claim to erase every backup/i)).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish: sign out and clear local preferences" }));
    expect(authState.logout).toHaveBeenCalledOnce();
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("reports a completed deletion as completed when this browser could not be fully cleared", async () => {
    browserMock.clearAllBrowserData.mockResolvedValueOnce({
      storageKeys: [],
      caches: [],
      serviceWorkers: 0,
      failed: ["unsynced notes"],
    });
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.type(await screen.findByLabelText(/Type DELETE MY ACCOUNT/), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    expect(
      await screen.findByText(
        "The active-store deletion request completed. Review each component below; backups and external copies have separate boundaries. This browser still holds Fluctara data that could not be cleared: unsynced notes. Remove this site's data in your browser settings.",
      ),
    ).toBeVisible();
    expect(screen.queryByText("Could not delete the account data")).not.toBeInTheDocument();
    expect(await screen.findByText(/CMP-BACKUP: delayed/)).toBeInTheDocument();
  });
});
