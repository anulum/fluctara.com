// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client transport: cookies, CSRF, session refresh and request deadlines

/**
 * The transport under every backend call: cookie credentials, the CSRF double-submit header,
 * one refresh-and-retry on an expired session coordinated across tabs, request deadlines and
 * error details. The domain modules build on {@link request}; other code uses
 * {@link authenticatedFetch} or {@link authenticatedJson}.
 *
 * @module
 */
import {
  changesSession,
  refreshObservedSession,
  retryObservedSession,
  sessionEpoch,
  withSessionLock,
  type PublishSessionTransition,
} from "../session-transition";
import { API_BASE } from "../config";
import { withDeferredResponseDeadline, withRequestDeadline } from "../api-request-deadline";

// Auth is carried by httpOnly cookies set by the backend (not readable by JS, so
// XSS cannot steal the session). The only auth value JS touches is the readable
// CSRF token, echoed back in a header on state-changing requests.
const CSRF_COOKIE = "fl_csrf";
const CSRF_STORAGE_KEY = "fluctara_csrf";

/** Read one cookie by name, or `null` outside a browser or when the cookie is absent. */
export function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const pair = document.cookie
    .split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(prefix));
  return pair ? decodeURIComponent(pair.slice(prefix.length)) : null;
}

function readStoredCsrf(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(CSRF_STORAGE_KEY);
}

// The cookie is authoritative wherever the browser lets us read it, which is the same origin the
// app is served from. Storage is only for a build that calls another origin and therefore cannot
// read it; when the cookie is readable we keep no copy, and drop any an earlier build left behind,
// so a script running in the page has nothing to lift.
/** Keep the CSRF token a response carries, in storage only when the cookie is unreadable. */
function rememberCsrf(body: unknown): void {
  if (typeof window === "undefined" || typeof body !== "object" || body === null) return;
  const csrf = (body as { csrf?: unknown }).csrf;
  if (typeof csrf !== "string" || csrf.length === 0) return;
  if (readCookie(CSRF_COOKIE) !== null) {
    window.localStorage.removeItem(CSRF_STORAGE_KEY);
    return;
  }
  window.localStorage.setItem(CSRF_STORAGE_KEY, csrf);
}

/** Drop the stored CSRF token after the session ends. */
function forgetCsrf(): void {
  if (typeof window !== "undefined") window.localStorage.removeItem(CSRF_STORAGE_KEY);
}

/** The CSRF token to echo on a state-changing request: the cookie, else the stored copy. */
export function csrfToken(): string | null {
  return readCookie(CSRF_COOKIE) ?? readStoredCsrf();
}

/** Resolve a backend-relative stream URL to an absolute one for `<audio src>`. */
export function streamSrc(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  return `${API_BASE}${url}`;
}

// Epoch checks under the shared browser lock coalesce rotations across tabs.
let _signingOut = 0;

/** Cancel a response body that will not be read, so its connection is released. */
export function discardBody(response: Response): void {
  void response.body?.cancel().catch(() => undefined);
}

/** Rotate the session through the refresh endpoint; `true` when new cookies were issued. */
async function rotateSession(signal: AbortSignal): Promise<boolean> {
  const response = await fetch(`${API_BASE}/api/v1/auth/refresh`, {
    method: "POST", credentials: "include", signal,
  });
  if (!response.ok) {
    discardBody(response);
    return false;
  }
  try {
    const body: unknown = await response.json();
    rememberCsrf(body);
  } catch {
    // A successful rotation may have no JSON.
  }
  signal.throwIfAborted();
  return true;
}

/** Refresh an expired session once, sharing a rotation another tab already completed. */
async function tryRefresh(
  forGlobalLogout: boolean,
  sessionLocked: boolean,
  epoch: string,
  signal: AbortSignal,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<boolean> {
  if (_signingOut > 0 && !forGlobalLogout) return false;
  const rotate = () => rotateSession(signal);
  // A session-locked caller already owns the lock. Never wait on an external queued refresh here,
  // and publish a same-lineage refresh transition when the caller is not itself a session route
  // so other tabs waiting on the lock reuse the completed rotation without refreshing again.
  if (sessionLocked) {
    signal.throwIfAborted();
    publishLockedRefresh?.("session");
    const rotated = await rotate().catch(() => false);
    if (rotated) publishLockedRefresh?.("refresh");
    return rotated;
  }
  return refreshObservedSession(epoch, rotate, signal).catch(() => false);
}

// A session route publishes its transition only once the server has answered: only a
// response can carry Set-Cookie. A request that never reached an answer (offline,
// timed out) leaves the cookies as they were, so no tab re-observes the account.
/**
 * Send one request with cookies, the CSRF header and a single refresh-and-retry on an expired
 * session. For the API client modules; callers outside them use {@link authenticatedFetch}.
 */
export async function requestResponse(
  path: string,
  init: RequestInit & { signal: AbortSignal },
  auth = false,
  sessionLocked = false,
  published?: PublishSessionTransition,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<Response> {
  init.signal.throwIfAborted();
  if (changesSession(path, init.method) && !sessionLocked) {
    return withSessionLock((publish) => requestResponse(path, init, auth, true, publish));
  }
  const method = (init.method ?? "GET").toUpperCase();
  const mutating = method !== "GET" && method !== "HEAD";
  const build = (): Record<string, string> => {
    const h: Record<string, string> = {
      ...((init.headers as Record<string, string>) || {}),
    };
    if (init.body && !h["Content-Type"]) h["Content-Type"] = "application/json";
    // CSRF double-submit: echo the readable CSRF cookie on state-changing calls.
    if (mutating) {
      const csrf = csrfToken();
      if (csrf) h["X-CSRF-Token"] = csrf;
    }
    return h;
  };

  const requestEpoch = sessionEpoch();
  // `credentials: "include"` sends + receives the httpOnly session cookies.
  const send = () => {
    init.signal.throwIfAborted();
    return fetch(`${API_BASE}${path}`, { ...init, headers: build(), credentials: "include" });
  };
  let res = await send();
  published?.("session");

  // On an expired access token (not a failed step-up proof), rotate once via refresh and retry.
  const isStepUpFailure =
    res.headers?.get?.("X-Fluctara-Auth-Error") === "step_up_failed";
  if (res.status === 401 && auth && !isStepUpFailure) {
    if (
      await tryRefresh(
        path === "/api/v1/auth/logout-all",
        sessionLocked,
        requestEpoch,
        init.signal,
        publishLockedRefresh,
      ) &&
      (path !== "/api/v1/auth/me" || _signingOut === 0)
    ) {
      const retry = () => {
        init.signal.throwIfAborted();
        discardBody(res);
        return send();
      };
      res = sessionLocked ? await retry() : await retryObservedSession(requestEpoch, retry) ?? res;
    }
  }
  return res;
}

/** The backend's acknowledgement that a session was ended. */
export interface SessionEnded {
  /** `logged_out` for this browser session, `logged_out_all` for every session of the account. */
  status: string;
}

/** Queue revocation with session issuance; preserve pending UI state until it completes. */
export async function endSession(everywhere: boolean): Promise<SessionEnded> {
  _signingOut += 1;
  try {
    const result = await request<SessionEnded>(
      everywhere ? "/api/v1/auth/logout-all" : "/api/v1/auth/logout",
      { method: "POST" },
      everywhere,
    );
    return result;
  } finally {
    _signingOut -= 1;
  }
}

/** Fetch a finite authenticated response with cookie rotation, CSRF and a body deadline. */
export async function authenticatedFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return withDeferredResponseDeadline(init.signal, (signal) =>
    requestResponse(path, { ...init, signal }, true));
}

/**
 * Request JSON with the request deadline, under the session lock when the call changes the
 * session. For the API client modules; callers outside them use {@link authenticatedJson}.
 */
export function request<T>(
  path: string,
  init: RequestInit = {},
  auth = false,
  sessionLocked = false,
  published?: PublishSessionTransition,
  publishLockedRefresh?: PublishSessionTransition,
): Promise<T> {
  return withRequestDeadline(init.signal, (signal) => {
    const consume = async (locked: boolean, transition?: PublishSessionTransition): Promise<T> => {
      const res = await requestResponse(
        path, { ...init, signal }, auth, locked, transition, publishLockedRefresh,
      );
      return readJsonResponse<T>(path, res, signal);
    };
    if (changesSession(path, init.method) && !sessionLocked) {
      return withSessionLock((publish) => consume(true, publish));
    }
    return consume(sessionLocked, published);
  });
}

/** A refused request: the server's detail as the message, and the status to decide by. */
export class RefusedRequestError extends Error {
  /** HTTP status of the answer. */
  readonly status: number;

  /** Create the error with the message shown to the caller and the HTTP status of the answer. */
  constructor(message: string, status: number) {
    super(message);
    this.name = "RefusedRequestError";
    this.status = status;
  }
}

/** Whether the server refused because the plan of the account lacks the feature. */
export function planRefused(error: unknown): boolean {
  return error instanceof RefusedRequestError && error.status === 402;
}

/** Parse a JSON response, turning an error status into an error with the server's detail. */
async function readJsonResponse<T>(path: string, res: Response, signal: AbortSignal): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: unknown };
      if (typeof body.detail === "string") detail = body.detail;
      else if (
        typeof body.detail === "object" &&
        body.detail !== null &&
        "message" in body.detail &&
        typeof body.detail.message === "string"
      ) {
        detail = body.detail.message;
      } else if (body.detail) detail = JSON.stringify(body.detail);
    } catch {
      /* non-JSON error body */
    }
    throw new RefusedRequestError(detail, res.status);
  }
  const body = (await res.json()) as T;
  signal.throwIfAborted();
  rememberCsrf(body);
  if (path === "/api/v1/auth/logout" || path === "/api/v1/auth/logout-all") forgetCsrf();
  return body;
}

/** Download an authenticated binary body, restarting the deadline while bytes keep arriving. */
export function requestBlob(path: string): Promise<Blob> {
  return withRequestDeadline(undefined, async (signal, restartDeadline) => {
    const res = await requestResponse(path, { signal }, true);
    if (!res.ok) {
      discardBody(res);
      throw new Error(`Export failed (${res.status})`);
    }
    restartDeadline();
    if (!res.body) return res.blob();
    const progress = new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        if (chunk.byteLength > 0) restartDeadline();
        controller.enqueue(chunk);
      },
    });
    return new Response(res.body.pipeThrough(progress), { headers: res.headers }).blob();
  });
}

/** Request authenticated JSON without adding domain methods to the shared API object. */
export async function authenticatedJson<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  return request<T>(path, init, true);
}

/** Raised when a queued authenticated write is discarded after a session transition. */
export class StaleSessionError extends Error {
  /** Create the error with the message shown to the caller. */
  constructor(message: string) {
    super(message);
    this.name = "StaleSessionError";
  }
}
