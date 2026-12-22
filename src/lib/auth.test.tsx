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
  sessionSnapshot: vi.fn(),
  login: vi.fn(),
  register: vi.fn(),
  mfaVerify: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  passkeySignupOptions: vi.fn(),
  passkeySignupVerify: vi.fn(),
  passkeyAuthenticationOptions: vi.fn(),
  passkeyAuthenticationVerify: vi.fn(),
}));
const webauthn = vi.hoisted(() => ({ assertPasskey: vi.fn(), createPasskey: vi.fn() }));

vi.mock("./webauthn", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./webauthn")>();
  return { ...actual, assertPasskey: webauthn.assertPasskey, createPasskey: webauthn.createPasskey };
});

vi.mock("./api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./api")>();
  return { ...actual, api: apiMock };
});

const USER = { id: "1", email: "a@b.c", display_name: "Tester" };
const EPOCH_KEY = "fluctara.session-epoch.v1";

beforeEach(() => {
  localStorage.clear();
  vi.resetModules();
  // Default: no session — /me rejects until a test says otherwise.
  apiMock.me.mockReset().mockRejectedValue(new Error("401"));
  apiMock.sessionSnapshot.mockReset().mockResolvedValue({user: null, epoch: "initial"});
  apiMock.login.mockReset();
  apiMock.register.mockReset();
  apiMock.mfaVerify.mockReset();
  apiMock.logout.mockReset().mockResolvedValue({ status: "logged_out" });
  apiMock.logoutAll.mockReset().mockResolvedValue({ status: "logged_out_all" });
  apiMock.passkeySignupOptions.mockReset();
  apiMock.passkeySignupVerify.mockReset();
  apiMock.passkeyAuthenticationOptions.mockReset();
  apiMock.passkeyAuthenticationVerify.mockReset();
  webauthn.assertPasskey.mockReset();
  webauthn.createPasskey.mockReset();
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

  it("requires MFA completion before adopting the authenticated account", async () => {
    apiMock.login.mockResolvedValue({ mfa_required: true });
    apiMock.mfaVerify.mockResolvedValue({ user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    await act(async () => { expect(await result.current.login(USER.email, "password")).toEqual({ mfaRequired: true }); });
    expect(result.current.user).toBeNull();
    await act(async () => { await result.current.verifyMfa("123456"); });
    expect(result.current.user).toEqual(USER);
  });

  it.each(["{", JSON.stringify({ ...USER, id: "stale" })])("verifies persisted account state before hydration: %s", async (cached) => {
    localStorage.setItem("fluctara_user", cached);
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.user).toEqual(USER);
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
    await act(async () => { await result.current.logout(); });
    expect(result.current.user).toBeNull();
    expect(apiMock.logout).toHaveBeenCalled();
  });

  it.each(["logout", "logoutAll"] as const)("retains the account on failed %s and permits a successful retry", async (operation) => {
    apiMock.me.mockResolvedValue(USER);
    apiMock[operation].mockRejectedValueOnce(new Error("Network unavailable"));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    await act(async () => { await expect(result.current[operation]()).rejects.toThrow("Network unavailable"); });
    expect(result.current.user?.id).toBe(USER.id);
    await act(async () => { await result.current[operation](); });
    expect(result.current.user).toBeNull();
  });

  it.each(["logout", "logoutAll"] as const)("reconciles actual session state after an older %s finishes", async (operation) => {
    apiMock.me.mockResolvedValue(USER);
    let finish!: () => void;
    apiMock[operation].mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    const oldLogout = result.current[operation]();
    apiMock.login.mockResolvedValue({ user: { ...USER, id: "second-account" } });
    await act(async () => { await result.current.login("second@example.test", "password"); });
    await act(async () => { finish(); await oldLogout; });
    expect(result.current.user?.id).toBe("second-account");
    // The API mock has no cookies: explicitly exercise the observation boundary too.
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    expect(apiMock.sessionSnapshot).toHaveBeenCalled();
    expect(result.current.user).toBeNull();
  });

  it("adopts the observed cookie account and discards superseded observations", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    let finish!: (value: { user: typeof USER; epoch: string }) => void;
    apiMock.sessionSnapshot.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    apiMock.sessionSnapshot.mockResolvedValueOnce({ user: { ...USER, id: "new" }, epoch: "initial" });
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    expect(result.current.user?.id).toBe("new");
    await act(async () => { finish({ user: USER, epoch: "initial" }); });
    expect(result.current.user?.id).toBe("new");
  });

  it("does not present a cached account when the cookie observation fails", async () => {
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.user).toEqual(USER));
    apiMock.sessionSnapshot.mockRejectedValueOnce(new Error("offline"));
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    expect(result.current.user).toBeNull();
    expect(result.current.hydrated).toBe(true);
  });

  it.each([true, false])("reconciles local=%s while preserving only local pending controls", async (local) => {
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.user).toEqual(USER));
    let finish!: (value: { user: typeof USER; epoch: string }) => void;
    apiMock.sessionSnapshot.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    await act(async () => {
      window.dispatchEvent(local ? new Event("fluctara:session-changed") : new StorageEvent("storage", { key: "fluctara.session-epoch.v1" }));
    });
    expect(result.current.user).toEqual(local ? USER : null);
    expect(result.current.hydrated).toBe(local);
    await act(async () => { finish({ user: USER, epoch: "initial" }); });
    expect(result.current.user).toEqual(USER);
    expect(result.current.hydrated).toBe(true);
  });

  it("keeps a cached account unhydrated while a failed bootstrap refresh is still being observed", async () => {
    localStorage.setItem("fluctara_user", JSON.stringify(USER));
    let observe!: (value: { user: null; epoch: string }) => void;
    apiMock.sessionSnapshot.mockImplementationOnce(() => new Promise((resolve) => { observe = resolve; }));
    apiMock.me.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
      // The failed rotation inside /me publishes a local session transition first.
      window.dispatchEvent(new Event("fluctara:session-changed"));
      throw new Error("401");
    });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(apiMock.sessionSnapshot).toHaveBeenCalled());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(result.current.hydrated).toBe(false);
    await act(async () => { observe({ user: null, epoch: "initial" }); });
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("fluctara_user")).toBeNull();
  });

  it("does not clear a newer observed account when an older observation fails", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    let fail!: (error: Error) => void;
    apiMock.sessionSnapshot.mockImplementationOnce(() => new Promise((_resolve, reject) => { fail = reject; }));
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    apiMock.sessionSnapshot.mockResolvedValueOnce({ user: USER, epoch: "initial" });
    await act(async () => { window.dispatchEvent(new Event("fluctara:session-changed")); });
    await act(async () => { fail(new Error("old request failed")); });
    expect(result.current.user).toEqual(USER);
  });

  it("reads the session again when a transition lands after the read, without waiting for another event", async () => {
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    localStorage.setItem(EPOCH_KEY, "newer");
    apiMock.sessionSnapshot
      .mockResolvedValueOnce({ user: USER, epoch: "initial" })
      .mockResolvedValueOnce({ user: { ...USER, id: "second" }, epoch: "newer" });
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: EPOCH_KEY })); });
    await waitFor(() => expect(result.current.user?.id).toBe("second"));
    expect(result.current.hydrated).toBe(true);
    expect(apiMock.sessionSnapshot).toHaveBeenCalledTimes(2);
  });

  it("hydrates when the deciding read finishes after every view unmounted", async () => {
    const useAuth = await loadUseAuth();
    const first = renderHook(() => useAuth());
    await waitFor(() => expect(first.result.current.hydrated).toBe(true));
    let answer!: (value: { user: typeof USER; epoch: string }) => void;
    apiMock.sessionSnapshot
      .mockImplementationOnce(() => new Promise((resolve) => { answer = resolve; }))
      .mockResolvedValueOnce({ user: USER, epoch: "newer" });
    await act(async () => { window.dispatchEvent(new StorageEvent("storage", { key: EPOCH_KEY })); });
    expect(first.result.current.hydrated).toBe(false);
    first.unmount();
    localStorage.setItem(EPOCH_KEY, "newer");
    await act(async () => { answer({ user: USER, epoch: "initial" }); });
    await waitFor(() => expect(apiMock.sessionSnapshot).toHaveBeenCalledTimes(2));
    const second = renderHook(() => useAuth());
    await waitFor(() => expect(second.result.current.hydrated).toBe(true));
    expect(second.result.current.user).toEqual(USER);
    expect(apiMock.sessionSnapshot).toHaveBeenCalledTimes(2);
  });

  it("observes a sign-in another tab made while no view was listening", async () => {
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const first = renderHook(() => useAuth());
    await waitFor(() => expect(first.result.current.user).toEqual(USER));
    first.unmount();
    localStorage.setItem(EPOCH_KEY, "other-tab");
    apiMock.sessionSnapshot.mockResolvedValueOnce({ user: { ...USER, id: "other-account" }, epoch: "other-tab" });
    const second = renderHook(() => useAuth());
    await waitFor(() => expect(second.result.current.user?.id).toBe("other-account"));
    expect(second.result.current.hydrated).toBe(true);
    expect(apiMock.sessionSnapshot).toHaveBeenCalledOnce();
  });

  it("does not read the session again on remount when nothing changed", async () => {
    apiMock.me.mockResolvedValue(USER);
    const useAuth = await loadUseAuth();
    const first = renderHook(() => useAuth());
    await waitFor(() => expect(first.result.current.user).toEqual(USER));
    first.unmount();
    const second = renderHook(() => useAuth());
    expect(second.result.current.user).toEqual(USER);
    expect(second.result.current.hydrated).toBe(true);
    expect(apiMock.sessionSnapshot).not.toHaveBeenCalled();
  });

  it("keeps an account signed in here confirmed across remounts", async () => {
    apiMock.login.mockImplementation(async () => {
      localStorage.setItem(EPOCH_KEY, "signed-in-here");
      return { user: USER };
    });
    const useAuth = await loadUseAuth();
    const first = renderHook(() => useAuth());
    await waitFor(() => expect(first.result.current.hydrated).toBe(true));
    await act(async () => { await first.result.current.login(USER.email, "password"); });
    first.unmount();
    const second = renderHook(() => useAuth());
    expect(second.result.current.user).toEqual(USER);
    expect(apiMock.sessionSnapshot).not.toHaveBeenCalled();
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
    expect(apiMock.passkeyAuthenticationOptions).toHaveBeenCalledWith("a@b.c", expect.any(AbortSignal));
    expect(webauthn.assertPasskey).toHaveBeenCalledWith(
      { challenge: "Y2g" },
      { signal: expect.any(AbortSignal) },
    );
    // The token that opened the ceremony is the token that closes it.
    expect(apiMock.passkeyAuthenticationVerify).toHaveBeenCalledWith(
      "token-1",
      { id: "cred" },
      expect.any(AbortSignal),
    );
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
    const outcome = await act(async () => result.current.signInWithPasskey("a@b.c"));
    expect(outcome).toBeUndefined();
    await waitFor(() => expect(result.current.user).toEqual(USER));
  });

  it("supports discoverable sign-in without an email hint and forwards mediation options", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "token-disc", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockResolvedValue({ id: "cred" });
    apiMock.passkeyAuthenticationVerify.mockResolvedValue({ user: USER });
    const controller = new AbortController();
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.signInWithPasskey(undefined, {
        mediation: "conditional",
        signal: controller.signal,
      });
    });
    expect(apiMock.passkeyAuthenticationOptions).toHaveBeenCalledWith(
      undefined,
      expect.any(AbortSignal),
    );
    expect(webauthn.assertPasskey).toHaveBeenCalledWith(
      { challenge: "Y2g" },
      { mediation: "conditional", signal: expect.any(AbortSignal) },
    );
    await waitFor(() => expect(result.current.user).toEqual(USER));
  });

  it("registers a passkey-only account without setting a local session", async () => {
    apiMock.passkeySignupOptions.mockResolvedValue({
      ceremony_token: "signup-1", options: { challenge: "Y2g" },
    });
    webauthn.createPasskey.mockResolvedValue({ id: "new-cred" });
    apiMock.passkeySignupVerify.mockResolvedValue({
      verification_required: true, registered: true, credential_id: "new-cred", user: USER,
    });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      const outcome = await result.current.registerWithPasskey("a@b.c", "Nova");
      expect(outcome).toEqual({ verificationRequired: true });
    });
    expect(apiMock.passkeySignupOptions).toHaveBeenCalledWith("a@b.c", "Nova");
    expect(apiMock.passkeySignupVerify).toHaveBeenCalledWith("signup-1", { id: "new-cred" }, "Passkey");
    expect(result.current.user).toBeNull();
    await expect(result.current.registerWithPasskey(" ", "Nova")).rejects.toThrow("display name and email");
  });

  it("leaves the caller signed out when the authenticator refuses", async () => {
    apiMock.passkeyAuthenticationOptions.mockResolvedValue({
      ceremony_token: "t", options: { challenge: "Y2g" },
    });
    webauthn.assertPasskey.mockRejectedValue(new Error("cancelled"));
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await expect(result.current.signInWithPasskey("a@b.c")).rejects.toThrow("cancelled");
    });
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
    await act(async () => {
      await expect(result.current.signInWithPasskey("a@b.c")).rejects.toThrow("Invalid passkey");
    });
    expect(result.current.user).toBeNull();
  });

  it("aborts in-flight conditional passkey verify when password login starts and prevents competing session publication", async () => {
    const condUser = { id: "u-cond", email: "cond@example.test", display_name: "Conditional" };
    const pwUser = { id: "u-pw", email: "pw@example.test", display_name: "Password" };

    let resolveCondVerify!: (res: { user: typeof condUser; token: string }) => void;
    let capturedCondSignal: AbortSignal | undefined;
    apiMock.passkeyAuthenticationOptions.mockResolvedValueOnce({
      ceremony_token: "cond-ceremony-tok",
      options: { challenge: "abc", rpId: "app.fluctara.com" },
    });
    webauthn.assertPasskey.mockResolvedValueOnce({ id: "cred-1" });
    apiMock.passkeyAuthenticationVerify.mockImplementationOnce(
      (_tok: string, _cred: unknown, signal?: AbortSignal) => {
        capturedCondSignal = signal;
        return new Promise((resolve) => {
          resolveCondVerify = resolve;
        });
      },
    );
    apiMock.login.mockResolvedValueOnce({ user: pwUser, token: "pw-tok" });

    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    const condController = new AbortController();
    const condPromise = result.current
      .signInWithPasskey(undefined, { mediation: "conditional", signal: condController.signal })
      .catch((err: unknown) => err);

    await waitFor(() => expect(capturedCondSignal).toBeDefined());
    expect(capturedCondSignal?.aborted).toBe(false);

    await act(async () => {
      await result.current.login("pw@example.test", "StrongPass!2026");
    });
    expect(capturedCondSignal?.aborted).toBe(true);
    expect(result.current.user?.id).toBe("u-pw");

    await act(async () => {
      resolveCondVerify({ user: condUser, token: "cond-tok" });
      await condPromise;
    });
    expect(result.current.user?.id).toBe("u-pw");
  });

  it("refuses to start conditional mediation while an explicit login is already in flight", async () => {
    let resolveLogin!: (res: { user: typeof USER; token: string }) => void;
    apiMock.login.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveLogin = resolve;
        }),
    );

    const { PasskeyAbortError } = await import("./webauthn");
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());
    let explicitPromise!: ReturnType<typeof result.current.login>;
    act(() => {
      explicitPromise = result.current.login("a@b.c", "pw");
    });

    // The first session check may answer while the refusal is awaited.
    await act(async () => {
      await expect(
        result.current.signInWithPasskey(undefined, { mediation: "conditional" }),
      ).rejects.toBeInstanceOf(PasskeyAbortError);
    });
    expect(apiMock.passkeyAuthenticationOptions).not.toHaveBeenCalled();

    await act(async () => {
      resolveLogin({ user: USER, token: "tok-pw" });
      await explicitPromise;
    });
    expect(result.current.user).toEqual(USER);
  });
});

describe("saved account preferences", () => {
  it("reach every view of the same account and the cache", async () => {
    apiMock.me.mockResolvedValue({ ...USER, preferences: { theme: "dark" } });
    const mod = await import("./auth");
    const { result } = renderHook(() => mod.useAuth());
    await waitFor(() => expect(result.current.user?.id).toBe("1"));
    act(() => mod.updateCachedPreferences("1", { theme: "dark", time_zone: "Asia/Tokyo" }));
    expect(result.current.user?.preferences).toEqual({ theme: "dark", time_zone: "Asia/Tokyo" });
    expect(JSON.parse(localStorage.getItem("fluctara_user") ?? "{}").preferences).toEqual({
      theme: "dark",
      time_zone: "Asia/Tokyo",
    });
  });

  it("leave another account, or none, untouched", async () => {
    const mod = await import("./auth");
    const { result } = renderHook(() => mod.useAuth());
    await waitFor(() => expect(result.current.hydrated).toBe(true));
    act(() => mod.updateCachedPreferences("1", { time_zone: "Asia/Tokyo" }));
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem("fluctara_user")).toBeNull();
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    act(() => mod.updateCachedPreferences("2", { time_zone: "Asia/Tokyo" }));
    expect(result.current.user?.preferences).toBeUndefined();
  });
});

describe("presentation lens cleanup on sign-out and account switch", () => {
  it("clears the local presentation lens on logout and when switching accounts", async () => {
    const lensMod = await import("./presentation-lens");
    apiMock.login.mockResolvedValue({ token: "t1", user: USER });
    const useAuth = await loadUseAuth();
    const { result } = renderHook(() => useAuth());

    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    lensMod.setPresentationLens("instrumentation");
    expect(localStorage.getItem(lensMod.PRESENTATION_LENS_KEY)).toBe("instrumentation");
    expect(lensMod.getPresentationLens()).toBe("instrumentation");

    // Sign-out wipes the local cached lens while leaving the server-held preference untouched.
    await act(async () => {
      await result.current.logout();
    });
    expect(localStorage.getItem(lensMod.PRESENTATION_LENS_KEY)).toBeNull();
    expect(lensMod.getPresentationLens()).toBe("contemplative");

    // Switching to another account also wipes the previous account's local cached lens.
    await act(async () => {
      await result.current.login("a@b.c", "pw");
    });
    lensMod.setPresentationLens("instrumentation");
    expect(localStorage.getItem(lensMod.PRESENTATION_LENS_KEY)).toBe("instrumentation");

    apiMock.login.mockResolvedValue({
      token: "t2",
      user: { ...USER, id: "2", email: "second@b.c" },
    });
    await act(async () => {
      await result.current.login("second@b.c", "pw");
    });
    expect(localStorage.getItem(lensMod.PRESENTATION_LENS_KEY)).toBeNull();
    expect(lensMod.getPresentationLens()).toBe("contemplative");
  });
});
