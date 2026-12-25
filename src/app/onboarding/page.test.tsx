// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Progressive calibration-first onboarding tests

import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ONBOARDING_DRAFT_KEY,
  newOnboardingDraft,
  onboardingDraftKey,
  saveOnboardingDraft,
} from "@/lib/onboarding";

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "u1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  onboardingGoals: vi.fn(),
  privacyRegistry: vi.fn(),
  privacySovereignty: vi.fn(),
  recordPrivacyConsent: vi.fn(),
  appendBodyProfileRevision: vi.fn(),
  withdrawPrivacyConsent: vi.fn(),
  deletePrivacyFields: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({ useAuth: () => authState }));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import OnboardingPage from "./page";

const PROFILE_FIELD = {
  field_id: "FLD-AUD-BINAURAL",
  path: "auditory.binaural_tolerance",
  state: "value",
  value: "low",
  provenance: "self_report",
  measurement_method: null,
  confidence: "declared",
  effective_at: "2026-08-26T06:00:00Z",
  expires_at: null,
  correction_of_revision: null,
  category: "auditory",
  explanation: "Starting comfort",
  minimisation: "allowlist",
  allowed_values: ["low", "high"],
  max_freshness_hours: 720,
};

const EMPTY_SOVEREIGNTY = {
  schema_version: "fluctara.user-sovereignty.v1",
  body_and_sensory_profile: null,
  context_profile: null,
  field_deletion_tombstones: [],
  consent_decisions: [],
  derived_data_lineage: [],
  deletion_boundaries: [],
};

const REVISION = {
  profile_id: "profile-u1",
  revision: 1,
  schema_version: "fluctara.body-sensory-profile.v1",
  notice_version: "2026-07-30.1",
  purpose_id: "PUR-PERSONALISE",
  fields: [PROFILE_FIELD],
  created_at: "2026-08-26T06:00:00Z",
  previous_digest: null,
  digest: "a".repeat(64),
};

async function ready() {
  expect(await screen.findByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
}

async function continueToReview(user: ReturnType<typeof userEvent.setup>) {
  for (let index = 0; index < 7; index += 1) {
    await user.click(screen.getByRole("button", { name: "Continue" }));
  }
  expect(screen.getByRole("heading", { name: "Review before saving" })).toBeVisible();
}

beforeEach(() => {
  localStorage.clear();
  router.replace.mockReset();
  router.push.mockReset();
  authState.user = { id: "u1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.onboardingGoals.mockReset().mockResolvedValue({
    goals: { focus: "focus_attention", sleep: "sleep_induction" },
  });
  apiMock.privacyRegistry.mockReset().mockResolvedValue({
    purpose_registry_version: "2026-07-30.1",
    purposes: [{ id: "PUR-PERSONALISE", notice_version: "2026-09-01.2" }],
  });
  apiMock.privacySovereignty.mockReset().mockResolvedValue(EMPTY_SOVEREIGNTY);
  apiMock.recordPrivacyConsent.mockReset().mockResolvedValue({ granted: true });
  apiMock.appendBodyProfileRevision.mockReset().mockResolvedValue(REVISION);
  apiMock.withdrawPrivacyConsent.mockReset().mockResolvedValue({ withdrawn: true });
  apiMock.deletePrivacyFields.mockReset().mockResolvedValue({ deletion: { revision: 2 } });
});

afterEach(() => cleanup());

describe("OnboardingPage access and continuity", () => {
  it("redirects a signed-out visitor and waits for hydration", () => {
    authState.user = null;
    render(<OnboardingPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
    cleanup();
    router.replace.mockReset();
    authState.hydrated = false;
    render(<OnboardingPage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading…")).toBeVisible();
  });

  it("restores an interrupted draft at its exact step", async () => {
    saveOnboardingDraft(localStorage, "u1", { ...newOnboardingDraft("resume-1"), step: 3 });
    render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Tactile output" })).toBeVisible();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "4");
  });

  it("skips without persistence and starts over from any step", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await ready();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Skip onboarding" }));
    expect(router.push).toHaveBeenCalledWith("/session");
  });

  it("surfaces typed and untyped load failures while preserving the local journey", async () => {
    apiMock.onboardingGoals.mockRejectedValueOnce(new Error("catalogue unavailable"));
    render(<OnboardingPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("catalogue unavailable");
    expect(screen.getByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
    cleanup();
    apiMock.onboardingGoals.mockRejectedValueOnce("offline");
    render(<OnboardingPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load onboarding");
  });
});

describe("OnboardingPage calibration journey", () => {
  it("supports keyboard-friendly optional paths, saves a receipt, and revokes it", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await ready();
    expect(screen.getByText(/not a hearing, vision, neurological, or medical test/i)).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Prefer not to answer"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Reduce motion"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByText("No tactile preference will be stored.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("radio", { name: /No audio device/ })).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.selectOptions(screen.getByLabelText("Screen reader"), "prefer_not_to_say");
    await user.selectOptions(screen.getByLabelText("Keyboard navigation"), "disabled");
    await user.selectOptions(screen.getByLabelText("Captions and text equivalents"), "always");
    await user.selectOptions(screen.getByLabelText("Touch target size"), "enlarged");
    await user.selectOptions(screen.getByLabelText("Sensory alternative"), "text");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    const focus = screen.getByRole("button", { name: "Focus" });
    await user.click(focus);
    expect(focus).toHaveAttribute("aria-pressed", "true");
    await user.click(focus);
    await user.click(focus);
    await user.selectOptions(
      screen.getByLabelText("Experience with sensory wellness tools"),
      "familiar",
    );
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Screen reader")).toHaveValue("prefer_not_to_say");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    const save = screen.getByRole("button", { name: "Save calibration" });
    expect(save).toBeDisabled();
    expect(screen.getByLabelText("Save personalisation choices").closest('[lang="en"][translate="no"]')).toBeInTheDocument();
    await user.click(screen.getByLabelText("Save personalisation choices"));
    expect(save).toBeEnabled();
    await user.click(save);

    expect(await screen.findByText("Calibration saved")).toBeVisible();
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(JSON.parse(localStorage.getItem("fluctara_accessibility") ?? "{}")).toMatchObject({
      reducedMotion: true,
    });
    expect(screen.getByText("Calibration receipt · revision 1")).toBeVisible();
    expect(screen.getByRole("link", { name: "Inspect, correct, delete or export" })).toHaveAttribute(
      "href",
      "/privacy",
    );
    expect(screen.getByRole("link", { name: "Check headphones and measure hearing" })).toHaveAttribute(
      "href",
      "/calibration",
    );
    expect(apiMock.recordPrivacyConsent).toHaveBeenCalledWith({
      purpose: "PUR-PERSONALISE",
      granted: true,
      notice_version: "2026-09-01.2",
      policy_region: "unknown",
    });
    expect(apiMock.appendBodyProfileRevision).toHaveBeenCalledWith(
      expect.objectContaining({
        expected_revision: 0,
        purpose_id: "PUR-PERSONALISE",
        notice_version: "2026-09-01.2",
      }),
    );

    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    expect(await screen.findByText("Calibration revoked and saved fields deleted")).toBeVisible();
    expect(document.documentElement.dataset.reduceMotion).toBe("false");
    expect(apiMock.withdrawPrivacyConsent).toHaveBeenCalledWith("PUR-PERSONALISE");
    expect(apiMock.deletePrivacyFields).toHaveBeenCalledWith({
      domain: "body_profile",
      idempotency_key: "onboarding-revoke-1",
      expected_revision: 1,
      field_ids: [
        "FLD-AUD-BINAURAL",
        "FLD-VIS-MOTION",
        "FLD-ACCESS-SCREEN",
        "FLD-ACCESS-KEYBOARD",
        "FLD-ACCESS-CAPTIONS",
        "FLD-ACCESS-TOUCH",
        "FLD-ACCESS-ALTERNATIVE",
        "FLD-PREF-EXPERIENCE",
      ],
    });
  });

  it("handles a prior profile, headphones, tactile output, and no diff", async () => {
    const priorRevision = { ...REVISION, fields: [PROFILE_FIELD] };
    apiMock.privacySovereignty.mockResolvedValue({
      ...EMPTY_SOVEREIGNTY,
      body_and_sensory_profile: {
        profile_id: "profile-u1",
        current_revision: 1,
        revisions: [priorRevision],
      },
    });
    apiMock.appendBodyProfileRevision.mockResolvedValue({ ...REVISION, revision: 2 });
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await ready();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Available — enable when supported"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Headphones"));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByLabelText("Save personalisation choices"));
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("No profile values changed.")).toBeVisible();
    expect(apiMock.appendBodyProfileRevision).toHaveBeenCalledWith(
      expect.objectContaining({ expected_revision: 1 }),
    );
    await user.click(screen.getByRole("button", { name: "Start over" }));
    expect(screen.getByRole("heading", { name: "Your setup, at your pace" })).toBeVisible();
  });

  it("synchronises standard motion and leaves accessibility untouched on prefer_not_to_say", async () => {
    const user = userEvent.setup();
    saveOnboardingDraft(localStorage, "u1", {
      ...newOnboardingDraft("std-motion"),
      step: 7,
      visualMotion: "standard",
      consent: true,
    });
    document.documentElement.dataset.reduceMotion = "true";
    render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    expect(document.documentElement.dataset.reduceMotion).toBe("false");
    cleanup();

    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({ reducedMotion: true, highContrast: false, dyslexiaFont: false, fontScale: 1 }),
    );
    document.documentElement.dataset.reduceMotion = "true";
    saveOnboardingDraft(localStorage, "u1", {
      ...newOnboardingDraft("skip-motion"),
      step: 7,
      visualMotion: "prefer_not_to_say",
      consent: true,
    });
    render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
  });

  it("keeps the saved draft on typed and untyped submission failures", async () => {
    const user = userEvent.setup();
    apiMock.recordPrivacyConsent.mockRejectedValueOnce(new Error("consent store unavailable"));
    render(<OnboardingPage />);
    await ready();
    await continueToReview(user);
    await user.click(screen.getByLabelText("Save personalisation choices"));
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("consent store unavailable");
    cleanup();

    apiMock.recordPrivacyConsent.mockRejectedValueOnce("failed");
    render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not save calibration");
  });

  it("surfaces typed and untyped revocation failures", async () => {
    const user = userEvent.setup();
    render(<OnboardingPage />);
    await ready();
    await continueToReview(user);
    await user.click(screen.getByLabelText("Save personalisation choices"));
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    await screen.findByText("Calibration saved");
    apiMock.withdrawPrivacyConsent.mockRejectedValueOnce(new Error("withdrawal unavailable"));
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("withdrawal unavailable");
    apiMock.withdrawPrivacyConsent.mockRejectedValueOnce("failed");
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not revoke calibration");

    apiMock.deletePrivacyFields.mockRejectedValueOnce(new Error("stale revision"));
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "permission was withdrawn, but the saved fields still need deletion: stale revision",
    );
    apiMock.deletePrivacyFields.mockRejectedValueOnce("failed");
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "permission was withdrawn, but the saved fields still need deletion: deletion failed",
    );
  });

  it("isolates drafts, completion receipts and revision baselines across account switches and handles empty revisions", async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      ONBOARDING_DRAFT_KEY,
      JSON.stringify({ ...newOnboardingDraft("legacy-unscoped"), step: 7, consent: true }),
    );
    saveOnboardingDraft(localStorage, "u1", {
      ...newOnboardingDraft("acct-a"),
      step: 7,
      consent: true,
    });
    const { rerender } = render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    expect(localStorage.getItem(ONBOARDING_DRAFT_KEY)).toBeNull();

    // Switching to User B before saving must NOT restore User A's draft or consent tick.
    authState.user = { id: "u2", email: "b@b.c", display_name: "Second" };
    apiMock.privacySovereignty.mockResolvedValueOnce({
      ...EMPTY_SOVEREIGNTY,
      body_and_sensory_profile: {
        profile_id: "profile-u2",
        current_revision: 0,
        revisions: [],
      },
    });
    rerender(<OnboardingPage />);
    await ready();
    expect(screen.queryByRole("heading", { name: "Review before saving" })).not.toBeInTheDocument();

    // Switching back to User A restores User A's own draft and saves cleanly.
    authState.user = { id: "u1", email: "a@b.c", display_name: "Tester" };
    rerender(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    expect(screen.getByLabelText("Save personalisation choices")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration receipt · revision 1")).toBeVisible();

    // Switch back to User B whose sovereignty profile carries an empty revisions array.
    authState.user = { id: "u2", email: "b@b.c", display_name: "Second" };
    apiMock.privacySovereignty.mockResolvedValueOnce({
      ...EMPTY_SOVEREIGNTY,
      body_and_sensory_profile: {
        profile_id: "profile-u2",
        current_revision: 0,
        revisions: [],
      },
    });
    rerender(<OnboardingPage />);
    expect(screen.queryByText("Calibration receipt · revision 1")).not.toBeInTheDocument();
    await ready();
    await continueToReview(user);
    expect(screen.getByLabelText("Save personalisation choices")).not.toBeChecked();
    await user.click(screen.getByLabelText("Save personalisation choices"));
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(apiMock.appendBodyProfileRevision).toHaveBeenLastCalledWith(
      expect.objectContaining({ expected_revision: 0 }),
    );
  });

  it("completes server deletion on plain unmount and clears draft/motion after unmount save", async () => {
    const user = userEvent.setup();
    let resolveRevision!: (value: unknown) => void;
    let resolveWithdraw!: (value: unknown) => void;
    let resolveDelete!: (value: unknown) => void;

    // 1. Plain unmount while revision save is pending clears the draft and applies motion preference.
    saveOnboardingDraft(localStorage, "u1", {
      ...newOnboardingDraft("unmount-save"),
      step: 7,
      visualMotion: "reduce",
      consent: true,
    });
    document.documentElement.dataset.reduceMotion = "false";
    apiMock.appendBodyProfileRevision.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRevision = resolve;
        }),
    );
    const first = render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    first.unmount();
    await act(async () => {
      resolveRevision(REVISION);
      await Promise.resolve();
    });
    expect(localStorage.getItem(onboardingDraftKey("u1"))).toBeNull();
    expect(document.documentElement.dataset.reduceMotion).toBe("true");

    // 2. Plain unmount while revoke withdrawal is pending still deletes saved fields for the same account.
    saveOnboardingDraft(localStorage, "u1", {
      ...newOnboardingDraft("unmount-revoke"),
      step: 7,
      visualMotion: "reduce",
      consent: true,
    });
    const second = render(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    apiMock.withdrawPrivacyConsent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve;
        }),
    );
    apiMock.deletePrivacyFields.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    second.unmount();
    await act(async () => {
      resolveWithdraw({ withdrawn: true });
      await Promise.resolve();
    });
    expect(apiMock.deletePrivacyFields).toHaveBeenCalledWith(
      expect.objectContaining({
        domain: "body_profile",
        expected_revision: 1,
        field_ids: expect.arrayContaining(["FLD-VIS-MOTION"]),
      }),
    );
    await act(async () => {
      resolveDelete({ deletion: { revision: 2 } });
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.reduceMotion).toBe("false");
  });

  it("discards stale load, submit and revoke settlements after account switch", async () => {
    const user = userEvent.setup();
    let resolveLoadA!: (value: unknown) => void;
    let rejectLoadB!: (reason?: unknown) => void;
    let resolveConsent!: (value: unknown) => void;
    let resolveRevision!: (value: unknown) => void;
    let rejectSubmit!: (reason?: unknown) => void;
    let resolveWithdraw!: (value: unknown) => void;
    let resolveDelete!: (value: unknown) => void;
    let rejectDelete!: (reason?: unknown) => void;
    let rejectWithdraw!: (reason?: unknown) => void;

    // 1. Late load resolve/reject after account switch must not leak prior profile or error.
    apiMock.privacySovereignty.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLoadA = resolve;
        }),
    );
    const { rerender } = render(<OnboardingPage />);

    authState.user = { id: "u2", email: "b@b.c", display_name: "User B" };
    apiMock.privacySovereignty.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectLoadB = reject;
        }),
    );
    rerender(<OnboardingPage />);

    authState.user = { id: "u3", email: "c@b.c", display_name: "User C" };
    apiMock.privacySovereignty.mockResolvedValueOnce(EMPTY_SOVEREIGNTY);
    rerender(<OnboardingPage />);
    await ready();

    await act(async () => {
      resolveLoadA({
        ...EMPTY_SOVEREIGNTY,
        body_and_sensory_profile: {
          profile_id: "profile-u1",
          current_revision: 9,
          revisions: [REVISION],
        },
      });
      rejectLoadB(new Error("stale load failure"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // 2. Account switch mid-submit (consent pending, revision pending, rejection pending).
    saveOnboardingDraft(localStorage, "u4", { ...newOnboardingDraft("sub-1"), step: 7, consent: true });
    authState.user = { id: "u4", email: "d@b.c", display_name: "User D" };
    rerender(<OnboardingPage />);
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    apiMock.recordPrivacyConsent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveConsent = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    saveOnboardingDraft(localStorage, "u5", {
      ...newOnboardingDraft("sub-1b"),
      step: 7,
      visualMotion: "reduce",
      consent: true,
    });
    authState.user = { id: "u5", email: "e@b.c", display_name: "User E" };
    rerender(<OnboardingPage />);
    await act(async () => {
      resolveConsent({ granted: true });
      await Promise.resolve();
    });
    expect(apiMock.appendBodyProfileRevision).not.toHaveBeenCalled();

    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    document.documentElement.dataset.reduceMotion = "false";
    apiMock.appendBodyProfileRevision.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRevision = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    saveOnboardingDraft(localStorage, "u6", { ...newOnboardingDraft("sub-1c"), step: 7, consent: true });
    authState.user = { id: "u6", email: "f@b.c", display_name: "User F" };
    rerender(<OnboardingPage />);
    await act(async () => {
      resolveRevision(REVISION);
      await Promise.resolve();
    });
    expect(localStorage.getItem(onboardingDraftKey("u5"))).toBeNull();
    expect(document.documentElement.dataset.reduceMotion).toBe("false");
    expect(screen.queryByText("Calibration saved")).not.toBeInTheDocument();

    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    apiMock.recordPrivacyConsent.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectSubmit = reject;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    saveOnboardingDraft(localStorage, "u7", { ...newOnboardingDraft("sub-1d"), step: 7, consent: true });
    authState.user = { id: "u7", email: "g@b.c", display_name: "User G" };
    rerender(<OnboardingPage />);
    await act(async () => {
      rejectSubmit(new Error("late submit error"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // 3. Account switch mid-revoke (withdraw pending, delete pending, delete reject, withdraw reject).
    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    apiMock.withdrawPrivacyConsent.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveWithdraw = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    authState.user = { id: "u8", email: "h@b.c", display_name: "User H" };
    saveOnboardingDraft(localStorage, "u8", { ...newOnboardingDraft("sub-2"), step: 7, consent: true });
    rerender(<OnboardingPage />);
    await act(async () => {
      resolveWithdraw({ withdrawn: true });
      await Promise.resolve();
    });
    expect(apiMock.deletePrivacyFields).not.toHaveBeenCalled();

    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    document.documentElement.dataset.reduceMotion = "true";
    apiMock.deletePrivacyFields.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveDelete = resolve;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    authState.user = { id: "u9", email: "i@b.c", display_name: "User I" };
    saveOnboardingDraft(localStorage, "u9", { ...newOnboardingDraft("sub-3"), step: 7, consent: true });
    rerender(<OnboardingPage />);
    await act(async () => {
      resolveDelete({ deletion: { revision: 2 } });
      await Promise.resolve();
    });
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(screen.queryByText("Calibration revoked and saved fields deleted")).not.toBeInTheDocument();

    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    apiMock.deletePrivacyFields.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectDelete = reject;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    authState.user = { id: "u10", email: "j@b.c", display_name: "User J" };
    saveOnboardingDraft(localStorage, "u10", { ...newOnboardingDraft("sub-4"), step: 7, consent: true });
    rerender(<OnboardingPage />);
    await act(async () => {
      rejectDelete(new Error("late delete error"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(await screen.findByRole("heading", { name: "Review before saving" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save calibration" }));
    expect(await screen.findByText("Calibration saved")).toBeVisible();
    apiMock.withdrawPrivacyConsent.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          rejectWithdraw = reject;
        }),
    );
    await user.click(screen.getByRole("button", { name: "Revoke & delete this calibration" }));
    authState.user = { id: "u11", email: "k@b.c", display_name: "User K" };
    rerender(<OnboardingPage />);
    await act(async () => {
      rejectWithdraw(new Error("late withdraw error"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("offers all v2 sensory alternatives including gentle, monaural, bone conduction, and audio", async () => {
    const { buildProfileRevision, isOnboardingDraft, newOnboardingDraft } = await import(
      "@/lib/onboarding"
    );
    for (const alt of [
      "none",
      "audio",
      "bone_conduction",
      "monaural",
      "visual",
      "tactile",
      "text",
      "gentle",
    ] as const) {
      const draft = { ...newOnboardingDraft("draft-v2"), alternative: alt, consent: true };
      expect(isOnboardingDraft(draft)).toBe(true);
      const rev = buildProfileRevision(draft, [], 0, "v1", "2026-11-28T00:00:00Z");
      const field = rev.fields.find((f) => f.field_id === "FLD-ACCESS-ALTERNATIVE");
      expect(field).toEqual(
        expect.objectContaining({
          field_id: "FLD-ACCESS-ALTERNATIVE",
          state: "value",
          value: alt,
          provenance: "self_report",
        }),
      );
    }
  });
});
