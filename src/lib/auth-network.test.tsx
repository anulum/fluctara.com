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
