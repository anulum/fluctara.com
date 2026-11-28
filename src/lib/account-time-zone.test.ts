// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the account time zone
import { afterEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({ updateAccountPreferences: vi.fn() }));
const authMock = vi.hoisted(() => ({
  userId: "u1" as string | null,
  updateCachedPreferences: vi.fn(),
  currentCachedUserId: () => authMock.userId,
}));
vi.mock("./api", () => ({ api: apiMock }));
vi.mock("./auth", () => authMock);

import {
  accountTimeZone,
  beginExplicitTimeZoneWrite,
  browserTimeZone,
  enqueueExplicitTimeZoneSave,
  ensureAccountTimeZone,
  resetAccountTimeZoneAttempts,
  timeZoneChoices,
} from "./account-time-zone";

const user = (preferences?: Record<string, unknown>) => ({
  id: "u1",
  email: "a@b.c",
  display_name: "A",
  preferences,
});

afterEach(() => {
  apiMock.updateAccountPreferences.mockReset();
  authMock.updateCachedPreferences.mockReset();
  authMock.userId = "u1";
  localStorage.clear();
  resetAccountTimeZoneAttempts();
  vi.restoreAllMocks();
});

describe("account time zone", () => {
  it("reads the browser zone, falling back to UTC", () => {
    expect(browserTimeZone()).toBe(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(() => {
      throw new Error("no Intl");
    });
    expect(browserTimeZone()).toBe("UTC");
  });

  it("falls back to UTC when the browser names no zone", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockReturnValue({
      resolvedOptions: () => ({ timeZone: "" }),
    } as unknown as Intl.DateTimeFormat);
    expect(browserTimeZone()).toBe("UTC");
  });

  it("reads only a non-empty stored zone", () => {
    expect(accountTimeZone(null)).toBeNull();
    expect(accountTimeZone(user())).toBeNull();
    expect(accountTimeZone(user({ time_zone: "" }))).toBeNull();
    expect(accountTimeZone(user({ time_zone: 3 }))).toBeNull();
    expect(accountTimeZone(user({ time_zone: "Asia/Tokyo" }))).toBe("Asia/Tokyo");
  });

  it("always offers the current zone", () => {
    const zones = timeZoneChoices("Europe/Zurich");
    expect(zones).toContain("Europe/Zurich");
    expect(timeZoneChoices("Not/AZone")[0]).toBe("Not/AZone");
    const original = Intl.supportedValuesOf;
    Object.defineProperty(Intl, "supportedValuesOf", { value: undefined, configurable: true });
    try {
      expect(timeZoneChoices("UTC")).toEqual(["UTC"]);
    } finally {
      Object.defineProperty(Intl, "supportedValuesOf", { value: original, configurable: true });
    }
  });

  it("stores the browser zone at first use, once per account", async () => {
    const saved = { time_zone: browserTimeZone(), theme: "dark" };
    apiMock.updateAccountPreferences.mockResolvedValue({ preferences: saved });
    await expect(ensureAccountTimeZone(user())).resolves.toBe(browserTimeZone());
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
      { time_zone: browserTimeZone() },
      expect.objectContaining({ setIfMissing: true, expectedSessionEpoch: expect.any(String) }),
    );
    expect(authMock.updateCachedPreferences).toHaveBeenCalledWith("u1", saved);
    await expect(ensureAccountTimeZone(user())).resolves.toBeNull();
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);
  });

  it("leaves a stored zone and a missing account alone, and survives a failed save", async () => {
    await expect(ensureAccountTimeZone(null)).resolves.toBeNull();
    await expect(ensureAccountTimeZone(user({ time_zone: "Asia/Tokyo" }))).resolves.toBeNull();
    expect(apiMock.updateAccountPreferences).not.toHaveBeenCalled();
    apiMock.updateAccountPreferences.mockRejectedValue(new Error("offline"));
    await expect(ensureAccountTimeZone(user())).resolves.toBeNull();
    expect(authMock.updateCachedPreferences).not.toHaveBeenCalled();
  });

  it("adopts the server's authoritative zone when another session saved one first", async () => {
    const serverPrefs = { theme: "light", time_zone: "America/Los_Angeles" };
    apiMock.updateAccountPreferences.mockResolvedValue({ preferences: serverPrefs });
    await expect(ensureAccountTimeZone(user())).resolves.toBe("America/Los_Angeles");
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
      { time_zone: browserTimeZone() },
      expect.objectContaining({ setIfMissing: true, expectedSessionEpoch: expect.any(String) }),
    );
    expect(authMock.updateCachedPreferences).toHaveBeenCalledWith("u1", serverPrefs);
  });

  it("discards a late automatic response when an explicit save began before it resolved", async () => {
    let releaseAuto!: (v: { preferences: Record<string, unknown> }) => void;
    apiMock.updateAccountPreferences.mockImplementationOnce(
      () => new Promise((resolve) => { releaseAuto = resolve; }),
    );
    const pending = ensureAccountTimeZone(user());
    beginExplicitTimeZoneWrite();
    releaseAuto({ preferences: { time_zone: "Asia/Tokyo" } });
    await expect(pending).resolves.toBeNull();
    expect(authMock.updateCachedPreferences).not.toHaveBeenCalled();
  });

  it("serializes overlapping explicit saves in FIFO order so an older save cannot overtake a newer one", async () => {
    let releaseFirst!: (v: { preferences: Record<string, unknown> }) => void;
    apiMock.updateAccountPreferences
      .mockImplementationOnce(
        () => new Promise((resolve) => { releaseFirst = resolve; }),
      )
      .mockResolvedValueOnce({ preferences: { time_zone: "America/New_York" } });

    const first = enqueueExplicitTimeZoneSave("Europe/Paris");
    const second = enqueueExplicitTimeZoneSave("America/New_York");
    await Promise.resolve();
    // Second request must not hit the server until the first completes.
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledWith(
      { time_zone: "Europe/Paris" },
      expect.objectContaining({ expectedSessionEpoch: expect.any(String) }),
    );

    releaseFirst({ preferences: { time_zone: "Europe/Paris" } });
    await first;
    const secondResult = await second;
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(2);
    expect(apiMock.updateAccountPreferences).toHaveBeenNthCalledWith(
      2,
      { time_zone: "America/New_York" },
      expect.objectContaining({ expectedSessionEpoch: expect.any(String) }),
    );
    expect(secondResult.preferences).toEqual({ time_zone: "America/New_York" });
  });

  it("discards a queued explicit save without dispatching when session lineage or account changes", async () => {
    localStorage.setItem(
      "fluctara.session-epoch.v1",
      JSON.stringify({ id: "e1", session: "session-a", kind: "session" }),
    );
    let releaseFirst!: (v: { preferences: Record<string, unknown> }) => void;
    apiMock.updateAccountPreferences.mockImplementationOnce(
      () => new Promise((resolve) => { releaseFirst = resolve; }),
    );

    const first = enqueueExplicitTimeZoneSave("Europe/Paris", "u1");
    const second = enqueueExplicitTimeZoneSave("America/New_York", "u1");
    await Promise.resolve();
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);

    // Account switches to user B with a new session lineage before second dispatches.
    localStorage.setItem(
      "fluctara.session-epoch.v1",
      JSON.stringify({ id: "e2", session: "session-b", kind: "session" }),
    );
    authMock.userId = "u2";
    releaseFirst({ preferences: { time_zone: "Europe/Paris" } });

    const firstRes = await first;
    const secondRes = await second;
    expect(firstRes.discarded).toBe(true);
    expect(secondRes).toEqual({ token: expect.any(Number), preferences: null, discarded: true });
    // Second queued save never reached the server under user B's credentials.
    expect(apiMock.updateAccountPreferences).toHaveBeenCalledTimes(1);
  });
});