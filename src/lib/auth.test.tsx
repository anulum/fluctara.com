// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the cookie-based auth store
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const apiMock = vi.hoisted(() => ({
  me: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  passkeyAuthenticationOptions: vi.fn(),
  passkeyAuthenticationVerify: vi.fn(),
}));
const webauthn = vi.hoisted(() => ({ assertPasskey: vi.fn() }));

vi.mock("./webauthn", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./webauthn")>();
  return { ...actual, assertPasskey: webauthn.assertPasskey };
});

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return { ...actual, api: apiMock };
});

const USER = { id: "1", email: "a@b.c", display_name: "Tester" };

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  // Default: no session — /me rejects until a test says otherwise.
  apiMock.me.mockReset().mockRejectedValue(new Error("401"));
  apiMock.login.mockReset();
  apiMock.register.mockReset();
  apiMock.logout.mockReset().mockResolvedValue({ status: "logged_out" });
  apiMock.logoutAll.mockReset().mockResolvedValue({ status: "logged_out_all" });
  apiMock.passkeyAuthenticationOptions.mockReset();
  apiMock.passkeyAuthenticationVerify.mockReset();
  webauthn.assertPasskey.mockReset();
});

async function loadUseAuth() {
  const mod = await import("./auth");
  return mod.useAuth;
}

describe("useAuth", () => {
  it("is logged out once /me confirms no session", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.user).toBeNull();
  });

  it("logs in and exposes the user without persisting a token", async () => {
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    expect(result.current.user?.email).toBe("a@b.c");
    // The session is the httpOnly cookie; no token is stored in localStorage.
    expect(localStorage.getItem("fluctara_token")).toBeNull();
  });

  it("registers a new account without creating a local session", async () => {
    apiMock.register.mockResolvedValue({
      verification_required: true,
      user: { ...USER, display_name: "New" },
    });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      const registered = await result.current.register("a@b.c", "password", "New");
      expect(registered.verificationRequired).toBe(true);
    });
    expect(result.current.user).toBeNull();
  });

  it("logs out, clears the user and revokes server-side", async () => {
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    act(() => result.current.logout());
    expect(result.current.user).toBeNull();
    expect(apiMock.logout).toHaveBeenCalled();
  });

  it("logs out all devices, clears the user and revokes every server session", async () => {
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    await act(async () => {
      await result.current.logoutAll();
    });
    expect(result.current.user).toBeNull();
    expect(apiMock.logoutAll).toHaveBeenCalled();
  });

  it("rehydrates the user from /me (the cookie session) on first read", async () => {
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.user?.id).toBe("1"));
    expect(result.current.hydrated).toBe(true);
  });
});

describe("signing in with a passkey", () => {
  it("runs the ceremony and adopts the session it returns", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "token-1", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "cred" });
    apiMock.passkeyAuthenticationVerify.mockResolvedValue({ user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.signInWithPasskey("a@b.c");
    });
    expect(apiMock.passkeyAuthenticationOptions).toHaveBeenCalledWith("a@b.c");
    expect(webauthn.assertPasskey).toHaveBeenCalledWith({ challenge: "Y2g" });
    // The token that opened the ceremony is the token that closes it.
    expect(apiMock.passkeyAuthenticationVerify).toHaveBeenCalledWith("token-1", { id: "cred" });
    await waitFor(() => expect(result.current.user).toEqual(USER));
  });

  it("needs no second factor, because user verification already was one", async () => {
    // The server issues the session as fully authenticated, so there is no
    // `mfaRequired` to hand back and no code for the caller to collect.
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "cred" });
    apiMock.passkeyAuthenticationVerify.mockResolvedValue({ user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    const outcome = await act(async () => result.current.signInWithPasskey());
    expect(outcome).toBeUndefined();
    await waitFor(() => expect(result.current.user).toEqual(USER));
  });

  it("omits the hint when no email was given", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "cred" });
    apiMock.passkeyAuthenticationVerify.mockResolvedValue({ user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.signInWithPasskey();
    });
    expect(apiMock.passkeyAuthenticationOptions).toHaveBeenCalledWith(undefined);
  });

  it("leaves the caller signed out when the authenticator refuses", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockRejectedValue(new Error("cancelled"));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await expect(result.current.signInWithPasskey()).rejects.toThrow("cancelled");
    expect(apiMock.passkeyAuthenticationVerify).not.toHaveBeenCalled();
    expect(result.current.user).toBeNull();
  });

  it("leaves the caller signed out when the server rejects the assertion", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "cred" });
    apiMock.passkeyAuthenticationVerify.mockRejectedValue(new Error("Invalid passkey authentication"));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await expect(result.current.signInWithPasskey()).rejects.toThrow("Invalid passkey");
    expect(result.current.user).toBeNull();
  });
});
