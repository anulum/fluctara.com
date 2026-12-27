// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser session transition ordering

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { changesSession, refreshObservedSession, retryObservedSession, sameSessionLineage, sessionEpoch, SESSION_EPOCH_KEY, subscribeSessionChanges, withSessionLock } from "./session-transition";
import { HANGING_STEP_MS } from "../../config/test/limits";

/** Every browser lock the module asked for in the current test. */
const lockNames = new Set<string>();

beforeEach(() => {
  localStorage.clear();
  let tail = Promise.resolve<unknown>(undefined);
  lockNames.clear();
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: (name: string, action: () => unknown) => {
      lockNames.add(name);
      const result = tail.then(action); tail = result.catch(() => undefined); return result;
    },
  } });
});
afterEach(() => { localStorage.clear(); Reflect.deleteProperty(navigator, "locks"); });

it("orders mutations and observes the resulting generation without emitting a read transition", async () => {
  let finish!: () => void;
  const ordered: string[] = [];
  const listener = vi.fn(); const unsubscribe = subscribeSessionChanges(listener);
  const old = sessionEpoch();
  const logout = withSessionLock(async () => {
    ordered.push("logout"); await new Promise<void>((resolve) => { finish = resolve; });
  }, true);
  const login = withSessionLock(async () => { ordered.push("login"); return "account"; }, true);
  await vi.waitFor(() => expect(ordered).toEqual(["logout"]), { timeout: HANGING_STEP_MS });
  finish(); await logout; expect(await login).toBe("account");
  expect(ordered).toEqual(["logout", "login"]);
  expect(sessionEpoch()).not.toBe(old);
  expect(await withSessionLock(async () => sessionEpoch())).toBe(sessionEpoch());
  expect(listener).toHaveBeenCalledTimes(2); unsubscribe();
});

it("reconciles even a failed mutation without blocking later requests", async () => {
  const listener = vi.fn(); const unsubscribe = subscribeSessionChanges(listener);
  await expect(withSessionLock(async () => { throw new Error("offline"); }, true)).rejects.toThrow("offline");
  expect(listener).toHaveBeenCalledOnce();
  expect(await withSessionLock(async () => "retry")).toBe("retry"); unsubscribe();
});

it("listens only to session storage events and releases subscriptions", () => {
  const listener = vi.fn(); const unsubscribe = subscribeSessionChanges(listener);
  window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY }));
  window.dispatchEvent(new StorageEvent("storage"));
  expect(listener).toHaveBeenCalledTimes(2); unsubscribe();
  window.dispatchEvent(new Event("fluctara:session-changed"));
  window.dispatchEvent(new StorageEvent("storage", { key: SESSION_EPOCH_KEY }));
  expect(listener).toHaveBeenCalledTimes(2);
});

it("refuses unsynchronized mutations when the browser cannot coordinate tabs", async () => {
  Reflect.deleteProperty(navigator, "locks"); const action = vi.fn();
  await expect(withSessionLock(action)).rejects.toThrow("Session coordination is unavailable");
  expect(action).not.toHaveBeenCalled();
});

it.each(["register", "login", "mfa/verify", "mfa/enable", "mfa/disable", "mfa/recovery-codes/regenerate", "passkeys/authentication/verify", "passkeys/signup/verify", "passkeys/recovery/verify", "password-reset/confirm", "email/change/confirm", "logout", "logout-all", "refresh"])("coordinates the %s cookie route", (path) => {
  expect(changesSession("/api/v1/auth/" + path)).toBe(true);
});
it("coordinates passkey deletion as a session-rotating route only on DELETE", () => {
  expect(changesSession("/api/v1/auth/passkeys/cred-1", "DELETE")).toBe(true);
  expect(changesSession("/api/v1/auth/passkeys/cred-1", "delete")).toBe(true);
  expect(changesSession("/api/v1/auth/passkeys/cred-1", "GET")).toBe(false);
  expect(changesSession("/api/v1/auth/passkeys", "GET")).toBe(false);
  expect(changesSession("/api/v1/auth/passkeys/cred-1")).toBe(false);
  expect(changesSession("/proxy/api/v1/auth/passkeys/cred-1", "DELETE")).toBe(false);
  expect(changesSession("/api/v1/auth/passkeys/cred-1/name", "DELETE")).toBe(false);
});
it("does not serialize ordinary reads or passkey challenge generation as cookie issuance", () => {
  expect(changesSession("/api/v1/auth/me")).toBe(false);
  expect(changesSession("/api/v1/auth/passkeys/authentication/options")).toBe(false);
});

it("shares completed rotation evidence across delayed unauthorized responses", async () => {
  const initial = sessionEpoch(); const rotate = vi.fn().mockResolvedValue(true);
  expect(await refreshObservedSession(initial, rotate)).toBe(true);
  expect(await refreshObservedSession(initial, rotate)).toBe(true);
  expect(rotate).toHaveBeenCalledOnce();
  await withSessionLock(async () => undefined, true);
  expect(await refreshObservedSession(initial, rotate)).toBe(false);
  expect(rotate).toHaveBeenCalledOnce();
});
it("does not adopt an unknown external generation or retry failed rotation", async () => {
  const initial = sessionEpoch(); const rotate = vi.fn().mockResolvedValue(false);
  localStorage.setItem(SESSION_EPOCH_KEY, "unknown");
  expect(await refreshObservedSession(initial, rotate)).toBe(false);
  expect(rotate).not.toHaveBeenCalled();
  expect(await refreshObservedSession(sessionEpoch(), rotate)).toBe(false);
  expect(rotate).toHaveBeenCalledOnce();
});

it("does not reuse another account's later rotation for a request from the old session", async () => {
  await withSessionLock(async () => undefined, true);
  const oldAccount = sessionEpoch();
  await withSessionLock(async () => undefined, true);
  expect(await refreshObservedSession(sessionEpoch(), async () => true)).toBe(true);
  const oldRotation = vi.fn().mockResolvedValue(true);
  expect(await refreshObservedSession(oldAccount, oldRotation)).toBe(false);
  expect(oldRotation).not.toHaveBeenCalled();
});
it.each(["null", "{}", '{"kind":"refresh"}', '{"kind":1,"session":"old"}', '{"kind":"refresh","session":2}'])("refuses malformed generation metadata %s", async (value) => {
  const initial = sessionEpoch(); localStorage.setItem(SESSION_EPOCH_KEY, value);
  const rotate = vi.fn();
  expect(await refreshObservedSession(initial, rotate)).toBe(false);
  expect(rotate).not.toHaveBeenCalled();
});

it("establishes a fresh lineage when a current rotation succeeds after damaged metadata", async () => {
  localStorage.setItem(SESSION_EPOCH_KEY, "damaged");
  expect(await refreshObservedSession(sessionEpoch(), async () => true)).toBe(true);
  const value = JSON.parse(sessionEpoch());
  expect(value.kind).toBe("refresh");
  expect(value.session).toBe(value.id);
});

it("rejects a changed account after rotation but before retry dispatch", async () => {
  await withSessionLock(async () => undefined, true);
  const old = sessionEpoch();
  expect(await refreshObservedSession(old, async () => true)).toBe(true);
  await withSessionLock(async () => undefined, true);
  const dispatch = vi.fn();
  expect(await retryObservedSession(old, dispatch)).toBeNull();
  expect(dispatch).not.toHaveBeenCalled();
});
it("keeps a new login waiting until the checked retry response completes", async () => {
  const old = sessionEpoch();
  await refreshObservedSession(old, async () => true);
  let finish!: () => void;
  const retry = retryObservedSession(old, async () => {
    await new Promise<void>((resolve) => { finish = resolve; }); return "original account response";
  });
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"), { timeout: HANGING_STEP_MS });
  const login = vi.fn().mockResolvedValue(undefined);
  const pending = withSessionLock(login, true);
  await Promise.resolve(); expect(login).not.toHaveBeenCalled();
  finish(); expect(await retry).toBe("original account response"); await pending;
  expect(login).toHaveBeenCalledOnce();
});
it.each([["damaged", "initial"], ["initial", "damaged"]])("refuses retry with invalid observed or current metadata", async (before, current) => {
  localStorage.setItem(SESSION_EPOCH_KEY, current);
  const dispatch = vi.fn();
  expect(await retryObservedSession(before, dispatch)).toBeNull();
  expect(dispatch).not.toHaveBeenCalled();
});

it("treats recovery-code regeneration and single-segment passkey deletion as session transitions", () => {
  expect(changesSession("/api/v1/auth/mfa/recovery-codes/regenerate", "POST")).toBe(true);
  expect(changesSession("/api/v1/auth/passkeys/cred-123", "DELETE")).toBe(true);
  expect(changesSession("/api/v1/auth/passkeys/cred-123", "GET")).toBe(false);
  expect(changesSession("/api/v1/auth/passkeys/registration/options", "DELETE")).toBe(false);
});

/** One stored epoch of the given lineage. */
const epochOf = (session: string, kind = "session") => JSON.stringify({ id: "any", session, kind });

it("recognises a lineage through rotations and tells different sessions apart", () => {
  expect(sameSessionLineage("initial", "initial")).toBe(true);
  expect(sameSessionLineage("initial", epochOf("initial", "refresh"))).toBe(true);
  expect(sameSessionLineage(epochOf("a"), epochOf("a", "refresh"))).toBe(true);
  expect(sameSessionLineage(epochOf("a"), epochOf("b"))).toBe(false);
  expect(sameSessionLineage("initial", epochOf("a"))).toBe(false);
});

it.each(["", "{", "null", "1", '"initial"', "{}", '{"kind":"session"}', '{"session":"a"}', '{"kind":1,"session":"a"}', '{"kind":"session","session":1}'])(
  "never matches the malformed epoch %s, not even with itself",
  (malformed) => {
    expect(sameSessionLineage(malformed, malformed)).toBe(false);
    expect(sameSessionLineage(malformed, epochOf("a"))).toBe(false);
    expect(sameSessionLineage(epochOf("a"), malformed)).toBe(false);
  },
);

it("compares with the stored epoch by default and does not publish a failed rotation as a refresh", async () => {
  await withSessionLock(async () => undefined, true);
  const signedIn = sessionEpoch();
  expect(sameSessionLineage(signedIn)).toBe(true);
  expect(await refreshObservedSession(signedIn, async () => true)).toBe(true);
  expect(sameSessionLineage(signedIn)).toBe(true);
  expect(await refreshObservedSession(sessionEpoch(), async () => false)).toBe(false);
  expect(JSON.parse(sessionEpoch()).kind).toBe("session");
  expect(sameSessionLineage(signedIn)).toBe(false);
});

it("serialises every transition under one named lock", async () => {
  await withSessionLock(async () => undefined);
  await refreshObservedSession(sessionEpoch(), async () => true);
  await retryObservedSession(sessionEpoch(), async () => undefined);
  expect([...lockNames]).toEqual(["fluctara:session-transition"]);
});

it("tells its own transitions from those of another tab", async () => {
  const own: boolean[] = [];
  const unsubscribe = subscribeSessionChanges((local) => { own.push(local); });
  await withSessionLock(async () => undefined, true);
  expect(own).toEqual([true]);
  window.dispatchEvent(new StorageEvent("storage", { key: "other" }));
  window.dispatchEvent(new StorageEvent("storage", { key: "fluctara.session-epoch.v1" }));
  window.dispatchEvent(new StorageEvent("storage", { key: null }));
  expect(own).toEqual([true, false, false]);
  unsubscribe();
});
