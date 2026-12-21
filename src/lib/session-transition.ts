// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Browser session transition ordering

const LOCK = "fluctara:session-transition";
const EVENT = "fluctara:session-changed";
/** Nonpersonal browser generation used to reject stale session observations. */
export const SESSION_EPOCH_KEY = "fluctara.session-epoch.v1";

/** Read the last completed cookie transition without exposing credentials. */
export function sessionEpoch(): string {
  return localStorage.getItem(SESSION_EPOCH_KEY) ?? "initial";
}

/**
 * Record, inside a held session lock, that cookies may have changed.
 *
 * `"session"` starts a new account lineage; `"refresh"` keeps the lineage of a completed rotation.
 * The transition is written and announced when the locked action settles.
 */
export type PublishSessionTransition = (kind: "session" | "refresh") => void;

/** Serialize cookie mutations and session observations across app tabs. */
export async function withSessionLock<T>(
  action: (publish: PublishSessionTransition) => Promise<T>,
  publish = false,
): Promise<T> {
  if (!navigator.locks) throw new Error("Session coordination is unavailable. Use a current browser over HTTPS.");
  return navigator.locks.request(LOCK, async () => {
    const transition: { kind: "session" | "refresh" | null } = { kind: publish ? "session" : null };
    try {
      return await action((next) => { transition.kind = next; });
    } finally {
      const kind = transition.kind;
      if (kind) {
        const id = crypto.randomUUID();
        const session = kind === "refresh" ? readSession(sessionEpoch())?.session ?? id : id;
        localStorage.setItem(SESSION_EPOCH_KEY, JSON.stringify({ id, session, kind }));
        window.dispatchEvent(new Event(EVENT));
      }
    }
  });
}

function readSession(value: string): { kind: string; session: string } | null {
  if (value === "initial") return { kind: "session", session: "initial" };
  try {
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== "object" || parsed === null || !("kind" in parsed) || !("session" in parsed)) return null;
    return typeof parsed.kind === "string" && typeof parsed.session === "string"
      ? { kind: parsed.kind, session: parsed.session } : null;
  } catch { return null; }
}

/** Return whether two observed epochs belong to the same authenticated session lineage. */
export function sameSessionLineage(
  expectedEpoch: string,
  currentEpoch: string = sessionEpoch(),
): boolean {
  const before = readSession(expectedEpoch);
  const current = readSession(currentEpoch);
  return before !== null && current !== null && before.session === current.session;
}

/** Reuse a same-lineage rotation and check the caller's lifetime when the lock opens. */
export async function refreshObservedSession(
  epoch: string,
  rotate: () => Promise<boolean>,
  signal?: AbortSignal,
): Promise<boolean> {
  return withSessionLock(async (publish) => {
    signal?.throwIfAborted();
    const current = sessionEpoch();
    if (current !== epoch) {
      const before = readSession(epoch);
      const after = readSession(current);
      return before !== null && after?.kind === "refresh" && before.session === after.session;
    }
    publish("session");
    const rotated = await rotate();
    if (rotated) publish("refresh");
    return rotated;
  });
}

/** Keep the lineage check and retry dispatch in one critical section across tabs. */
export async function retryObservedSession<T>(epoch: string, request: () => Promise<T>): Promise<T | null> {
  return withSessionLock(async () => {
    const before = readSession(epoch);
    const current = readSession(sessionEpoch());
    if (!before || !current || before.session !== current.session) return null;
    return request();
  });
}

/** Observe local and cross-tab transitions; subscriptions never carry user data. */
export function subscribeSessionChanges(listener: (local: boolean) => void): () => void {
  const local = () => listener(true);
  const storage = (event: StorageEvent) => {
    if (event.key === SESSION_EPOCH_KEY || event.key === null) listener(false);
  };
  window.addEventListener(EVENT, local);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(EVENT, local);
    window.removeEventListener("storage", storage);
  };
}

const PASSKEY_DELETE_RE = /^\/api\/v1\/auth\/passkeys\/[^/]+$/;

/** Match every app API route that can issue or remove authentication cookies. */
export function changesSession(path: string, method?: string): boolean {
  if (
    path === "/api/v1/auth/register" ||
    path === "/api/v1/auth/login" ||
    path === "/api/v1/auth/mfa/verify" ||
    path === "/api/v1/auth/passkeys/authentication/verify" ||
    path === "/api/v1/auth/passkeys/signup/verify" ||
    path === "/api/v1/auth/passkeys/recovery/verify" ||
    path === "/api/v1/auth/password-reset/confirm" ||
    path === "/api/v1/auth/email/change/confirm" ||
    path === "/api/v1/auth/logout" ||
    path === "/api/v1/auth/logout-all" ||
    path === "/api/v1/auth/refresh" ||
    path === "/api/v1/auth/mfa/enable" ||
    path === "/api/v1/auth/mfa/disable" ||
    path === "/api/v1/auth/mfa/recovery-codes/regenerate"
  ) {
    return true;
  }
  return (method ?? "").toUpperCase() === "DELETE" && PASSKEY_DELETE_RE.test(path);
}
