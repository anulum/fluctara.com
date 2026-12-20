// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for authenticated mail preference management
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
const authState = vi.hoisted(() => ({
  user: { id: "1", email: "a@b.c", display_name: "Tester" } as
    | { id: string; email: string; display_name: string }
    | null,
  hydrated: true,
}));
const apiMock = vi.hoisted(() => ({
  getMailPreferences: vi.fn(),
  updateMailPreferences: vi.fn(),
  unsubscribeMail: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import MailPreferencesPage from "./page";

/** Render the page and wait until the saved preferences have unlocked the form. */
async function renderLoaded() {
  render(<MailPreferencesPage />);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Save mail preferences" })).toBeEnabled(),
  );
}

const OPTIONAL_LABELS = ["Digest summaries", "Research participation", "Product marketing"];
const UNSUBSCRIBE_LABELS = [
  "Unsubscribe from digest summaries",
  "Unsubscribe from research participation",
  "Unsubscribe from product marketing",
];

const DEFAULT_PREFS = {
  user_id: "1",
  security_enabled: true,
  account_enabled: true,
  billing_enabled: true,
  product_notice_enabled: true,
  digest_enabled: false,
  research_enabled: false,
  marketing_enabled: false,
  preferred_locale: "en",
  updated_at: null,
  consents: { digest: false, research: false, marketing: false },
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  apiMock.getMailPreferences.mockReset().mockResolvedValue(DEFAULT_PREFS);
  apiMock.updateMailPreferences.mockReset().mockImplementation(async (patch: {
    digest_enabled?: boolean;
    research_enabled?: boolean;
    marketing_enabled?: boolean;
    preferred_locale?: string;
  }) => ({
    ...DEFAULT_PREFS,
    ...patch,
    consents: {
      digest: patch.digest_enabled ?? false,
      research: patch.research_enabled ?? false,
      marketing: patch.marketing_enabled ?? false,
    },
  }));
  apiMock.unsubscribeMail.mockReset().mockResolvedValue({
    unsubscribed: true,
    purpose: "marketing",
    preferences: { ...DEFAULT_PREFS, marketing_enabled: false },
  });
});

afterEach(() => cleanup());

describe("MailPreferencesPage", () => {
  it("redirects unauthenticated users to login", () => {
    authState.user = null;
    render(<MailPreferencesPage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("renders required mail as read-only and optional mail as editable", async () => {
    render(<MailPreferencesPage />);

    expect(await screen.findByRole("heading", { name: "Mail preferences" })).toBeInTheDocument();
    expect(screen.getByText("Security alerts")).toBeInTheDocument();
    expect(screen.getAllByText("Required")).toHaveLength(4);
    expect(screen.getByRole("checkbox", { name: "Digest summaries" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Research participation" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Product marketing" })).not.toBeChecked();
  });

  it("saves optional preferences through the backend API", async () => {
    const user = userEvent.setup();
    await renderLoaded();

    await user.click(screen.getByRole("checkbox", { name: "Digest summaries" }));
    await user.click(screen.getByRole("checkbox", { name: "Product marketing" }));
    await user.selectOptions(screen.getByLabelText("Preferred language for email"), "sk");
    await user.click(screen.getByRole("button", { name: "Save mail preferences" }));

    expect(apiMock.updateMailPreferences).toHaveBeenCalledWith({
      digest_enabled: true,
      research_enabled: false,
      marketing_enabled: true,
      preferred_locale: "sk",
    });
    expect(await screen.findByText("Mail preferences saved.")).toBeInTheDocument();
  });

  it("withdraws an optional purpose through authenticated unsubscribe", async () => {
    apiMock.getMailPreferences.mockResolvedValue({
      ...DEFAULT_PREFS,
      marketing_enabled: true,
      consents: { digest: false, research: false, marketing: true },
    });
    const user = userEvent.setup();
    await renderLoaded();

    await user.click(screen.getByRole("button", { name: "Unsubscribe from product marketing" }));

    expect(apiMock.unsubscribeMail).toHaveBeenCalledWith("marketing");
    expect(await screen.findByText("Product marketing unsubscribed.")).toBeInTheDocument();
  });

  it("keeps every control disabled until the saved preferences arrive", async () => {
    let release: (prefs: typeof DEFAULT_PREFS) => void = () => {};
    apiMock.getMailPreferences.mockReturnValueOnce(
      new Promise((resolve) => {
        release = resolve;
      }),
    );
    render(<MailPreferencesPage />);
    await screen.findByRole("heading", { name: "Mail preferences" });

    const controls = () => [
      screen.getByLabelText("Preferred language for email"),
      ...OPTIONAL_LABELS.map((name) => screen.getByRole("checkbox", { name })),
      ...UNSUBSCRIBE_LABELS.map((name) => screen.getByRole("button", { name })),
      screen.getByRole("button", { name: "Save mail preferences" }),
    ];
    for (const control of controls()) expect(control).toBeDisabled();

    release({
      ...DEFAULT_PREFS,
      marketing_enabled: true,
      consents: { digest: false, research: false, marketing: true },
    });

    expect(await screen.findByRole("checkbox", { name: "Product marketing" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Save mail preferences" })).toBeEnabled();
    expect(screen.getByLabelText("Preferred language for email")).toBeEnabled();
    for (const name of OPTIONAL_LABELS) {
      expect(screen.getByRole("checkbox", { name })).toBeEnabled();
    }
    expect(screen.getByRole("button", { name: "Unsubscribe from product marketing" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Unsubscribe from digest summaries" })).toBeDisabled();
  });

  it("keeps the form locked after a failed load and loads again on retry", async () => {
    apiMock.getMailPreferences.mockRejectedValueOnce(new Error("upstream detail that must not show"));
    const user = userEvent.setup();
    render(<MailPreferencesPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Could not load your mail preferences. Nothing was changed. Retry to load them before editing.",
    );
    expect(screen.queryByText(/upstream detail/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save mail preferences" })).toBeDisabled();
    for (const name of OPTIONAL_LABELS) {
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
    }
    expect(apiMock.updateMailPreferences).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Retry loading mail preferences" }));

    expect(await screen.findByRole("button", { name: "Save mail preferences" })).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Retry loading mail preferences" }),
    ).not.toBeInTheDocument();
    expect(apiMock.getMailPreferences).toHaveBeenCalledTimes(2);
  });

  it("locks the form while a save is in flight", async () => {
    let finish: (prefs: typeof DEFAULT_PREFS) => void = () => {};
    apiMock.updateMailPreferences.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    await renderLoaded();

    await user.click(screen.getByRole("checkbox", { name: "Digest summaries" }));
    await user.click(screen.getByRole("button", { name: "Save mail preferences" }));

    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(screen.getByLabelText("Preferred language for email")).toBeDisabled();
    for (const name of OPTIONAL_LABELS) {
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
    }
    // Digest is ticked, so only the in-flight lock keeps its Unsubscribe button disabled.
    for (const name of UNSUBSCRIBE_LABELS) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }

    finish({
      ...DEFAULT_PREFS,
      digest_enabled: true,
      consents: { digest: true, research: false, marketing: false },
    });

    expect(await screen.findByText("Mail preferences saved.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save mail preferences" })).toBeEnabled();
    expect(screen.getByRole("checkbox", { name: "Digest summaries" })).toBeChecked();
  });

  it("locks the form while an unsubscribe is in flight", async () => {
    apiMock.getMailPreferences.mockResolvedValue({
      ...DEFAULT_PREFS,
      digest_enabled: true,
      marketing_enabled: true,
      consents: { digest: true, research: false, marketing: true },
    });
    let finish: (result: unknown) => void = () => {};
    apiMock.unsubscribeMail.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const user = userEvent.setup();
    await renderLoaded();

    await user.click(screen.getByRole("button", { name: "Unsubscribe from product marketing" }));

    // Digest is still ticked, so its Unsubscribe button is held only by the in-flight lock.
    for (const name of UNSUBSCRIBE_LABELS) {
      expect(screen.getByRole("button", { name })).toBeDisabled();
    }
    for (const name of OPTIONAL_LABELS) {
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
    }
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(screen.getByLabelText("Preferred language for email")).toBeDisabled();

    finish({
      unsubscribed: true,
      purpose: "marketing",
      preferences: {
        ...DEFAULT_PREFS,
        digest_enabled: true,
        consents: { digest: true, research: false, marketing: false },
      },
    });

    expect(await screen.findByText("Product marketing unsubscribed.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unsubscribe from digest summaries" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Unsubscribe from product marketing" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save mail preferences" })).toBeEnabled();
  });

  it("surfaces save and unsubscribe failures", async () => {
    apiMock.updateMailPreferences.mockRejectedValueOnce("write failed");
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("button", { name: "Save mail preferences" }));
    expect(await screen.findByText("Could not save mail preferences")).toBeInTheDocument();
    cleanup();

    apiMock.getMailPreferences.mockResolvedValue({
      ...DEFAULT_PREFS,
      marketing_enabled: true,
      consents: { digest: false, research: false, marketing: true },
    });
    apiMock.unsubscribeMail.mockRejectedValueOnce("unsubscribe failed");
    await renderLoaded();
    await user.click(screen.getByRole("button", { name: "Unsubscribe from product marketing" }));
    expect(await screen.findByText("Could not unsubscribe")).toBeInTheDocument();
  });
});

describe("mail preference account lifetime", () => {
  it("waits for authentication before reading the cached account's settings", async () => {
    authState.hydrated = false;
    const view = render(<MailPreferencesPage />);
    expect(apiMock.getMailPreferences).not.toHaveBeenCalled();
    authState.hydrated = true;
    view.rerender(<MailPreferencesPage />);
    await waitFor(() => expect(screen.getByLabelText("Digest summaries")).toBeEnabled());
    expect(apiMock.getMailPreferences).toHaveBeenCalledTimes(1);
  });

  it("preserves edits across a profile refresh and locks a different account until loaded", async () => {
    const user = userEvent.setup();
    const view = render(<MailPreferencesPage />);
    await waitFor(() => expect(screen.getByLabelText("Digest summaries")).toBeEnabled());
    await user.click(screen.getByLabelText("Digest summaries"));
    authState.user = { id: "1", email: "a@b.c", display_name: "Updated" };
    view.rerender(<MailPreferencesPage />);
    expect(apiMock.getMailPreferences).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText("Digest summaries")).toBeChecked();

    authState.user = { id: "2", email: "second@example.org", display_name: "Second" };
    apiMock.getMailPreferences.mockResolvedValueOnce({ ...DEFAULT_PREFS, user_id: "2" });
    view.rerender(<MailPreferencesPage />);
    expect(screen.getByLabelText("Digest summaries")).toBeDisabled();
    expect(screen.getByLabelText("Digest summaries")).not.toBeChecked();
    await waitFor(() => expect(screen.getByLabelText("Digest summaries")).toBeEnabled());
    expect(apiMock.getMailPreferences).toHaveBeenCalledTimes(2);
    expect(apiMock.updateMailPreferences).not.toHaveBeenCalled();
  });

  it("ignores a late read from the previous account after the new one is editable", async () => {
    let release!: (prefs: typeof DEFAULT_PREFS) => void;
    const first = new Promise<typeof DEFAULT_PREFS>((resolve) => {
      release = resolve;
    });
    apiMock.getMailPreferences.mockReturnValueOnce(first);
    const view = render(<MailPreferencesPage />);
    expect(screen.getByLabelText("Digest summaries")).toBeDisabled();
    authState.user = { id: "2", email: "second@example.org", display_name: "Second" };
    apiMock.getMailPreferences.mockResolvedValueOnce({
      ...DEFAULT_PREFS, user_id: "2", preferred_locale: "sk",
    });
    view.rerender(<MailPreferencesPage />);
    await waitFor(() => expect(screen.getByLabelText("Digest summaries")).toBeEnabled());
    await act(async () => {
      release({ ...DEFAULT_PREFS, digest_enabled: true });
      await first;
    });
    expect(screen.getByLabelText("Preferred language for email")).toHaveValue("sk");
    expect(screen.getByLabelText("Digest summaries")).not.toBeChecked();
    expect(apiMock.updateMailPreferences).not.toHaveBeenCalled();
  });
});
