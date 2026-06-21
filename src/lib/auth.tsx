// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth session, exposed as an external store so components read it
// via useSyncExternalStore (no setState-in-effect, SSR-safe).
"use client";

import { useSyncExternalStore } from "react";
import { api, clearToken, getToken, setToken, type User } from "./api";

const USER_KEY = "fluctara_user";

let cachedUser: User | null = null;
let initialised = false;
const listeners = new Set<() => void>();

function loadFromStorage(): User | null {
  if (typeof window === "undefined") return null;
  const token = getToken();
  const raw = window.localStorage.getItem(USER_KEY);
  if (!token || !raw) return null;
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}

function getSnapshot(): User | null {
  if (!initialised) {
    cachedUser = loadFromStorage();
    initialised = true;
  }
  return cachedUser;
}

function getServerSnapshot(): User | null {
  return null;
}

function subscribe(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

// Hydration signal: false during SSR and the first client render (so output
// matches the server HTML), true only after the client commits and re-reads.
// Protected routes gate their /login redirect on this so a refresh with a valid
// token in localStorage is not bounced before the store has hydrated.
function subscribeHydration(): () => void {
  return () => {};
}

function getHydratedSnapshot(): boolean {
  return true;
}

function getHydratedServerSnapshot(): boolean {
  return false;
}

function setSession(user: User | null, token?: string): void {
  if (user && token) {
    setToken(token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(user));
  } else {
    clearToken();
    window.localStorage.removeItem(USER_KEY);
  }
  cachedUser = user;
  initialised = true;
  listeners.forEach((listener) => listener());
}

export interface AuthApi {
  user: User | null;
  /** False until the client has read the session from localStorage. */
  hydrated: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => void;
}

export function useAuth(): AuthApi {
  const user = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    getHydratedSnapshot,
    getHydratedServerSnapshot,
  );
  return {
    user,
    hydrated,
    login: async (email, password) => {
      const res = await api.login(email, password);
      setSession(res.user, res.token);
    },
    register: async (email, password, displayName) => {
      const res = await api.register(email, password, displayName);
      setSession(res.user, res.token);
    },
    logout: () => setSession(null),
  };
}
