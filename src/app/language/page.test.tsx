// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the language & accessibility screen
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  i18nLanguages: vi.fn(),
  getPreferenceProfile: vi.fn(),
  setPreferenceProfile: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/auth", () => ({
  useAuth: () => ({ user: authState.user, hydrated: authState.hydrated, logout: vi.fn() }),
}));
vi.mock("@/components/AppHeader", () => ({ AppHeader: () => null }));
vi.mock("@/lib/api", () => ({ api: apiMock }));

import LanguagePage from "./page";

const LANGUAGES = {
  languages: [
    { code: "en", name: "English", native: "English", dir: "ltr" },
    { code: "ar", name: "Arabic", native: "العربية", dir: "rtl" },
    { code: "sk", name: "Slovak", native: "Slovenčina", dir: "ltr" },
  ],
};

beforeEach(() => {
  router.replace.mockReset();
  authState.user = { id: "1", email: "a@b.c", display_name: "Tester" };
  authState.hydrated = true;
  localStorage.clear();
  apiMock.i18nLanguages.mockReset().mockResolvedValue(LANGUAGES);
  apiMock.getPreferenceProfile.mockReset().mockResolvedValue({
    high_contrast: false,
    reduced_motion: false,
    dyslexia_friendly: false,
    font_scale: 1.0,
  });
  apiMock.setPreferenceProfile.mockReset().mockResolvedValue({});
  document.documentElement.lang = "";
  document.documentElement.dir = "";
  document.documentElement.style.fontSize = "";
});
afterEach(() => cleanup());

describe("LanguagePage", () => {
  it("redirects to /login when there is no user", () => {
    authState.user = null;
    render(<LanguagePage />);
    expect(router.replace).toHaveBeenCalledWith("/login");
  });

  it("waits for hydration", () => {
    authState.user = null;
    authState.hydrated = false;
    render(<LanguagePage />);
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getByText("Loading...")).toBeInTheDocument();
  });

  it("renders the languages and accessibility toggles with defaults", async () => {
    render(<LanguagePage />);
    const select = (await screen.findByLabelText("Interface language")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("en"));
    expect(screen.getByLabelText("Reduce motion")).not.toBeChecked();
    expect(screen.getByLabelText("Larger text")).not.toBeChecked();
  });

  it("hydrates the language from storage and the toggles from the profile", async () => {
    localStorage.setItem("fluctara_language", "ar");
    apiMock.getPreferenceProfile.mockResolvedValue({
      high_contrast: true,
      reduced_motion: false,
      dyslexia_friendly: false,
      font_scale: 1.125,
    });
    render(<LanguagePage />);
    const select = (await screen.findByLabelText("Interface language")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("ar"));
    expect(screen.getByLabelText("High contrast")).toBeChecked();
    expect(screen.getByLabelText("Larger text")).toBeChecked();
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("keeps defaults when the profile omits fields", async () => {
    apiMock.getPreferenceProfile.mockResolvedValue({});
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    expect(screen.getByLabelText("High contrast")).not.toBeChecked();
    expect(screen.getByLabelText("Larger text")).not.toBeChecked();
    expect(screen.getByLabelText("Dyslexia-friendly font")).not.toBeChecked();
  });

  it("applies the chosen language direction to the document", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    const select = await screen.findByLabelText("Interface language");
    await user.selectOptions(select, "ar");
    expect(document.documentElement.lang).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");
  });

  it("changes visible interface copy when Slovak is selected", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    const select = await screen.findByLabelText("Interface language");
    await user.selectOptions(select, "sk");

    expect(
      await screen.findByRole("heading", { name: "Jazyk a prístupnosť" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Jazyk rozhrania")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uložiť nastavenia" })).toBeInTheDocument();
  });

  it("applies larger text to the document when toggled", async () => {
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    fireEvent.click(screen.getByLabelText("Larger text"));
    expect(document.documentElement.style.fontSize).toBe("112.5%");
  });

  it("saves preferences and confirms", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    fireEvent.click(screen.getByLabelText("Reduce motion"));
    await user.selectOptions(screen.getByLabelText("Interface language"), "sk");
    await user.click(screen.getByRole("button", { name: "Uložiť nastavenia" }));
    expect(apiMock.setPreferenceProfile).toHaveBeenCalledWith(
      expect.objectContaining({ language: "sk", reduced_motion: true, font_scale: 1 }),
    );
    expect(localStorage.getItem("fluctara_language")).toBe("sk");
    expect(await screen.findByText("Uložené")).toBeInTheDocument();
  });

  it("surfaces a languages load failure", async () => {
    apiMock.i18nLanguages.mockRejectedValueOnce(new Error("langs down"));
    render(<LanguagePage />);
    expect(await screen.findByText("langs down")).toBeInTheDocument();
  });

  it("surfaces a save failure", async () => {
    apiMock.setPreferenceProfile.mockRejectedValueOnce(new Error("write failed"));
    const user = userEvent.setup();
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("write failed")).toBeInTheDocument();
  });

  it("falls back to generic messages on non-Error failures", async () => {
    apiMock.i18nLanguages.mockRejectedValueOnce("x");
    const { unmount } = render(<LanguagePage />);
    expect(await screen.findByText("Could not load languages")).toBeInTheDocument();
    unmount();

    apiMock.setPreferenceProfile.mockRejectedValueOnce("x");
    const user = userEvent.setup();
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Could not save preferences")).toBeInTheDocument();
  });
});
