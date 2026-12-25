// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Privacy choices and browser-data screen tests
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  logout: vi.fn(),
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
  notice_version: "2026-07-30.1",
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
  apiMock.logout.mockReset().mockResolvedValue(undefined);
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

afterEach(() => { sessionStorage.clear(); cleanup(); });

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
    expect(screen.getByText("Connected device and provider operation").closest('[lang="en"][translate="no"]')).toBeInTheDocument();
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

  it("records a choice under the purpose's own notice version, not the registry's", async () => {
    apiMock.privacyRegistry.mockResolvedValue({
      ...REGISTRY,
      purpose_registry_version: "2026-12-15.1",
      purposes: [{ ...DEVICE_PURPOSE, notice_version: "2026-09-01.2" }],
    });
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() =>
      expect(apiMock.recordPrivacyConsent).toHaveBeenCalledWith(
        expect.objectContaining({ purpose: "PUR-DEVICE", notice_version: "2026-09-01.2" }),
      ),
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
    expect(apiMock.logout).toHaveBeenCalledOnce();
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(await screen.findByText(/CMP-BACKUP: delayed/)).toBeInTheDocument();
    expect(screen.queryByText(/does not claim to erase every backup/i)).not.toBeInTheDocument();
    // The completed erasure already signed out and cleared this browser: Finish only leaves.
    expect(
      screen.queryByRole("button", { name: "Finish: sign out and clear local preferences" }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish: return to sign in" }));
    expect(authState.logout).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("keeps the completed erasure receipt on screen after the sign-out ends the session", async () => {
    const user = userEvent.setup();
    const view = render(<PrivacyPage />);
    // As in the browser: the sign-out ends the session, so useAuth reports no user and the
    // page renders again while the erasure handler is still running.
    apiMock.logout.mockImplementationOnce(async () => {
      authState.user = null;
      view.rerender(<PrivacyPage />);
    });
    await user.type(await screen.findByLabelText(/Type DELETE MY ACCOUNT/), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));

    expect(await screen.findByText(/CMP-BACKUP: delayed/)).toBeInTheDocument();
    expect(screen.getByText("Receipt status: completed")).toBeInTheDocument();
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(router.replace).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Finish: return to sign in" }));
    expect(router.replace).toHaveBeenCalledWith("/login");
    expect(authState.logout).not.toHaveBeenCalled();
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

  it("isolates sovereignty records, armed account deletion, and exports across account switches", async () => {
    const user = userEvent.setup();
    authState.user = { id: "alice" };
    apiMock.privacySovereignty.mockResolvedValueOnce(PERSONAL_SOVEREIGNTY);
    const { rerender, unmount } = render(<PrivacyPage />);
    expect(await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).toBeInTheDocument();

    // Alice arms the destructive account-deletion input and starts a deferred export.
    const deleteInput = screen.getByLabelText(/Type DELETE MY ACCOUNT/);
    await user.type(deleteInput, "DELETE MY ACCOUNT");
    expect(screen.getByRole("button", { name: "Delete account from active stores" })).toBeEnabled();

    let resolveExport!: (blob: Blob) => void;
    apiMock.downloadPrivacyExport.mockImplementationOnce(
      () => new Promise((res) => { resolveExport = res; }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Download machine JSON" }));
    await waitFor(() => expect(apiMock.downloadPrivacyExport).toHaveBeenCalledTimes(1));

    // Switch to Bob: Alice's personal field disappears and the delete button is disarmed on frame 0.
    apiMock.privacySovereignty.mockResolvedValueOnce(EMPTY_SOVEREIGNTY);
    authState.user = { id: "bob" };
    rerender(<PrivacyPage />);
    expect(screen.queryByRole("heading", { name: "auditory.binaural_tolerance" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Type DELETE MY ACCOUNT/)).toHaveValue("");
    expect(screen.getByRole("button", { name: "Delete account from active stores" })).toBeDisabled();

    // Alice's late export must NOT trigger a download on Bob's browser.
    await act(async () => {
      resolveExport(new Blob(["alice-private-data"]));
      await Promise.resolve();
    });
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    unmount();
  });

  it("ignores late settlements on unmount across consent, storage, correction, and erasure flows", async () => {
    // 1. Unmount during saveChoice (resolve + reject) and post-save load().
    let resolveConsent!: (v: unknown) => void;
    apiMock.recordPrivacyConsent.mockImplementationOnce(() => new Promise((r) => { resolveConsent = r; }));
    const u1 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    u1.unmount();
    await act(async () => { resolveConsent({}); await Promise.resolve(); });

    let rejectConsent!: (e: unknown) => void;
    apiMock.recordPrivacyConsent.mockImplementationOnce(() => new Promise((_r, j) => { rejectConsent = j; }));
    const u2 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    u2.unmount();
    await act(async () => { rejectConsent(new Error("late consent")); await Promise.resolve(); });

    // 2. Unmount during clearFunctional & clearAndSignOut (after logout and after clearAllBrowserData).
    let resolveClear!: (v: unknown) => void;
    browserMock.clearFunctionalBrowserData.mockImplementationOnce(() => new Promise((r) => { resolveClear = r; }));
    const u3 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Clear preferences, notes & cache" }));
    u3.unmount();
    await act(async () => {
      resolveClear({ storageKeys: [], caches: [], serviceWorkers: 0, failed: [] });
      await Promise.resolve();
    });

    browserMock.clearAllBrowserData.mockClear();
    browserMock.rememberIncompleteCleanup.mockClear();
    let resolveLogout!: () => void;
    authState.logout.mockImplementationOnce(() => new Promise<void>((r) => { resolveLogout = r; }));
    const u4 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    u4.unmount();
    await act(async () => {
      resolveLogout();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();
    expect(browserMock.rememberIncompleteCleanup).toHaveBeenCalledWith([]);
    expect(router.replace).not.toHaveBeenCalled();

    let rejectLogout!: (e: unknown) => void;
    authState.logout.mockImplementationOnce(() => new Promise<void>((_r, j) => { rejectLogout = j; }));
    const u5 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    u5.unmount();
    await act(async () => { rejectLogout(new Error("late logout")); await Promise.resolve(); });

    let resolveWipe!: (v: unknown) => void;
    browserMock.clearAllBrowserData.mockImplementationOnce(() => new Promise((r) => { resolveWipe = r; }));
    const u6 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Sign out & clear preferences, notes and cache" }));
    await waitFor(() => expect(resolveWipe).toBeDefined());
    u6.unmount();
    await act(async () => {
      resolveWipe({ storageKeys: [], caches: [], serviceWorkers: 0, failed: [] });
      await Promise.resolve();
    });
    expect(router.replace).not.toHaveBeenCalled();

    // 3. Unmount during correctProfileField, deleteField, export reject, and deleteAccount.
    apiMock.privacySovereignty.mockResolvedValue(PERSONAL_SOVEREIGNTY);
    let resolveCorrect!: (v: unknown) => void;
    apiMock.appendBodyProfileRevision.mockImplementationOnce(() => new Promise((r) => { resolveCorrect = r; }));
    const u7 = render(<PrivacyPage />);
    const card7 = (await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).closest("article")!;
    fireEvent.click(within(card7).getByRole("button", { name: "Save correction" }));
    u7.unmount();
    await act(async () => { resolveCorrect({ revision: 2 }); await Promise.resolve(); });

    let resolveDeleteField!: (v: unknown) => void;
    apiMock.deletePrivacyFields.mockImplementationOnce(() => new Promise((r) => { resolveDeleteField = r; }));
    const u8 = render(<PrivacyPage />);
    const card8 = (await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).closest("article")!;
    fireEvent.click(within(card8).getByRole("button", { name: "Delete this field" }));
    u8.unmount();
    await act(async () => {
      resolveDeleteField({ deletion: { revision: 2 }, compiler_reset: { required: false, consequence: "" } });
      await Promise.resolve();
    });

    let rejectExport!: (e: unknown) => void;
    apiMock.downloadPrivacyExport.mockImplementationOnce(() => new Promise((_r, j) => { rejectExport = j; }));
    const u9 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Download machine JSON" }));
    u9.unmount();
    await act(async () => { rejectExport(new Error("late export")); await Promise.resolve(); });

    browserMock.clearAllBrowserData.mockClear();
    let resolveErase!: (v: unknown) => void;
    apiMock.deletePrivacyAccount.mockImplementationOnce(() => new Promise((r) => { resolveErase = r; }));
    const u10 = render(<PrivacyPage />);
    fireEvent.change(await screen.findByLabelText(/Type DELETE MY ACCOUNT/), {
      target: { value: "DELETE MY ACCOUNT" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    u10.unmount();
    await act(async () => {
      resolveErase({ job: { job_id: "j", operation: "erasure", status: "completed" }, receipt: { status: "completed", receipt_digest: "c", components: [] }, artifacts: {} });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledOnce();

    // 4. Unmount during late reject on correction, field deletion, erasure, and post-save reload.
    let rejectCorrect!: (e: unknown) => void;
    apiMock.appendBodyProfileRevision.mockImplementationOnce(() => new Promise((_r, j) => { rejectCorrect = j; }));
    const u11 = render(<PrivacyPage />);
    const card11 = (await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).closest("article")!;
    fireEvent.click(within(card11).getByRole("button", { name: "Save correction" }));
    u11.unmount();
    await act(async () => { rejectCorrect(new Error("late correct")); await Promise.resolve(); });

    let rejectDelField!: (e: unknown) => void;
    apiMock.deletePrivacyFields.mockImplementationOnce(() => new Promise((_r, j) => { rejectDelField = j; }));
    const u12 = render(<PrivacyPage />);
    const card12 = (await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).closest("article")!;
    fireEvent.click(within(card12).getByRole("button", { name: "Delete this field" }));
    u12.unmount();
    await act(async () => { rejectDelField(new Error("late del")); await Promise.resolve(); });

    let rejectErase!: (e: unknown) => void;
    apiMock.deletePrivacyAccount.mockImplementationOnce(() => new Promise((_r, j) => { rejectErase = j; }));
    const u13 = render(<PrivacyPage />);
    fireEvent.change(await screen.findByLabelText(/Type DELETE MY ACCOUNT/), {
      target: { value: "DELETE MY ACCOUNT" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    u13.unmount();
    await act(async () => { rejectErase(new Error("late erase")); await Promise.resolve(); });

    // Unmount during initial effect (resolve + reject) and post-save load() (resolve + reject).
    let resInit!: (v: typeof REGISTRY) => void;
    apiMock.privacyRegistry.mockImplementationOnce(() => new Promise((r) => { resInit = r; }));
    const u14 = render(<PrivacyPage />);
    u14.unmount();
    await act(async () => { resInit(REGISTRY); await Promise.resolve(); });

    let rejInit!: (e: unknown) => void;
    apiMock.privacyRegistry.mockImplementationOnce(() => new Promise((_r, j) => { rejInit = j; }));
    const u15 = render(<PrivacyPage />);
    u15.unmount();
    await act(async () => { rejInit(new Error("late init")); await Promise.resolve(); });

    // Post-save load() active error and unmount paths.
    apiMock.privacyRegistry.mockResolvedValueOnce(REGISTRY).mockRejectedValueOnce(new Error("reload failed"));
    const u16 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    expect(await screen.findByText("reload failed")).toBeInTheDocument();
    u16.unmount();

    let resReload!: (v: typeof REGISTRY) => void;
    apiMock.privacyRegistry
      .mockResolvedValueOnce(REGISTRY)
      .mockImplementationOnce(() => new Promise((r) => { resReload = r; }));
    const u17 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => expect(resReload).toBeDefined());
    u17.unmount();
    await act(async () => { resReload(REGISTRY); await Promise.resolve(); });

    let rejReload!: (e: unknown) => void;
    apiMock.privacyRegistry
      .mockResolvedValueOnce(REGISTRY)
      .mockImplementationOnce(() => new Promise((_r, j) => { rejReload = j; }));
    const u18 = render(<PrivacyPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Allow" }));
    await waitFor(() => expect(rejReload).toBeDefined());
    u18.unmount();
    await act(async () => { rejReload(new Error("late reload")); await Promise.resolve(); });

    // Unmount after deletePrivacyAccount resolves while clearAllBrowserData is pending.
    let resEraseWipe!: (v: unknown) => void;
    browserMock.clearAllBrowserData.mockImplementationOnce(() => new Promise((r) => { resEraseWipe = r; }));
    const u19 = render(<PrivacyPage />);
    fireEvent.change(await screen.findByLabelText(/Type DELETE MY ACCOUNT/), {
      target: { value: "DELETE MY ACCOUNT" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    await waitFor(() => expect(resEraseWipe).toBeDefined());
    u19.unmount();
    await act(async () => {
      resEraseWipe({ storageKeys: [], caches: [], serviceWorkers: 0, failed: [] });
      await Promise.resolve();
    });
  });

  it("renders expired/declined decisions, mail link, non-string/empty fields, tombstones, and lineage", async () => {
    apiMock.privacyRegistry.mockResolvedValue({
      ...REGISTRY,
      purposes: [
        DEVICE_PURPOSE,
        {
          ...DEVICE_PURPOSE,
          id: "PUR-EXPIRED",
          label: "Expired optional purpose",
        },
        {
          ...DEVICE_PURPOSE,
          id: "PUR-MAIL-OPTIONAL",
          label: "Optional mail",
        },
      ],
    });
    apiMock.privacyConsents.mockResolvedValue([
      {
        purpose_id: "PUR-DEVICE",
        notice_version: "2026-07-30.1",
        granted: false,
        decision_code: "user.choice",
        policy_region: "ch",
        decision_source: "user.explicit_choice",
        expires_at: null,
        state: "declined",
        created_at: "2026-08-01T00:00:00+00:00",
      },
      {
        purpose_id: "PUR-EXPIRED",
        notice_version: "2026-07-30.1",
        granted: true,
        decision_code: "user.choice",
        policy_region: "eea",
        decision_source: "user.explicit_choice",
        expires_at: "2025-01-01T00:00:00+00:00",
        state: "expired",
        created_at: "2024-01-01T00:00:00+00:00",
      },
    ]);
    apiMock.privacySovereignty.mockResolvedValue({
      ...PERSONAL_SOVEREIGNTY,
      body_and_sensory_profile: {
        ...PERSONAL_SOVEREIGNTY.body_and_sensory_profile,
        revisions: [
          {
            ...PERSONAL_SOVEREIGNTY.body_and_sensory_profile.revisions[0],
            fields: [
              {
                ...PERSONAL_SOVEREIGNTY.body_and_sensory_profile.revisions[0].fields[0],
                field_id: "FLD-NULL",
                path: "auditory.empty",
                value: null,
                allowed_values: [],
              },
              {
                ...PERSONAL_SOVEREIGNTY.body_and_sensory_profile.revisions[0].fields[0],
                field_id: "FLD-OBJ",
                path: "auditory.custom",
                value: { hz: 40 },
                allowed_values: ["low", "high"],
              },
            ],
          },
        ],
      },
      context_profile: {
        ...PERSONAL_SOVEREIGNTY.context_profile,
        snapshot: {
          ...PERSONAL_SOVEREIGNTY.context_profile.snapshot,
          fields: [],
        },
      },
      field_deletion_tombstones: [
        {
          tombstone_id: "tomb-1",
          domain: "body_profile",
          field_ids: ["FLD-OLD"],
          previous_revision: 1,
          resulting_revision: 2,
        },
      ],
      derived_data_lineage: [
        {
          consumer: "protocol_compiler",
          sources: [
            { domain: "body_profile", revision: 2 },
            { domain: "context_profile", revision: null },
          ],
          reset_consequence: "Rebuilds on next compile.",
        },
      ],
    });

    render(<PrivacyPage />);
    expect(await screen.findByText("Not allowed")).toBeInTheDocument();
    expect(screen.getByText("Expired — choice required again")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Manage digest, research and marketing mail choices/ })).toHaveAttribute(
      "href",
      "/mail/preferences",
    );
    expect(screen.getByText(/expires with the notice version/)).toBeInTheDocument();
    expect(screen.getByText("No value retained")).toBeInTheDocument();
    expect(screen.getByText('{"hz":40}')).toBeInTheDocument();
    expect(screen.getByText("No live context values are retained.")).toBeInTheDocument();
    expect(screen.getByText(/body_profile: FLD-OLD/)).toBeInTheDocument();
    expect(screen.getByText(/Derived consumer: protocol compiler/)).toBeInTheDocument();
    expect(screen.getByText(/context_profile revision none/)).toBeInTheDocument();
  });

  it("surfaces active errors across load, consent, correction, field deletion, export, and erasure", async () => {
    // 1. Initial load failure (non-Error fallback).
    apiMock.privacyRegistry.mockRejectedValueOnce("opaque-load");
    const first = render(<PrivacyPage />);
    expect(await screen.findByText("Could not load privacy controls")).toBeInTheDocument();
    first.unmount();

    // 2. Hydration loader state.
    authState.user = null;
    authState.hydrated = false;
    const loadingView = render(<PrivacyPage />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
    loadingView.unmount();

    // 3. Active errors on saveChoice, correctProfileField, deleteField, downloadExport, deleteAccount.
    authState.user = { id: "u1" };
    authState.hydrated = true;
    apiMock.privacySovereignty.mockResolvedValue(PERSONAL_SOVEREIGNTY);
    apiMock.recordPrivacyConsent.mockRejectedValueOnce(new Error("consent failed"));
    apiMock.appendBodyProfileRevision.mockRejectedValueOnce(new Error("correction failed"));
    apiMock.deletePrivacyFields.mockRejectedValueOnce(new Error("field delete failed"));
    apiMock.downloadPrivacyExport.mockRejectedValueOnce(new Error("export failed"));
    apiMock.deletePrivacyAccount.mockRejectedValueOnce(new Error("erasure failed"));

    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Allow" }));
    expect(await screen.findByText("consent failed")).toBeInTheDocument();

    const card = (await screen.findByRole("heading", { name: "auditory.binaural_tolerance" })).closest("article")!;
    await user.click(within(card).getByRole("button", { name: "Save correction" }));
    expect(await screen.findByText("correction failed")).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Delete this field" }));
    expect(await screen.findByText("field delete failed")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Download machine JSON" }));
    expect(await screen.findByText("export failed")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Type DELETE MY ACCOUNT/), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    expect(await screen.findByText("erasure failed")).toBeInTheDocument();
  });

  it("retains the session and exact idempotency key on a partial receipt and cleans up once retry completes", async () => {
    apiMock.deletePrivacyAccount
      .mockResolvedValueOnce({
        job: { job_id: "job-partial", operation: "erasure", status: "partial" },
        receipt: {
          status: "partial",
          receipt_digest: "c".repeat(64),
          components: [
            { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
            { component_id: "CMP-BILLING", component_status: "failed", action_code: "billing.unavailable", record_count: 0 },
          ],
        },
        artifacts: {},
      })
      .mockResolvedValueOnce({
        job: { job_id: "job-partial", operation: "erasure", status: "completed" },
        receipt: {
          status: "completed",
          receipt_digest: "d".repeat(64),
          components: [
            { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
            { component_id: "CMP-BILLING", component_status: "retained", action_code: "billing.grant_retained", record_count: 1 },
          ],
        },
        artifacts: {},
      });

    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.type(await screen.findByLabelText(/Type.*DELETE MY ACCOUNT/i), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));

    expect(await screen.findByText("Receipt status: partial")).toBeInTheDocument();
    // Session cookie and browser storage MUST stay intact for scoped recovery retry.
    expect(apiMock.logout).not.toHaveBeenCalled();
    expect(browserMock.clearAllBrowserData).not.toHaveBeenCalled();
    const firstKey = apiMock.deletePrivacyAccount.mock.calls[0]?.[0];
    expect(typeof firstKey).toBe("string");

    // Retrying reuses the exact same idempotency_key; once completed, logout & cleanup run.
    await user.click(screen.getByRole("button", { name: "Retry incomplete deletion" }));
    expect(await screen.findByText("Receipt status: completed")).toBeInTheDocument();
    expect(apiMock.deletePrivacyAccount).toHaveBeenNthCalledWith(2, firstKey);
    expect(apiMock.logout).toHaveBeenCalledTimes(1);
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledTimes(1);
  });

  it("offers a partial receipt the full sign-out as its Finish", async () => {
    apiMock.deletePrivacyAccount.mockResolvedValueOnce({
      job: { job_id: "job-partial", operation: "erasure", status: "partial" },
      receipt: {
        status: "partial",
        receipt_digest: "e".repeat(64),
        components: [
          { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
          { component_id: "CMP-BILLING", component_status: "failed", action_code: "billing.unavailable", record_count: 0 },
        ],
      },
      artifacts: {},
    });
    const user = userEvent.setup();
    render(<PrivacyPage />);
    await user.type(await screen.findByLabelText(/Type.*DELETE MY ACCOUNT/i), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    expect(await screen.findByText("Receipt status: partial")).toBeInTheDocument();
    // The session is still live, so Finish signs out and clears this browser itself.
    expect(screen.queryByRole("button", { name: "Finish: return to sign in" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Finish: sign out and clear local preferences" }));
    expect(authState.logout).toHaveBeenCalledOnce();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/login"));
  });

  it("preserves the erasure idempotency key across an interrupted attempt and reload", async () => {
    apiMock.deletePrivacyAccount
      .mockRejectedValueOnce(new Error("transient outage"))
      .mockResolvedValueOnce({
        job: { job_id: "job-resumed", operation: "erasure", status: "completed" },
        receipt: {
          status: "completed",
          receipt_digest: "e".repeat(64),
          components: [],
        },
        artifacts: {},
      });

    const user = userEvent.setup();
    const view = render(<PrivacyPage />);
    await user.type(await screen.findByLabelText(/Type.*DELETE MY ACCOUNT/i), "DELETE MY ACCOUNT");
    await user.click(screen.getByRole("button", { name: "Delete account from active stores" }));
    expect(await screen.findByText("transient outage")).toBeInTheDocument();
    const firstKey = apiMock.deletePrivacyAccount.mock.calls[0]?.[0];
    expect(apiMock.logout).not.toHaveBeenCalled();

    // Simulate reload: remounting recovers the pending key and resumes the same job.
    view.unmount();
    render(<PrivacyPage />);
    await user.click(await screen.findByRole("button", { name: "Retry incomplete deletion" }));
    expect(await screen.findByText("Receipt status: completed")).toBeInTheDocument();
    expect(apiMock.deletePrivacyAccount).toHaveBeenNthCalledWith(2, firstKey);
    expect(apiMock.logout).toHaveBeenCalledTimes(1);
  });

  it("resumes a partial account deletion across reload even when /auth/me is already closed (user is null)", async () => {
    sessionStorage.setItem("fluctara.privacy-pending-erasure.v1", "erase-account-reloaded-key");
    authState.user = null;
    apiMock.deletePrivacyAccount.mockResolvedValueOnce({
      job: { job_id: "job-reloaded", operation: "erasure", status: "completed" },
      receipt: {
        status: "completed",
        receipt_digest: "f".repeat(64),
        components: [
          { component_id: "CMP-AUTH", component_status: "completed", action_code: "auth.erased", record_count: 1 },
          { component_id: "CMP-BILLING", component_status: "retained", action_code: "billing.grant_retained", record_count: 1 },
        ],
      },
      artifacts: {},
    });

    const user = userEvent.setup();
    render(<PrivacyPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(await screen.findByText("Resume incomplete account deletion")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Retry incomplete deletion" }));

    expect(apiMock.deletePrivacyAccount).toHaveBeenCalledWith("erase-account-reloaded-key");
    expect(await screen.findByText("Receipt status: completed")).toBeInTheDocument();
    expect(apiMock.logout).toHaveBeenCalledTimes(1);
    expect(browserMock.clearAllBrowserData).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem("fluctara.privacy-pending-erasure.v1")).toBeNull();
  });
});