// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser privacy and storage control tests
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clearAllBrowserData,
  clearFunctionalBrowserData,
  globalPrivacyControlEnabled,
} from "./privacy-controls";

afterEach(() => {
  localStorage.clear();
  document.cookie = "fl_csrf=; Max-Age=0; Path=/";
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
});

describe("browser privacy controls", () => {
  it("clears tab audio retry metadata through the functional privacy entry point", async () => {
    const { webcrypto } = await import("node:crypto");
    vi.stubGlobal("crypto", webcrypto);
    const { audioIntentEpoch, audioIntentFingerprint, retainAudioIntent } = await import("./audio-intents");
    const fingerprint = await audioIntentFingerprint("owner", "one");
    retainAudioIntent(fingerprint, crypto.randomUUID(), audioIntentEpoch());
    window.sessionStorage.setItem("another-app", "preserve");
    const result = await clearFunctionalBrowserData();
    expect(result.storageKeys).toContain("fluctara_audio_intents_v1");
    expect(window.sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
    expect(window.sessionStorage.getItem("another-app")).toBe("preserve");
    window.sessionStorage.clear();
  });

  it("reads only an explicit browser Global Privacy Control signal", () => {
    expect(globalPrivacyControlEnabled()).toBe(false);
    Object.defineProperty(navigator, "globalPrivacyControl", {
      configurable: true,
      value: true,
    });
    expect(globalPrivacyControlEnabled()).toBe(true);
  });

  it("clears declared functional state, Fluctara caches and same-origin workers", async () => {
    localStorage.setItem("fluctara-theme", "dark");
    localStorage.setItem("fluctara_language", "sk");
    localStorage.setItem("fluctara_accessibility", "saved");
    localStorage.setItem("fluctara_onboarding_draft_v1", "draft");
    localStorage.setItem("fluctara_user", "cached");
    localStorage.setItem("fluctara_token", "legacy");
    localStorage.setItem("fluctara_csrf", "essential");
    localStorage.setItem("another-app", "preserve");
    for (const key of ["fluctara_consumer_output_profile_v1", "fluctara.session-history.offline.v1", "fluctara.session-history.device.v1", "fluctara.session-history.offline.v2:owner-a", "fluctara.session-history.device.v2:owner-b"]) localStorage.setItem(key, "retained");
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", {
      keys: vi.fn().mockResolvedValue(["fluctara-shell-v3", "another-app-cache"]),
      delete: deleteCache,
    });
    const unregisterLocal = vi.fn().mockResolvedValue(true);
    const unregisterOther = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        getRegistrations: vi.fn().mockResolvedValue([
          { scope: `${window.location.origin}/`, unregister: unregisterLocal },
          { scope: "https://other.example/", unregister: unregisterOther },
        ]),
      },
    });

    const result = await clearFunctionalBrowserData();

    expect(result.storageKeys).toEqual([
      "fluctara-theme",
      "fluctara_language",
      "fluctara_accessibility",
      "fluctara_onboarding_draft_v1",
      "fluctara_user",
      "fluctara_token",
      "fluctara_consumer_output_profile_v1",
      "fluctara.session-history.offline.v1",
      "fluctara.session-history.device.v1",
      "fluctara.session-history.offline.v2:owner-a",
      "fluctara.session-history.device.v2:owner-b",
    ]);
    expect(result.caches).toEqual(["fluctara-shell-v3"]);
    expect(result.serviceWorkers).toBe(1);
    expect(deleteCache).toHaveBeenCalledWith("fluctara-shell-v3");
    expect(unregisterLocal).toHaveBeenCalledOnce();
    expect(unregisterOther).not.toHaveBeenCalled();
    expect(localStorage.getItem("fluctara_csrf")).toBe("essential");
    expect(localStorage.getItem("another-app")).toBe("preserve");
  });

  it("also clears readable CSRF state during full sign-out cleanup", async () => {
    localStorage.setItem("fluctara_csrf", "csrf-local");
    document.cookie = "fl_csrf=csrf-cookie; Path=/";
    vi.stubGlobal("caches", {
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn(),
    });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([]) },
    });

    const result = await clearAllBrowserData();

    expect(result.storageKeys).toContain("fluctara_csrf");
    expect(localStorage.getItem("fluctara_csrf")).toBeNull();
    expect(document.cookie).not.toContain("fl_csrf=");
  });
});
