// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the client provider boundary
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const pathnameState = vi.hoisted(() => ({ current: "/session" as string | null }));
const useAuthSpy = vi.hoisted(() => vi.fn());
const authState = vi.hoisted(() => ({
  hydrated: true,
  user: null as null | { id: string; preferences?: Record<string, unknown> },
}));
const apiMock = vi.hoisted(() => ({
  getPreferenceProfile: vi.fn(),
  membershipAccess: vi.fn().mockRejectedValue(new Error("membership offline")),
  updateAccountPreferences: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => pathnameState.current,
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => {
    useAuthSpy();
    return authState;
  },
  updateCachedPreferences: vi.fn(),
  currentCachedUserId: () => authState.user?.id ?? null,
}));
vi.mock("@/lib/api", () => ({
  api: apiMock,
}));

import { claimAudioSession } from "@/lib/audio-session-bus";
import { browserTimeZone, resetAccountTimeZoneAttempts } from "@/lib/account-time-zone";
import {
  clearLocalPresentationLens,
  getPresentationLens,
  setPresentationLens,
} from "@/lib/presentation-lens";
import userEvent from "@testing-library/user-event";
import { clearOfflineVault, VAULT_CLEANUP_PENDING_KEY } from "@/lib/offline-vault";
import { LANGUAGE_KEY, setInterfaceLanguage, useMessages } from "@/lib/i18n";
import { Providers } from "./Providers";

describe("Providers", () => {
  afterEach(() => {
    // Unmount first, so the reset below does not change a mounted view.
    cleanup();
    vi.restoreAllMocks();
    apiMock.getPreferenceProfile.mockReset();
    apiMock.updateAccountPreferences.mockReset();
    resetAccountTimeZoneAttempts();
    pathnameState.current = "/session";
    useAuthSpy.mockReset();
    authState.user = null;
    localStorage.clear();
    clearLocalPresentationLens();
    document.documentElement.removeAttribute("data-reduce-motion");
    document.documentElement.removeAttribute("data-high-contrast");
    document.documentElement.removeAttribute("data-dyslexia-font");
    document.documentElement.removeAttribute("data-tactile-output");
    document.documentElement.removeAttribute("data-haptic-cues");
    document.documentElement.removeAttribute("data-calm-chrome");
    document.documentElement.removeAttribute("data-sensory-load");
    document.documentElement.removeAttribute("data-cvd-palette");
    document.documentElement.style.fontSize = "";
    setInterfaceLanguage("en");
  });

  function storedPreferences(): Record<string, unknown> {
    return JSON.parse(localStorage.getItem("fluctara_accessibility") ?? "{}") as Record<
      string,
      unknown
    >;
  }

  it("gives an account without a time zone the browser's zone at first use", async () => {
    authState.user = { id: "tz-1" };
    apiMock.getPreferenceProfile.mockResolvedValue({ settings: {} });
    apiMock.updateAccountPreferences.mockResolvedValue({ preferences: {} });
    render(<Providers>zone</Providers>);
    await waitFor(() =>
      expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
        { time_zone: browserTimeZone() },
        expect.objectContaining({ setIfMissing: true, expectedSessionEpoch: expect.any(String) }),
      ),
    );
  });

  it("leaves an account's stored time zone alone", async () => {
    authState.user = { id: "tz-2", preferences: { time_zone: "Asia/Tokyo" } };
    apiMock.getPreferenceProfile.mockResolvedValue({ settings: {} });
    render(<Providers>zone kept</Providers>);
    expect(await screen.findByText("zone kept")).toBeInTheDocument();
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalled());
    expect(apiMock.updateAccountPreferences).not.toHaveBeenCalled();
  });

  it.each([null, "/sleep", "/sleep/"])("defers account time-zone initialization on %s", async (pathname) => {
    pathnameState.current = pathname;
    authState.user = { id: "tz-sleep" };
    apiMock.getPreferenceProfile.mockResolvedValue({ settings: {} });
    apiMock.updateAccountPreferences.mockResolvedValue({ preferences: { time_zone: browserTimeZone() } });
    const view = render(<Providers>journal</Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalled());
    expect(apiMock.updateAccountPreferences).not.toHaveBeenCalled();

    pathnameState.current = "/arsis";
    view.rerender(<Providers>recommendations</Providers>);
    await waitFor(() => expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1));
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
      { time_zone: browserTimeZone() },
      expect.objectContaining({ setIfMissing: true, expectedUserId: "tz-sleep" }),
    );
  });

  it("keeps this device's tactile and vibration choices when the profile refreshes", async () => {
    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({
        reducedMotion: false,
        tactileOutput: false,
        hapticCues: false,
        highContrast: false,
        dyslexiaFont: false,
        fontScale: 1,
      }),
    );
    authState.user = { id: "1" };
    apiMock.getPreferenceProfile.mockResolvedValue({
      settings: { reduced_motion: true, high_contrast: true },
    });
    render(<Providers>device choices</Providers>);
    expect(await screen.findByText("device choices")).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dataset.highContrast).toBe("true"));
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.dataset.tactileOutput).toBe("off");
    expect(document.documentElement.dataset.hapticCues).toBe("off");
    expect(storedPreferences()).toMatchObject({
      reducedMotion: true,
      tactileOutput: false,
      hapticCues: false,
      highContrast: true,
    });
  });

  it("keeps a migrated legacy reduced-motion record through the profile refresh", async () => {
    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({ reducedMotion: true, highContrast: false, dyslexiaFont: false, fontScale: 1 }),
    );
    authState.user = { id: "1" };
    apiMock.getPreferenceProfile.mockResolvedValue({
      settings: { reduced_motion: true, dyslexia_friendly: true },
    });
    render(<Providers>legacy record</Providers>);
    expect(await screen.findByText("legacy record")).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dataset.dyslexiaFont).toBe("true"));
    expect(document.documentElement.dataset.tactileOutput).toBe("off");
    expect(document.documentElement.dataset.hapticCues).toBe("off");
    expect(storedPreferences()).toMatchObject({ tactileOutput: false, hapticCues: false });
  });

  it("allows touch and vibration on a device with no record, whatever the profile says", async () => {
    authState.user = { id: "1" };
    apiMock.getPreferenceProfile.mockResolvedValue({ settings: { reduced_motion: true } });
    render(<Providers>new device</Providers>);
    expect(await screen.findByText("new device")).toBeInTheDocument();
    await waitFor(() => expect(document.documentElement.dataset.reduceMotion).toBe("true"));
    expect(document.documentElement.dataset.tactileOutput).toBe("on");
    expect(document.documentElement.dataset.hapticCues).toBe("on");
  });

  it("applies cached preferences for signed-out routes", () => {
    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({ reducedMotion: true, highContrast: true, fontScale: 1.25 }),
    );
    render(<Providers>preferences</Providers>);
    expect(document.documentElement.dataset.reduceMotion).toBe("true");
    expect(document.documentElement.dataset.highContrast).toBe("true");
    expect(document.documentElement.style.fontSize).toBe("125%");
  });

  it("refreshes cached preferences from an authenticated profile", async () => {
    authState.user = { id: "1" };
    apiMock.getPreferenceProfile.mockResolvedValue({
      settings: { reduced_motion: true, dyslexia_friendly: true, font_scale: 1.125 },
    });
    render(<Providers>profile preferences</Providers>);
    expect(await screen.findByText("profile preferences")).toBeInTheDocument();
    await waitFor(() => {
      expect(document.documentElement.dataset.reduceMotion).toBe("true");
      expect(document.documentElement.dataset.dyslexiaFont).toBe("true");
      expect(document.documentElement.style.fontSize).toBe("112.5%");
    });
  });

  it("keeps the provider boundary available when preference refresh fails", async () => {
    authState.user = { id: "1" };
    apiMock.getPreferenceProfile.mockRejectedValue(new TypeError("offline"));
    render(<Providers>offline preferences</Providers>);
    expect(await screen.findByText("offline preferences")).toBeInTheDocument();
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledOnce());
  });

  it("renders its children", () => {
    render(
      <Providers>
        <span>child content</span>
      </Providers>,
    );
    expect(screen.getByText("child content")).toBeInTheDocument();
  });

  it("shows the persistent audio bar after the page while a session plays", () => {
    render(
      <Providers>
        <main>page</main>
      </Providers>,
    );
    expect(screen.queryByRole("region", { name: "Now playing" })).not.toBeInTheDocument();
    let release = () => {};
    act(() => {
      const claimed = claimAudioSession(
        { title: "Morning focus", playing: true, positionS: 5, durationS: 60 },
        { pause: vi.fn(), stop: vi.fn() },
      );
      release = () => claimed.release();
    });
    const bar = screen.getByRole("region", { name: "Now playing" });
    expect(screen.getByRole("main").compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar).toHaveTextContent("Morning focus");
    act(() => release());
    expect(screen.queryByRole("region", { name: "Now playing" })).not.toBeInTheDocument();
  });

  it("registers the production service worker on secure origins", async () => {
    const register = vi.fn().mockResolvedValue(undefined);
    const originalServiceWorker = navigator.serviceWorker;
    const originalIsSecureContext = window.isSecureContext;

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register },
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: true,
    });

    render(
      <Providers>
        <span>pwa shell</span>
      </Providers>,
    );

    expect(await screen.findByText("pwa shell")).toBeInTheDocument();
    expect(register).toHaveBeenCalledWith("/sw.js", { scope: "/", updateViaCache: "none" });

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: originalServiceWorker,
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: originalIsSecureContext,
    });
  });

  it("keeps rendering when service-worker registration is rejected", async () => {
    const register = vi.fn().mockRejectedValue(new TypeError("registration unavailable"));
    const originalServiceWorker = navigator.serviceWorker;
    const originalIsSecureContext = window.isSecureContext;
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register } });
    Object.defineProperty(window, "isSecureContext", { configurable: true, value: true });

    render(<Providers>registration fallback</Providers>);
    expect(await screen.findByText("registration fallback")).toBeInTheDocument();
    await waitFor(() => expect(register).toHaveBeenCalledOnce());

    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: originalServiceWorker,
    });
    Object.defineProperty(window, "isSecureContext", {
      configurable: true,
      value: originalIsSecureContext,
    });
  });

  it("hydrates the persisted presentation lens from the account profile", async () => {
    authState.user = { id: "lens-user" };
    apiMock.getPreferenceProfile.mockResolvedValue({
      settings: { presentation_lens: "instrumentation" },
    });
    render(<Providers>lens</Providers>);
    await waitFor(() => expect(getPresentationLens()).toBe("instrumentation"));
    expect(localStorage.getItem("fluctara_presentation_lens")).toBe("instrumentation");
  });

  it("ignores a late profile hydration after a newer local lens selection or account sign-out", async () => {
    let resolveProfile!: (val: unknown) => void;
    authState.user = { id: "user-a" };
    apiMock.getPreferenceProfile.mockImplementationOnce(
      () => new Promise((resolve) => { resolveProfile = resolve; }),
    );
    const { rerender } = render(<Providers>lens</Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(1));
    // User picks instrumentation before profile arrives
    setPresentationLens("instrumentation");
    // Stale hydration says contemplative -> MUST be ignored
    resolveProfile({ settings: { presentation_lens: "contemplative" } });
    await Promise.resolve();
    expect(getPresentationLens()).toBe("instrumentation");

    // Now start a second hydration and sign out before it resolves
    let resolveSecond!: (val: unknown) => void;
    authState.user = { id: "user-b" };
    apiMock.getPreferenceProfile.mockImplementationOnce(
      () => new Promise((resolve) => { resolveSecond = resolve; }),
    );
    rerender(<Providers>lens</Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(2));
    authState.user = null;
    rerender(<Providers>lens</Providers>);
    resolveSecond({ settings: { presentation_lens: "instrumentation" } });
    await Promise.resolve();
    expect(getPresentationLens()).toBe("contemplative");
    expect(localStorage.getItem("fluctara_presentation_lens")).toBeNull();
  });

  it("skips account and cookie bootstrap completely on anonymous /verify/card route", () => {
    pathnameState.current = "/verify/card";
    render(
      <Providers>
        <span>anonymous verifier</span>
      </Providers>,
    );
    expect(screen.getByText("anonymous verifier")).toBeInTheDocument();
    expect(useAuthSpy).not.toHaveBeenCalled();
    expect(apiMock.getPreferenceProfile).not.toHaveBeenCalled();
  });

  it.each([
    ["/generator", "en"],
    ["/verify/card", "en"],
    ["/sleep/", "sk"],
  ])("has the text of %s read as %s for a Slovak reader", (pathname, language) => {
    pathnameState.current = pathname;
    setInterfaceLanguage("sk");
    render(<Providers><p>page text</p></Providers>);
    expect(document.documentElement.lang).toBe("sk");
    expect(screen.getByText("page text").closest("[lang]")).toHaveAttribute("lang", language);
  });

  it("surfaces blocked offline-vault cleanup and clears it on retry", async () => {
    const req: { onblocked?: () => void; onsuccess?: () => void } = {};
    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        queueMicrotask(() => req.onblocked?.());
        return req;
      }),
    });
    await clearOfflineVault().catch(() => undefined);

    render(<Providers>signed-out view</Providers>);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/offline vault/i);
    expect(localStorage.getItem(VAULT_CLEANUP_PENDING_KEY)).toBe("1");

    // Next attempt succeeds when the user clicks Retry cleanup.
    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        const ok: { onsuccess?: () => void } = {};
        queueMicrotask(() => ok.onsuccess?.());
        return ok;
      }),
    });
    await userEvent.click(screen.getByRole("button", { name: "Retry cleanup" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(localStorage.getItem(VAULT_CLEANUP_PENDING_KEY)).toBeNull();
    vi.unstubAllGlobals();
  });

  it("hydrates the saved reviewed server language on any authenticated route while preserving local device axes", async () => {
    localStorage.setItem(
      "fluctara_accessibility",
      JSON.stringify({
        reducedMotion: false,
        tactileOutput: true,
        hapticCues: false,
        highContrast: false,
        dyslexiaFont: false,
        fontScale: 1,
        calmChrome: true,
        sensoryLoadMode: "gentle",
        cvdPalette: "deuteranopia",
      }),
    );
    authState.user = { id: "lang-1" };
    apiMock.getPreferenceProfile.mockResolvedValue({
      settings: { language: "sk", high_contrast: true },
    });

    function Probe() {
      const messages = useMessages();
      return <span data-testid="nav-probe">{messages.app.nav.cymatics}</span>;
    }

    render(
      <Providers>
        <Probe />
      </Providers>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("nav-probe")).toHaveTextContent("Kymatika");
    });
    expect(document.documentElement.lang).toBe("sk");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("sk");
    expect(document.documentElement.dataset.highContrast).toBe("true");
    expect(document.documentElement.dataset.cvdPalette).toBe("deuteranopia");
    expect(document.documentElement.dataset.calmChrome).toBe("true");
    expect(document.documentElement.dataset.sensoryLoad).toBe("gentle");
  });

  it("discards stale server-language profile responses after switching accounts and clamps unsupported tags to en", async () => {
    let resolveFirst!: (value: Record<string, unknown>) => void;
    const firstProfile = new Promise<Record<string, unknown>>((resolve) => {
      resolveFirst = resolve;
    });
    apiMock.getPreferenceProfile
      .mockReturnValueOnce(firstProfile)
      .mockResolvedValueOnce({ settings: { language: "ar" } });

    authState.user = { id: "acct-a" };
    const { rerender } = render(<Providers><span>a</span></Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(1));

    authState.user = { id: "acct-b" };
    rerender(<Providers><span>b</span></Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(2));
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");

    await act(async () => {
      resolveFirst({ settings: { language: "sk" } });
      await firstProfile;
    });

    expect(document.documentElement.lang).toBe("en");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("en");
  });

  it("does not let a delayed same-account profile GET overwrite an intervening language save", async () => {
    let resolveDelayed!: (value: Record<string, unknown>) => void;
    const delayedProfile = new Promise<Record<string, unknown>>((resolve) => {
      resolveDelayed = resolve;
    });
    apiMock.getPreferenceProfile.mockReturnValueOnce(delayedProfile);

    authState.user = { id: "same-acct" };
    render(<Providers><span>route shell</span></Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(1));

    // User navigates to /language on the same account and explicitly chooses/saves English.
    act(() => {
      setInterfaceLanguage("en");
    });

    // Earlier Slovak profile GET finally arrives late: must NOT revert document lang or storage!
    await act(async () => {
      resolveDelayed({ settings: { language: "sk", high_contrast: true } });
      await delayedProfile;
    });

    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("en");
  });

  it("preserves explicit local language when server profile reports language: null", async () => {
    setInterfaceLanguage("sk");
    apiMock.getPreferenceProfile.mockResolvedValueOnce({
      settings: { language: null, reduced_motion: true },
    });

    authState.user = { id: "unset-lang-acct" };
    render(<Providers><span>route shell</span></Providers>);
    await waitFor(() => expect(apiMock.getPreferenceProfile).toHaveBeenCalledTimes(1));
    await act(async () => {
      await Promise.resolve();
    });

    expect(document.documentElement.lang).toBe("sk");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem(LANGUAGE_KEY)).toBe("sk");
  });

  it("renders cleanly when browser storage throws SecurityError", () => {
    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("The operation is insecure.", "SecurityError");
    });
    try {
      expect(() =>
        render(
          <Providers>
            <div data-testid="blocked-storage-child">ok</div>
          </Providers>,
        ),
      ).not.toThrow();
      expect(screen.getByTestId("blocked-storage-child")).toHaveTextContent("ok");
      expect(() => act(() => setInterfaceLanguage("sk"))).not.toThrow();
      expect(document.documentElement.lang).toBe("sk");
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });
});
