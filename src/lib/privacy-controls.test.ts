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
  dismissIncompleteCleanupNotice,
  globalPrivacyControlEnabled,
  incompleteCleanupNotice,
  rememberIncompleteCleanup,
  subscribeIncompleteCleanupNotice,
  unclearedStoresNotice,
} from "./privacy-controls";

function stubWorkingStores(): void {
  vi.stubGlobal("caches", { keys: vi.fn().mockResolvedValue([]), delete: vi.fn() });
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { getRegistrations: vi.fn().mockResolvedValue([]) },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  sessionStorage.clear();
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
    localStorage.setItem("fluctara_presentation_lens", "instrumentation");
    localStorage.setItem("fluctara_onboarding_draft_v1", "draft");
    localStorage.setItem("fluctara_onboarding_draft_v1:owner-a", "scoped-draft");
    localStorage.setItem("fluctara_user", "cached");
    localStorage.setItem("fluctara_token", "legacy");
    localStorage.setItem("fluctara_csrf", "essential");
    localStorage.setItem("another-app", "preserve");
    localStorage.setItem("fluctara_offline_listening_lease_v1", "{}");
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
      "fluctara_presentation_lens",
      "fluctara_onboarding_draft_v1",
      "fluctara_user",
      "fluctara_token",
      "fluctara_consumer_output_profile_v1",
      "fluctara_onboarding_draft_v1:owner-a",
      "fluctara.session-history.offline.v1",
      "fluctara.session-history.device.v1",
      "fluctara.session-history.offline.v2:owner-a",
      "fluctara.session-history.device.v2:owner-b",
      "fluctara_offline_listening_lease_v1",
    ]);
    expect(localStorage.getItem("fluctara_offline_listening_lease_v1")).toBeNull();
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

  it("clears every other store when the offline cache and service workers refuse", async () => {
    localStorage.setItem("fluctara-theme", "dark");
    localStorage.setItem("fluctara.session-history.offline.v2:owner-a", "note");
    sessionStorage.setItem("fluctara_audio_intents_v1", "{}");
    vi.stubGlobal("caches", { keys: vi.fn().mockRejectedValue(new Error("SecurityError")), delete: vi.fn() });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistrations: vi.fn().mockRejectedValue(new Error("InvalidStateError")) },
    });

    const result = await clearFunctionalBrowserData();

    expect(result.failed).toEqual(["offline cache", "service workers"]);
    expect(result.caches).toEqual([]);
    expect(result.serviceWorkers).toBe(0);
    expect(result.storageKeys).toEqual([
      "fluctara-theme",
      "fluctara.session-history.offline.v2:owner-a",
      "fluctara_audio_intents_v1",
    ]);
    expect(localStorage.getItem("fluctara-theme")).toBeNull();
    expect(localStorage.getItem("fluctara.session-history.offline.v2:owner-a")).toBeNull();
    expect(sessionStorage.getItem("fluctara_audio_intents_v1")).toBeNull();
  });

  it("still clears preferences and caches when the notes queue lock fails", async () => {
    localStorage.setItem("fluctara_language", "sk");
    const deleteCache = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("caches", { keys: vi.fn().mockResolvedValue(["fluctara-shell-v3"]), delete: deleteCache });
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([]) },
    });
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request: vi.fn().mockRejectedValue(new Error("lock unavailable")) },
    });
    try {
      const result = await clearFunctionalBrowserData();
      expect(result.failed).toEqual(["unsynced notes"]);
      expect(result.storageKeys).toEqual(["fluctara_language"]);
      expect(result.caches).toEqual(["fluctara-shell-v3"]);
      expect(deleteCache).toHaveBeenCalledWith("fluctara-shell-v3");
    } finally {
      Reflect.deleteProperty(navigator, "locks");
    }
  });

  it("reports every store whose removal the browser refuses during full cleanup", async () => {
    stubWorkingStores();
    localStorage.setItem("fluctara-theme", "dark");
    localStorage.setItem("fluctara_csrf", "csrf-local");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });

    const result = await clearAllBrowserData();

    expect(result.failed).toEqual(["preferences", "render IDs", "offline listening lease", "sign-in security value"]);
    expect(result.storageKeys).toEqual([]);
  });

  it("wipes dot-prefixed fluctara.* keys and the encrypted offline vault while keeping coordination epochs", async () => {
    stubWorkingStores();
    localStorage.setItem("fluctara.experience-issuer-pins.v1", '{"k":"v"}');
    localStorage.setItem("fluctara.custom-feature.v1", "personal");
    localStorage.setItem("fluctara.session-epoch.v1", "keep-session-fence");
    localStorage.setItem("fluctara.session-history.clear-epoch.v1", "keep-history-fence");
    const deleteDatabase = vi.fn(() => {
      const req: { onsuccess?: () => void } = {};
      queueMicrotask(() => req.onsuccess?.());
      return req;
    });
    vi.stubGlobal("indexedDB", { deleteDatabase });

    const result = await clearAllBrowserData();

    expect(deleteDatabase).toHaveBeenCalledWith("fluctara-offline-vault-v1");
    expect(result.failed).toEqual([]);
    expect(result.storageKeys).toContain("fluctara.experience-issuer-pins.v1");
    expect(result.storageKeys).toContain("fluctara.custom-feature.v1");
    expect(localStorage.getItem("fluctara.experience-issuer-pins.v1")).toBeNull();
    expect(localStorage.getItem("fluctara.custom-feature.v1")).toBeNull();
    expect(localStorage.getItem("fluctara.session-epoch.v1")).toBe("keep-session-fence");
    expect(localStorage.getItem("fluctara.session-history.clear-epoch.v1")).not.toBeNull();
  });

  it("reports offline vault failure when IndexedDB deletion errors or is blocked", async () => {
    stubWorkingStores();
    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        const req: { onblocked?: () => void } = {};
        queueMicrotask(() => req.onblocked?.());
        return req;
      }),
    });
    const blocked = await clearFunctionalBrowserData();
    expect(blocked.failed).toEqual(["offline vault"]);

    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        const req: { onerror?: () => void; error?: Error } = { error: new Error("disk locked") };
        queueMicrotask(() => req.onerror?.());
        return req;
      }),
    });
    const errored = await clearFunctionalBrowserData();
    expect(errored.failed).toEqual(["offline vault"]);
  });

  it("names uncleared stores with the manual remedy", () => {
    expect(unclearedStoresNotice(["offline cache", "render IDs"])).toBe(
      "This browser still holds Fluctara data that could not be cleared: offline cache, render IDs. Remove this site's data in your browser settings.",
    );
  });
});

describe("incomplete cleanup notice", () => {
  it("keeps the uncleared stores for this tab, announces them and forgets them on dismissal", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeIncompleteCleanupNotice(listener);
    expect(incompleteCleanupNotice()).toBeNull();

    rememberIncompleteCleanup(["service workers", "offline cache"]);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(incompleteCleanupNotice()).toBe(
      "You are signed out. This browser still holds Fluctara data that could not be cleared: offline cache, service workers. Remove this site's data in your browser settings.",
    );

    dismissIncompleteCleanupNotice();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(incompleteCleanupNotice()).toBeNull();

    unsubscribe();
    rememberIncompleteCleanup(["render IDs"]);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("keeps nothing and announces nothing when every store was cleared", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeIncompleteCleanupNotice(listener);
    rememberIncompleteCleanup([]);
    expect(sessionStorage.getItem("fluctara_cleanup_notice_v1")).toBeNull();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it.each(["{", "{}", '["not a store"]', "[]", "null"])("shows no notice for the stored value %s", (value) => {
    sessionStorage.setItem("fluctara_cleanup_notice_v1", value);
    expect(incompleteCleanupNotice()).toBeNull();
  });

  it("shows only the known stores of a partly unknown stored list", () => {
    sessionStorage.setItem("fluctara_cleanup_notice_v1", JSON.stringify(["<b>markup</b>", "preferences", 7]));
    expect(incompleteCleanupNotice()).toBe(
      "You are signed out. This browser still holds Fluctara data that could not be cleared: preferences. Remove this site's data in your browser settings.",
    );
  });

  it("stays silent when session storage refuses writes, reads or removal", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeIncompleteCleanupNotice(listener);
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    rememberIncompleteCleanup(["preferences"]);
    setItem.mockRestore();
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    expect(incompleteCleanupNotice()).toBeNull();
    getItem.mockRestore();
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("blocked"); });
    dismissIncompleteCleanupNotice();
    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });
});
