// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the language & accessibility screen
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  document.documentElement.removeAttribute("data-cvd-palette");
  document.documentElement.style.fontSize = "";
  document.documentElement.removeAttribute("data-calm-chrome");
  document.documentElement.removeAttribute("data-sensory-load");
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

  it("hydrates reviewed language from profile and filters unrendered catalogues out of the picker", async () => {
    localStorage.setItem("fluctara_language", "ar");
    apiMock.getPreferenceProfile.mockResolvedValue({
      language: "sk",
      high_contrast: true,
      reduced_motion: false,
      dyslexia_friendly: false,
      font_scale: 1.125,
    });
    render(<LanguagePage />);
    const select = (await screen.findByLabelText(/Interface language|Jazyk rozhrania/)) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("sk"));
    const optionValues = Array.from(select.options).map((o) => o.value);
    expect(optionValues).toEqual(["en", "sk"]);
    expect(optionValues).not.toContain("ar");
    expect(document.documentElement.lang).toBe("sk");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("keeps defaults when the profile omits fields", async () => {
    apiMock.getPreferenceProfile.mockResolvedValue({});
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    expect(screen.getByLabelText("High contrast")).not.toBeChecked();
    expect(screen.getByLabelText("Larger text")).not.toBeChecked();
    expect(screen.getByLabelText("Dyslexia-friendly font")).not.toBeChecked();
  });

  it("keeps document lang and dir aligned to rendered reviewed languages", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    const select = await screen.findByLabelText("Interface language");
    await user.selectOptions(select, "sk");
    expect(document.documentElement.lang).toBe("sk");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("changes visible interface copy when Slovak is selected", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    const select = await screen.findByLabelText("Interface language");
    expect(select).toHaveAccessibleDescription(/English is the default.*English text takes precedence/);
    await user.selectOptions(select, "sk");
    expect(select).toHaveAccessibleDescription(/rozhoduje anglické znenie.*odbornou kontrolou/);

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

  it("shows motion, tactile and vibration as three axes and saves them independently", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    expect(screen.getByLabelText("Reduce motion")).not.toBeChecked();
    expect(screen.getByLabelText("Tactile output")).toBeChecked();
    expect(screen.getByLabelText("Vibration cues")).toBeChecked();
    // Turning reduced motion on leaves the two non-visual axes as they are.
    fireEvent.click(screen.getByLabelText("Reduce motion"));
    expect(screen.getByLabelText("Tactile output")).toBeChecked();
    expect(screen.getByLabelText("Vibration cues")).toBeChecked();
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.dataset.tactileOutput).toBe("on");
    // Vibration cues switched off on their own.
    fireEvent.click(screen.getByLabelText("Vibration cues"));
    expect(document.documentElement.dataset.hapticCues).toBe("off");
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("fluctara_accessibility") ?? "{}")).toMatchObject({
      reducedMotion: true,
      tactileOutput: true,
      hapticCues: false,
    });
  });

  it("starts the non-visual axes from this device's migrated record", async () => {
    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({ reducedMotion: true, highContrast: false, dyslexiaFont: false, fontScale: 1 }),
    );
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    expect(screen.getByLabelText("Tactile output")).not.toBeChecked();
    expect(screen.getByLabelText("Vibration cues")).not.toBeChecked();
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

  it("keeps local user edits when a slow initial preference profile resolves later", async () => {
    let resolveProfile!: (value: Record<string, unknown>) => void;
    const pendingProfile = new Promise<Record<string, unknown>>((resolve) => {
      resolveProfile = resolve;
    });
    apiMock.getPreferenceProfile.mockReturnValueOnce(pendingProfile);

    const user = userEvent.setup();
    render(<LanguagePage />);
    const select = (await screen.findByLabelText("Interface language")) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));

    fireEvent.click(screen.getByLabelText("Reduce motion"));
    await user.selectOptions(select, "sk");

    await act(async () => {
      resolveProfile({
        language: "ar",
        reduced_motion: false,
        high_contrast: true,
        font_scale: 1.125,
      });
      await pendingProfile;
    });

    expect((screen.getByLabelText("Jazyk rozhrania") as HTMLSelectElement).value).toBe("sk");
    expect(screen.getByLabelText("Obmedziť pohyb")).toBeChecked();
    expect(screen.getByLabelText("Vysoký kontrast")).not.toBeChecked();
  });

  it("discards stale language fetches and resets state when switching accounts", async () => {
    let resolveLangs!: (value: typeof LANGUAGES) => void;
    const firstLangs = new Promise<typeof LANGUAGES>((resolve) => {
      resolveLangs = resolve;
    });
    let rejectLangs!: (reason?: unknown) => void;
    const secondLangs = new Promise<typeof LANGUAGES>((_, reject) => {
      rejectLangs = reject;
    });
    apiMock.i18nLanguages
      .mockReturnValueOnce(firstLangs)
      .mockReturnValueOnce(secondLangs)
      .mockResolvedValueOnce(LANGUAGES);

    const { rerender } = render(<LanguagePage />);
    await waitFor(() => expect(apiMock.i18nLanguages).toHaveBeenCalledTimes(1));

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    rerender(<LanguagePage />);
    await waitFor(() => expect(apiMock.i18nLanguages).toHaveBeenCalledTimes(2));

    authState.user = { id: "3", email: "third@b.c", display_name: "Third" };
    rerender(<LanguagePage />);
    const select = (await screen.findByLabelText("Interface language")) as HTMLSelectElement;
    await waitFor(() => expect(select.options.length).toBe(2));

    await act(async () => {
      resolveLangs({ languages: [{ code: "en", name: "English", native: "English", dir: "ltr" }] });
      await firstLangs;
      rejectLangs(new Error("stale language outage"));
      await secondLangs.catch(() => undefined);
    });

    expect((screen.getByLabelText("Interface language") as HTMLSelectElement).options).toHaveLength(
      2,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("discards in-flight save resolution and rejection after switching accounts", async () => {
    let resolveSave!: (value: Record<string, unknown>) => void;
    const firstSave = new Promise<Record<string, unknown>>((resolve) => {
      resolveSave = resolve;
    });
    apiMock.setPreferenceProfile.mockReturnValueOnce(firstSave);

    const user = userEvent.setup();
    const { rerender } = render(<LanguagePage />);
    const select = await screen.findByLabelText("Interface language");
    await waitFor(() => expect((select as HTMLSelectElement).options.length).toBe(2));
    await user.selectOptions(select, "sk");
    await user.click(screen.getByRole("button", { name: /save|uložiť/i }));

    authState.user = { id: "2", email: "second@b.c", display_name: "Second" };
    apiMock.getPreferenceProfile.mockResolvedValueOnce({ language: "en" });
    rerender(<LanguagePage />);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(2));

    await act(async () => {
      resolveSave({});
      await firstSave;
    });

    expect(localStorage.getItem("fluctara_language")).toBe("en");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();

    let rejectSave!: (reason?: unknown) => void;
    const secondSave = new Promise<Record<string, unknown>>((_, reject) => {
      rejectSave = reject;
    });
    apiMock.setPreferenceProfile.mockReturnValueOnce(secondSave);
    await user.click(screen.getByRole("button", { name: "Save preferences" }));

    authState.user = { id: "3", email: "third@b.c", display_name: "Third" };
    rerender(<LanguagePage />);
    await waitFor(() => expect(apiMock.i18nLanguages).toHaveBeenCalledTimes(3));

    await act(async () => {
      rejectSave(new Error("stale save failure"));
      await secondSave.catch(() => undefined);
    });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("toggles Calm Chrome and gentle sensory-load governor independently and persists them on device", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    await screen.findByLabelText("Interface language");
    const calmToggle = screen.getByLabelText("Calm Chrome");
    const gentleToggle = screen.getByLabelText("Gentle sensory-load governor");
    expect(calmToggle).not.toBeChecked();
    expect(gentleToggle).not.toBeChecked();

    await user.click(calmToggle);
    expect(document.documentElement.dataset.calmChrome).toBe("true");
    expect(document.documentElement.dataset.sensoryLoad).toBe("standard");

    await user.click(gentleToggle);
    expect(document.documentElement.dataset.sensoryLoad).toBe("gentle");

    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("fluctara_accessibility") ?? "{}")).toMatchObject({
      calmChrome: true,
      sensoryLoadMode: "gentle",
    });
  });

  it("preserves local browser language when server profile reports unset language: null", async () => {
    localStorage.setItem("fluctara_language", "sk");
    apiMock.getPreferenceProfile.mockResolvedValueOnce({
      language: null,
      reduced_motion: true,
    });
    render(<LanguagePage />);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(document.documentElement.lang).toBe("sk");
    expect(localStorage.getItem("fluctara_language")).toBe("sk");
  });

  it("applies and persists the colour-vision isoluminant palette choice on this device", async () => {
    const user = userEvent.setup();
    render(<LanguagePage />);
    const cvdSelect = await screen.findByLabelText("Colour-vision isoluminant palette");
    await user.selectOptions(cvdSelect, "protanopia");
    expect(document.documentElement.dataset.cvdPalette).toBe("protanopia");
    await user.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem("fluctara_accessibility") ?? "{}")).toMatchObject({
      cvdPalette: "protanopia",
    });
  });
});
