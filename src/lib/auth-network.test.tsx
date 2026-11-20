// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth store over the real API client when the network or server fails
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_EPOCH_KEY } from "./session-transition";

const USER = { id: "account-a", email: "a@example.test", display_name: "A" };
const PLAYING = { title: "Morning focus", playing: true, positionS: 30, durationS: 1200 };

interface Server {
  online: boolean;
  logoutStatus: number;
  signedIn: boolean;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** Stub fetch with a server whose cookies stay signed in until a sign-out is answered with success. */
function serve(server: Server): void {
  global.fetch = vi.fn(async (input: RequestInfo | URL) => {
    if (!server.online) throw new TypeError("Failed to fetch");
    const path = new URL(String(input), window.location.origin).pathname;
    if (path === "/api/v1/auth/me") return server.signedIn ? json(USER) : json({ detail: "Not authenticated" }, 401);
    if (path === "/api/v1/auth/logout" || path === "/api/v1/auth/logout-all") {
      if (server.logoutStatus !== 200) return json({ detail: "Sign-out failed" }, server.logoutStatus);
      server.signedIn = false;
      return json({ status: "logged_out" });
    }
    return json({});
  }) as unknown as typeof fetch;
}

async function signedInHook(server: Server) {
  serve(server);
  const { useAuth } = await import("./auth");
  const hook = renderHook(() => useAuth());
  await waitFor(() => expect(hook.result.current.hydrated).toBe(true));
  expect(hook.result.current.user?.id).toBe(USER.id);
  return hook;
}

async function settle(): Promise<void> {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

beforeEach(() => {
  let tail = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: (_name: string, action: () => unknown) => {
      const result = tail.then(action); tail = result.catch(() => undefined); return result;
    },
  } });
  localStorage.clear();
  vi.resetModules();
});
afterEach(() => { vi.restoreAllMocks(); Reflect.deleteProperty(navigator, "locks"); });

describe("sign-out the server never confirmed", () => {
  it.each(["logout", "logoutAll"] as const)("keeps the account after an offline %s", async (operation) => {
    const server = { online: true, logoutStatus: 200, signedIn: true };
    const { result } = await signedInHook(server);
    server.online = false;
    await act(async () => { await expect(result.current[operation]()).rejects.toThrow("Failed to fetch"); });
    await settle();
    expect(result.current.user?.id).toBe(USER.id);
    expect(result.current.hydrated).toBe(true);
    expect(JSON.parse(localStorage.getItem("fluctara_user") ?? "null")?.id).toBe(USER.id);
    expect(localStorage.getItem(SESSION_EPOCH_KEY)).toBeNull();
  });

  it("keeps the account when the server refuses the sign-out and still reports the session", async () => {
    const server = { online: true, logoutStatus: 500, signedIn: true };
    const { result } = await signedInHook(server);
    await act(async () => { await expect(result.current.logout()).rejects.toThrow("Sign-out failed"); });
    await settle();
    expect(result.current.user?.id).toBe(USER.id);
    expect(result.current.hydrated).toBe(true);
  });

  it("stops a session kept playing across pages when the account signs out", async () => {
    const server = { online: true, logoutStatus: 200, signedIn: true };
    const { result } = await signedInHook(server);
    const { claimAudioSession } = await import("./audio-session-bus");
    const stop = vi.fn();
    // Like every player, the session withdraws its claim when it is stopped.
    const playing = claimAudioSession(PLAYING, { pause: vi.fn(), stop: () => { stop(); playing.release(); } });
    await act(async () => { await result.current.logout(); });
    await settle();
    expect(result.current.user).toBeNull();
    expect(stop).toHaveBeenCalledOnce();
    playing.release();
  });

  it("signs out on a retry once the connection returns", async () => {
    const server = { online: true, logoutStatus: 200, signedIn: true };
    const { result } = await signedInHook(server);
    server.online = false;
    await act(async () => { await expect(result.current.logout()).rejects.toThrow("Failed to fetch"); });
    server.online = true;
    await act(async () => { await result.current.logout(); });
    await settle();
    expect(result.current.user).toBeNull();
    expect(result.current.hydrated).toBe(true);
    expect(localStorage.getItem("fluctara_user")).toBeNull();
    expect(localStorage.getItem(SESSION_EPOCH_KEY)).not.toBeNull();
  });
});

describe("a reload without a connection", () => {
  const LEASE = "fluctara_offline_listening_lease_v1";
  let browserOnline = true;

  beforeEach(() => {
    browserOnline = true;
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => browserOnline });
  });
  afterEach(() => { Reflect.deleteProperty(navigator, "onLine"); });

  async function reload(server: Server, cached = USER) {
    localStorage.setItem("fluctara_user", JSON.stringify(cached));
    localStorage.setItem(LEASE, "kept");
    serve(server);
    const { useAuth } = await import("./auth");
    const hook = renderHook(() => useAuth());
    await waitFor(() => expect(hook.result.current.hydrated).toBe(true));
    return hook;
  }

  function sessionReads(): number {
    return vi.mocked(global.fetch).mock.calls.filter(([url]) => String(url).endsWith("/api/v1/auth/me")).length;
  }

  it("keeps the cached account and its lease, then confirms the session when the connection returns", async () => {
    browserOnline = false;
    const server = { online: false, logoutStatus: 200, signedIn: true };
    const { result } = await reload(server);
    expect(result.current.user?.id).toBe(USER.id);
    expect(localStorage.getItem(LEASE)).toBe("kept");
    server.online = true;
    browserOnline = true;
    act(() => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(sessionReads()).toBe(2);
    expect(result.current.user?.id).toBe(USER.id);
    expect(localStorage.getItem(LEASE)).toBe("kept");
  });

  it("clears the account and its lease when the session ended while the device was offline", async () => {
    browserOnline = false;
    const server = { online: false, logoutStatus: 200, signedIn: true };
    const { result } = await reload(server);
    server.online = true;
    server.signedIn = false;
    browserOnline = true;
    act(() => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("fluctara_user")).toBeNull();
    expect(localStorage.getItem(LEASE)).toBeNull();
  });

  it("clears the cached account and its lease when the session cannot be read while the browser reports a connection", async () => {
    const { result } = await reload({ online: false, logoutStatus: 200, signedIn: true });
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem(LEASE)).toBeNull();
  });

  it("leaves the account to a sign-out made before the connection is reported back", async () => {
    browserOnline = false;
    const server = { online: false, logoutStatus: 200, signedIn: true };
    const { result } = await reload(server);
    server.online = true;
    await act(async () => { await result.current.logout(); });
    await settle();
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem(LEASE)).toBeNull();
    const reads = sessionReads();
    browserOnline = true;
    act(() => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(sessionReads()).toBe(reads);
    expect(result.current.user).toBeNull();
  });

  it("keeps a playing session while the same account is confirmed again", async () => {
    browserOnline = false;
    const server = { online: false, logoutStatus: 200, signedIn: true };
    const { result } = await reload(server);
    const { claimAudioSession } = await import("./audio-session-bus");
    const stop = vi.fn();
    // Like every player, the session withdraws its claim when it is stopped.
    const playing = claimAudioSession(PLAYING, { pause: vi.fn(), stop: () => { stop(); playing.release(); } });
    server.online = true;
    browserOnline = true;
    act(() => { window.dispatchEvent(new Event("online")); });
    await settle();
    expect(sessionReads()).toBe(2);
    expect(result.current.user?.id).toBe(USER.id);
    expect(stop).not.toHaveBeenCalled();
    playing.release();
  });

  it("stops a playing session when the session confirms another account", async () => {
    localStorage.setItem("fluctara_user", JSON.stringify({ ...USER, id: "account-b" }));
    serve({ online: true, logoutStatus: 200, signedIn: true });
    const { claimAudioSession } = await import("./audio-session-bus");
    const { useAuth } = await import("./auth");
    const stop = vi.fn();
    // Like every player, the session withdraws its claim when it is stopped.
    const playing = claimAudioSession(PLAYING, { pause: vi.fn(), stop: () => { stop(); playing.release(); } });
    const hook = renderHook(() => useAuth());
    await waitFor(() => expect(hook.result.current.user?.id).toBe(USER.id));
    expect(stop).toHaveBeenCalledOnce();
    playing.release();
  });

  it("forgets the lease of an earlier account when the session confirms another one", async () => {
    const { result } = await reload({ online: true, logoutStatus: 200, signedIn: true }, { ...USER, id: "account-b" });
    expect(result.current.user?.id).toBe(USER.id);
    expect(localStorage.getItem(LEASE)).toBeNull();
  });
});
