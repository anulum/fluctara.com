// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth session. Authentication is carried entirely by httpOnly cookies
// (never readable by JS); this store only mirrors the resulting user for the UI,
// confirming it against the session on load. Exposed via useSyncExternalStore.
"use client";

import { sessionEpoch, subscribeSessionChanges } from "./session-transition";
import { useSyncExternalStore } from "react";
import { api, isMfaRequired, type User } from "./api";
import { assertPasskey } from "./webauthn";
import { endEveryAudioSession } from "./audio-session-bus";
import { forgetOfflineLease } from "./offline-listening-lease";
import { clearLocalPresentationLens, syncPresentationLensAccount } from "./presentation-lens";
import { clearOfflineVault, isVaultCleanupPending } from "./offline-vault";

// A non-secret cache of the user object for instant first paint; the actual
// session lives in the httpOnly cookie and is confirmed by /me on load.
const USER_KEY = "fluctara_user";

let cachedUser: User | null = null;
let hydrated = false;
let bootstrapped = false;
// Once the user explicitly logs in/out, the in-flight /me bootstrap must not
// overwrite that fresher decision (it can resolve after the action).
let explicitAuth = false;
const listeners = new Set<() => void>();
let stopSessionChanges: (() => void) | null = null;
let observation = 0;
// Session generation the shown account was last confirmed against. A transition made
// while no view listened carries a newer generation and is observed on the next subscription.
let observedEpoch: string | null = null;

function notify(): void {
  listeners.forEach((listener) => listener());
}

// The offline listening lease and any playing session live exactly as long as the cached
// account they belong to; a session kept playing across pages stops on sign-out.
function cacheUser(user: User | null): void {
  const previous = cachedUser;
  cachedUser = user;
  if (typeof window === "undefined") return;
  if (user) window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  else window.localStorage.removeItem(USER_KEY);
  if (!user || user.id !== previous?.id) {
    forgetOfflineLease();
    endEveryAudioSession();
    clearLocalPresentationLens();
    void clearOfflineVault().catch(() => undefined);
  }
  syncPresentationLensAccount(user?.id ?? null);
}

// An offline reload keeps the account this browser last confirmed, so a paid plan's
// signed offline lease can still start a local plan. The session is confirmed again
// as soon as the browser reports the connection back.
function confirmAfterReconnect(): void {
  if (!explicitAuth) reconcileSession(true);
}

// Confirm the session once: paint the cached user immediately, then verify (or
// clear) it against the cookie via /me. `hydrated` flips true once that resolves,
// so protected routes wait for the real answer before redirecting. A /me that fails
// while the browser reports itself offline keeps the cached user until reconnection.
function bootstrap(): void {
  if (bootstrapped || typeof window === "undefined") return;
  bootstrapped = true;
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    if (raw) cachedUser = JSON.parse(raw) as User;
  } catch {
    /* ignore a corrupt cache */
  }
  // A session transition published while /me runs (for example its own failed
  // rotation) starts an actual cookie observation. That observation, not this
  // older result, decides hydration, so a stale cached account is never shown as
  // confirmed in between.
  const started = observation;
  observedEpoch = sessionEpoch();
  api
    .me()
    .then((u) => {
      if (!explicitAuth) cacheUser(u);
    })
    .catch(() => {
      if (explicitAuth) return;
      if (cachedUser && navigator.onLine === false) {
        window.addEventListener("online", confirmAfterReconnect, { once: true });
        return;
      }
      cacheUser(null);
    })
    .finally(() => {
      if (observation !== started) return;
      hydrated = true;
      if (!cachedUser && isVaultCleanupPending()) {
        void clearOfflineVault().catch(() => undefined);
      }
      notify();
    });
}

function getUserSnapshot(): User | null {
  bootstrap();
  return cachedUser;
}

function getServerUser(): User | null {
  return null;
}

function getHydrated(): boolean {
  bootstrap();
  return hydrated;
}

function getServerHydrated(): boolean {
  return false;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  if (!stopSessionChanges) {
    stopSessionChanges = subscribeSessionChanges(reconcileSession);
    if (bootstrapped && observedEpoch !== sessionEpoch()) reconcileSession(false);
  }
  return () => {
    listeners.delete(callback);
    if (!listeners.size) { stopSessionChanges?.(); stopSessionChanges = null; }
  };
}

function reconcileSession(local: boolean): void {
  const current = ++observation;
  explicitAuth = true;
  // Foreign transitions invalidate private views immediately. Local callers retain
  // their pending/error controls while the actual cookie outcome is observed.
  if (!local) {
    cacheUser(null);
    hydrated = false;
    notify();
  }
  observe(current);
}

// Read the cookie session until a read is not overtaken by a later transition. Only a
// newer observation ends this one, so hydration never waits on an event that may
// arrive while no view is listening.
function observe(current: number): void {
  void api.sessionSnapshot().then((snapshot) => {
    if (current !== observation) return;
    if (snapshot.epoch !== sessionEpoch()) {
      observe(current);
      return;
    }
    setUser(snapshot.user);
  }).catch(() => {
    if (current !== observation) return;
    setUser(null);
  });
}

function setUser(user: User | null): void {
  explicitAuth = true;
  observedEpoch = sessionEpoch();
  cacheUser(user);
  hydrated = true;
  notify();
}

/** Return the currently cached account identifier without side effects. */
export function currentCachedUserId(): string | null {
  return cachedUser?.id ?? null;
}

/** Discard the cached account and confirm the session cookies again. */
export function refreshCachedAccount(): void {
  reconcileSession(false);
}

/**
 * Mirror preferences the server has just saved for `userId` into the cached account, so
 * every view (and the next page) shows them without another /me. Nothing changes when
 * no account, or another account, is cached.
 */
export function updateCachedPreferences(
  userId: string,
  preferences: Record<string, unknown>,
): void {
  if (!cachedUser || cachedUser.id !== userId) return;
  cacheUser({ ...cachedUser, preferences });
  notify();
}

export interface AuthApi {
  user: User | null;
  /**
   * False until the cookie session has been confirmed against /me, or until a reload
   * while the browser reports itself offline keeps the account it last confirmed.
   */
  hydrated: boolean;
  /** Resolves to `{ mfaRequired: true }` when a second factor is needed; the
   *  caller then collects a code and calls `verifyMfa`. */
  login: (email: string, password: string) => Promise<{ mfaRequired: boolean }>;
  register: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<{ verificationRequired: boolean }>;
  /** Complete a second-factor login with a TOTP or recovery code. */
  verifyMfa: (code: string) => Promise<void>;
  /**
   * Sign in with a passkey, with no password and no second-factor step.
   *
   * The authenticator's user verification is the second factor, and the server
   * issues the session as fully authenticated, so there is no `mfaRequired` here
   * to hand back. The email binds the ceremony to the account; the current
   * server does not support signing in without an account identifier.
   */
  signInWithPasskey: (email: string) => Promise<void>;
  /** Clear the local account only after the server confirms session revocation. */
  logout: () => Promise<void>;
  /** Revoke all refresh sessions for this account, then clear the local UI. */
  logoutAll: () => Promise<void>;
}

export function useAuth(): AuthApi {
  const user = useSyncExternalStore(subscribe, getUserSnapshot, getServerUser);
  const isHydrated = useSyncExternalStore(subscribe, getHydrated, getServerHydrated);
  return {
    user,
    hydrated: isHydrated,
    login: async (email, password) => {
      const res = await api.login(email, password);
      if (isMfaRequired(res)) return { mfaRequired: true };
      setUser(res.user);
      return { mfaRequired: false };
    },
    verifyMfa: async (code) => {
      const res = await api.mfaVerify(code);
      setUser(res.user);
    },
    signInWithPasskey: async (email) => {
      const accountEmail = email.trim();
      if (!accountEmail) throw new Error("Enter your email to sign in with a passkey.");
      const ceremony = await api.passkeyAuthenticationOptions(accountEmail);
      const credential = await assertPasskey(ceremony.options);
      const res = await api.passkeyAuthenticationVerify(ceremony.ceremony_token, credential);
      setUser(res.user);
    },
    register: async (email, password, displayName) => {
      const res = await api.register(email, password, displayName);
      return { verificationRequired: res.verification_required };
    },
    logout: async () => {
      await api.logout();
      await clearOfflineVault().catch(() => undefined);
      if (getUserSnapshot()?.id === user?.id) setUser(null);
    },
    logoutAll: async () => {
      await api.logoutAll();
      await clearOfflineVault().catch(() => undefined);
      if (getUserSnapshot()?.id === user?.id) setUser(null);
    },
  };
}
