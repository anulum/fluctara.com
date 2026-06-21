// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the auth session store
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
}));

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return { ...actual, api: apiMock };
});

const USER = { id: "1", email: "a@b.c", display_name: "Tester" };

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  apiMock.login.mockReset();
  apiMock.register.mockReset();
});

async function loadUseAuth() {
  const mod = await import("./auth");
  return mod.useAuth;
}

describe("useAuth", () => {
  it("starts logged out with no stored session", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    expect(result.current.user).toBeNull();
  });

  it("logs in, exposes the user and persists token + user", async () => {
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    expect(result.current.user?.email).toBe("a@b.c");
    expect(localStorage.getItem("fluctara_token")).toBe("t1");
    expect(JSON.parse(localStorage.getItem("fluctara_user") as string).id).toBe("1");
  });

  it("registers a new account", async () => {
    apiMock.register.mockResolvedValue({ token: "t2", user: { ...USER, display_name: "New" } });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.register("a@b.c", "password", "New");
    });
    expect(result.current.user?.display_name).toBe("New");
  });

  it("logs out and clears the stored session", async () => {
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    act(() => result.current.logout());
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("fluctara_token")).toBeNull();
  });

  it("restores a persisted session on first read", async () => {
    localStorage.setItem("fluctara_token", "tok");
    localStorage.setItem("fluctara_user", JSON.stringify(USER));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    expect(result.current.user?.email).toBe("a@b.c");
  });

  it("reports the client snapshot as hydrated once mounted", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    expect(result.current.hydrated).toBe(true);
  });

  it("ignores a corrupt persisted user", async () => {
    localStorage.setItem("fluctara_token", "tok");
    localStorage.setItem("fluctara_user", "{not json");
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    expect(result.current.user).toBeNull();
  });
});
