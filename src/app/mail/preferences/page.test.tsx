// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for authenticated mail preference management
import { cleanup, render, screen } from "@testing-library/react";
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
    render(<MailPreferencesPage />);
    await screen.findByRole("heading", { name: "Mail preferences" });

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
    render(<MailPreferencesPage />);
    await screen.findByRole("heading", { name: "Mail preferences" });

    await user.click(screen.getByRole("button", { name: "Unsubscribe from product marketing" }));

    expect(apiMock.unsubscribeMail).toHaveBeenCalledWith("marketing");
    expect(await screen.findByText("Product marketing unsubscribed.")).toBeInTheDocument();
  });

  it("surfaces load, save, and unsubscribe failures", async () => {
    apiMock.getMailPreferences.mockRejectedValueOnce(new Error("preferences unavailable"));
    const { unmount } = render(<MailPreferencesPage />);
    expect(await screen.findByText("preferences unavailable")).toBeInTheDocument();
    unmount();

    apiMock.getMailPreferences.mockResolvedValue(DEFAULT_PREFS);
    apiMock.updateMailPreferences.mockRejectedValueOnce("write failed");
    const user = userEvent.setup();
    render(<MailPreferencesPage />);
    await screen.findByRole("heading", { name: "Mail preferences" });
    await user.click(screen.getByRole("button", { name: "Save mail preferences" }));
    expect(await screen.findByText("Could not save mail preferences")).toBeInTheDocument();
    cleanup();

    apiMock.getMailPreferences.mockResolvedValue({
      ...DEFAULT_PREFS,
      marketing_enabled: true,
      consents: { digest: false, research: false, marketing: true },
    });
    apiMock.unsubscribeMail.mockRejectedValueOnce("unsubscribe failed");
    render(<MailPreferencesPage />);
    await screen.findByRole("heading", { name: "Mail preferences" });
    await user.click(screen.getByRole("button", { name: "Unsubscribe from product marketing" }));
    expect(await screen.findByText("Could not unsubscribe")).toBeInTheDocument();
  });
});
