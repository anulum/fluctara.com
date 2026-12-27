// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the typed backend client
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  API_REQUEST_TIMEOUT_MS,
  api,
  authenticatedFetch,
  csrfToken,
  isMfaRequired,
  readCookie,
  streamSrc,
} from "./api";
import { API_BASE } from "./config";
import { SESSION_EPOCH_KEY, refreshObservedSession, sameSessionLineage, sessionEpoch, subscribeSessionChanges } from "./session-transition";
import { HANGING_STEP_MS } from "../../config/test/limits";

function clearCookies() {
  for (const c of document.cookie.split(";")) {
    document.cookie = c.split("=")[0].trim() + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  }
}

interface FetchMockResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  blob?: () => Promise<Blob>;
}

function mockFetch(res: Partial<FetchMockResponse> & { status: number }) {
  const full: FetchMockResponse = {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    json: res.json ?? (async () => ({})),
    blob: res.blob ?? (async () => new Blob(["x"])),
  };
  const fn = vi.fn().mockResolvedValue(full);
  global.fetch = fn as unknown as typeof fetch;
  return fn;
}

beforeEach(() => {
  let tail = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: (_name: string, action: () => unknown) => {
      const result = tail.then(action); tail = result.catch(() => undefined); return result;
    },
  } });
  localStorage.clear();
  clearCookies();
});
afterEach(() => { vi.restoreAllMocks(); Reflect.deleteProperty(navigator, "locks"); });

describe("readCookie", () => {
  it("reads a present cookie and returns null for an absent one", () => {
    document.cookie = "fl_csrf=abc123";
    expect(readCookie("fl_csrf")).toBe("abc123");
    expect(readCookie("missing")).toBeNull();
  });
});

describe("api.visualCatalogue", () => {
  const catalogue = {
    schema: "fluctara.visual-gallery.v1",
    implementation_version: "0.2.0",
    figures: [{ id: "chladni", title: "Chladni", category: "artistic", implementation: "chladni", render_path: "server", sale_state: "consent_gated", export_allowed: false, note: "Live only." }],
    schemes: [],
    modulations: [],
    proposed_figures: [],
    qualified_output_available: false,
    qualified_output_reason: "No measured display qualification.",
  };

  it("uses the read-only public route and preserves the sale gate", async () => {
    const fetch = mockFetch({ status: 200, json: async () => catalogue });
    const result = await api.visualCatalogue();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/visual/catalogue"),
      expect.objectContaining({ credentials: "include" }),
    );
    expect(result.figures[0].export_allowed).toBe(false);
  });

  it("refuses a forged export entitlement", async () => {
    mockFetch({ status: 200, json: async () => ({ ...catalogue, figures: [{ ...catalogue.figures[0], export_allowed: true }] }) });
    await expect(api.visualCatalogue()).rejects.toThrow(/sale state/);
  });
});

describe("api consumer output compatibility", () => {
  const observation = {
    observation_id: "obs.1",
    route_fingerprint: "a".repeat(64),
    build_id: "web.test",
    observed_at_ms: 123,
    route_state: "active" as const,
    permission: "granted" as const,
    route_kind: "browser" as const,
    route_kind_authority: "platform_reported" as const,
    sample_rate_hz: 48_000,
    max_channel_count: 2,
    output_latency_s: 0.01,
    platform_family: "linux",
    browser_family: "chrome",
  };

  it("posts privacy-minimised observations and optimistic feedback mutations", async () => {
    const record = mockFetch({ status: 200, json: async () => ({ profile_id: "output.1" }) });
    await api.recordConsumerOutput(observation);
    expect(record).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/capabilities/consumer-output/profiles"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );

    const report = {
      schema_version: "fluctara.consumer-output-feedback.v1" as const,
      idempotency_key: "feedback.create.1",
      profile_id: "output.1",
      profile_revision: 3,
      build_id: "web.test",
      tested_at_ms: 124,
      outcome: "adverse" as const,
      stage: "playback" as const,
      voluntary_consent: true as const,
      summary: "Stopped",
    };
    const correct = mockFetch({ status: 200, json: async () => ({ current_revision: 4 }) });
    await api.correctConsumerOutputFeedback("feedback/1", 3, "correct.4", report);
    const correctionInit = correct.mock.calls[0][1] as RequestInit;
    expect(correct.mock.calls[0][0]).toContain("feedback%2F1/corrections");
    expect(JSON.parse(correctionInit.body as string)).toEqual({
      idempotency_key: "correct.4",
      expected_revision: 3,
      replacement: report,
    });

    const remove = mockFetch({ status: 200, json: async () => ({ deleted: true }) });
    await api.deleteConsumerOutputFeedback("feedback/1", 4, "delete.4");
    const deletionInit = remove.mock.calls[0][1] as RequestInit;
    expect(remove.mock.calls[0][0]).toContain("feedback%2F1");
    expect(deletionInit.method).toBe("DELETE");
    expect(JSON.parse(deletionInit.body as string)).toEqual({
      idempotency_key: "delete.4",
      expected_revision: 4,
    });
  });
});

describe("api session history", () => {
  it("uses the owner-scoped history routes and preserves mutation concurrency fields", async () => {
    const list = mockFetch({
      status: 200,
      json: async () => ({ items: [], next_cursor: null }),
    });
    await api.sessionHistory("opaque cursor", 7);
    expect(list).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/session-history?limit=7&cursor=opaque+cursor"),
      expect.objectContaining({ credentials: "include" }),
    );

    const annotate = mockFetch({ status: 200, json: async () => ({ history_id: "history.1" }) });
    await api.annotateSessionHistory("history/1", 4, {
      idempotency_key: "note.1",
      kind: "note",
      summary: "Observed change",
      observed_at: "2026-08-12T12:00:00Z",
    });
    expect(annotate).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/session-history/history%2F1/annotations?expected_revision=4"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );

    const remove = mockFetch({ status: 200, json: async () => ({ deleted: true }) });
    await api.deleteSessionHistory("history.1", 5, "delete.1");
    const init = remove.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("DELETE");
    expect(JSON.parse(init.body as string)).toEqual({
      idempotency_key: "delete.1",
      expected_revision: 5,
    });
  });

  it("separates reconstruction and comparison endpoints from physical playback", async () => {
    const compare = mockFetch({
      status: 200,
      json: async () => ({ conclusion: "comparison_only_no_causal_inference" }),
    });
    await api.compareSessionHistory("left", "right");
    expect(compare).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/session-history/compare?left=left&right=right"),
      expect.objectContaining({ credentials: "include" }),
    );

    const replay = mockFetch({
      status: 200,
      json: async () => ({ data_label: "reconstructed", execution_started: false }),
    });
    await api.replaySessionHistory("history.1");
    expect(replay).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/session-history/history.1/replay"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });
});

describe("api.login / register", () => {
  it("posts credentials and returns the auth payload", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ token: "t", user: { id: "1", email: "a@b.c", display_name: "A" } }),
    });
    const res = await api.login("a@b.c", "pw");
    expect(isMfaRequired(res)).toBe(false);
    if (!isMfaRequired(res)) expect(res.token).toBe("t");
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/login"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("returns the MFA challenge when a second factor is required", async () => {
    mockFetch({ status: 200, json: async () => ({ mfa_required: true }) });
    const res = await api.login("a@b.c", "pw");
    expect(isMfaRequired(res)).toBe(true);
  });

  it("registers a new account", async () => {
    mockFetch({
      status: 201,
      json: async () => ({
        verification_required: true,
        user: { id: "2", email: "r@b.c", display_name: "R" },
      }),
    });
    const res = await api.register("r@b.c", "password", "R");
    expect(res.verification_required).toBe(true);
    expect(res.user.display_name).toBe("R");
  });

  it("requests email verification and resend", async () => {
    const verify = mockFetch({ status: 200, json: async () => ({ email_verified: true }) });
    const verified = await api.verifyEmail("r@b.c", "verification-token-value");
    expect(verified.email_verified).toBe(true);
    expect(verify).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/email/verify"),
      expect.objectContaining({ method: "POST" }),
    );

    const resend = mockFetch({
      status: 202,
      json: async () => ({ status: "verification_if_needed" }),
    });
    const resent = await api.resendVerification("r@b.c");
    expect(resent.status).toBe("verification_if_needed");
    expect(resend).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/email/resend-verification"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("requests and confirms a verified email change through authenticated endpoints", async () => {
    const requestChange = mockFetch({
      status: 202,
      json: async () => ({ status: "confirmation_if_available" }),
    });
    expect((await api.requestEmailChange("new@b.c", "password")).status)
      .toBe("confirmation_if_available");
    expect(requestChange).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/email/change/request"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    expect(JSON.parse((requestChange.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      new_email: "new@b.c",
      password: "password",
    });

    const confirmChange = mockFetch({
      status: 200,
      json: async () => ({ email_changed: true, grant_suspended: true, operator_suspended: true }),
    });
    expect((await api.confirmEmailChange("new@b.c", "proof-token")).email_changed).toBe(true);
    expect(confirmChange).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/email/change/confirm"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("requests and confirms password reset through the account recovery endpoints", async () => {
    const requestReset = mockFetch({ status: 202, json: async () => ({ status: "reset_if_needed" }) });
    const requested = await api.requestPasswordReset("r@b.c");
    expect(requested.status).toBe("reset_if_needed");
    expect(requestReset).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/password-reset/request"),
      expect.objectContaining({ method: "POST" }),
    );

    const confirmReset = mockFetch({ status: 200, json: async () => ({ password_reset: true }) });
    const confirmed = await api.confirmPasswordReset("r@b.c", "reset-token-value", "newsecret1");
    expect(confirmed.password_reset).toBe(true);
    expect(confirmReset).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/password-reset/confirm"),
      expect.objectContaining({ method: "POST" }),
    );
    const init = confirmReset.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({
      email: "r@b.c",
      token: "reset-token-value",
      password: "newsecret1",
    });
  });
});

describe("api mail preferences", () => {
  it("reads and updates optional mail preferences through the mail API", async () => {
    const read = mockFetch({
      status: 200,
      json: async () => ({
        user_id: "u1",
        security_enabled: true,
        account_enabled: true,
        billing_enabled: true,
        product_notice_enabled: true,
        digest_enabled: false,
        research_enabled: false,
        marketing_enabled: false,
        preferred_locale: "en",
        updated_at: null,
        consents: { digest: false, research: false, marketing: false },
      }),
    });

    const prefs = await api.getMailPreferences();

    expect(prefs.security_enabled).toBe(true);
    expect(read).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/mail/preferences"),
      expect.objectContaining({ credentials: "include" }),
    );

    const update = mockFetch({
      status: 200,
      json: async () => ({
        user_id: "u1",
        security_enabled: true,
        account_enabled: true,
        billing_enabled: true,
        product_notice_enabled: true,
        digest_enabled: true,
        research_enabled: false,
        marketing_enabled: true,
        preferred_locale: "sk",
        updated_at: "2026-06-27T20:00:00Z",
        consents: { digest: true, research: false, marketing: true },
      }),
    });

    const saved = await api.updateMailPreferences({
      digest_enabled: true,
      marketing_enabled: true,
      preferred_locale: "sk",
    });

    expect(saved.consents.marketing).toBe(true);
    expect(update).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/mail/preferences"),
      expect.objectContaining({ method: "PATCH", credentials: "include" }),
    );
    const init = update.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(init.body as string)).toEqual({
      digest_enabled: true,
      marketing_enabled: true,
      preferred_locale: "sk",
    });
  });

  it("withdraws optional mail consent and confirms public unsubscribe tokens", async () => {
    const unsubscribe = mockFetch({
      status: 200,
      json: async () => ({
        unsubscribed: true,
        purpose: "marketing",
        preferences: {
          user_id: "u1",
          security_enabled: true,
          account_enabled: true,
          billing_enabled: true,
          product_notice_enabled: true,
          digest_enabled: false,
          research_enabled: false,
          marketing_enabled: false,
          preferred_locale: "en",
          updated_at: "2026-06-27T20:00:00Z",
          consents: { digest: false, research: false, marketing: false },
        },
      }),
    });

    const result = await api.unsubscribeMail("marketing");

    expect(result.unsubscribed).toBe(true);
    expect(unsubscribe).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/mail/unsubscribe"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    const unsubscribeInit = unsubscribe.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(unsubscribeInit.body as string)).toEqual({ purpose: "marketing" });

    const confirm = mockFetch({
      status: 200,
      json: async () => ({ unsubscribed: true, purpose: "digest" }),
    });

    const confirmed = await api.confirmPublicMailUnsubscribe("public-token-value");

    expect(confirmed).toEqual({ unsubscribed: true, purpose: "digest" });
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/mail/unsubscribe/confirm"),
      expect.objectContaining({ method: "POST" }),
    );
    const confirmInit = confirm.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(confirmInit.body as string)).toEqual({ token: "public-token-value" });
  });
});

describe("authorised requests", () => {
  it("sends the session cookies (credentials: include), never a bearer header", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ protocols: [], total: 0 }) });
    await api.protocols();
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/protocols/templates"),
      expect.objectContaining({ credentials: "include" }),
    );
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("echoes the CSRF cookie in X-CSRF-Token on a mutating request", async () => {
    document.cookie = "fl_csrf=tok42";
    const fn = mockFetch({ status: 200, json: async () => ({ preset_id: "p", name: "X" }) });
    await api.createPreset({
      name: "X",
      beat_frequency: 10,
      carrier_frequency: 200,
      duration_min: 5,
    });
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("tok42");
  });

  it("echoes the login CSRF token when the API cookie is not readable cross-subdomain", async () => {
    let call = 0;
    const fn = vi.fn().mockImplementation((url: string) => {
      call += 1;
      if (String(url).includes("/api/v1/auth/login")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            token: "t",
            csrf: "login-csrf",
            user: { id: "1", email: "a@b.c", display_name: "A" },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({
          token: "stream",
          url: "/api/v1/stream/audio?token=stream",
          expires_in: 21600,
          content_type: "audio/wav",
        }),
      });
    });
    global.fetch = fn as unknown as typeof fetch;

    await api.login("a@b.c", "pw");
    await api.getStreamToken("deep_sleep_induction", 300);

    expect(call).toBe(2);
    const init = fn.mock.calls[1][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("login-csrf");
  });

  it("does not send a CSRF header on a GET", async () => {
    document.cookie = "fl_csrf=tok42";
    const fn = mockFetch({ status: 200, json: async () => ({ protocols: [], total: 0 }) });
    await api.protocols();
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBeUndefined();
  });

  it("fails a stalled request at the bounded client deadline", async () => {
    vi.useFakeTimers();
    global.fetch = vi.fn().mockImplementation((_url, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    ) as unknown as typeof fetch;
    try {
      const pending = api.protocols();
      const rejection = expect(pending).rejects.toThrow("Request timed out. Please try again.");
      await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
      await rejection;
    } finally {
      vi.useRealTimers();
    }
  });

  it("preserves caller cancellation without misreporting a timeout", async () => {
    const caller = new AbortController();
    global.fetch = vi.fn().mockImplementation((_url, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    ) as unknown as typeof fetch;
    const pending = api.getStreamToken("focus", 300, undefined, caller.signal);
    caller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
  });

  it("rotates once via /auth/refresh and retries on a 401", async () => {
    let call = 0;
    global.fetch = vi.fn().mockImplementation((url: string) => {
      call += 1;
      if (call === 1)
        return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
      if (String(url).includes("/auth/refresh"))
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ token: "x" }) });
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ protocols: [], total: 0 }),
      });
    }) as unknown as typeof fetch;
    const res = await api.protocols();
    expect(res.total).toBe(0);
    expect(call).toBe(3); // original 401 → refresh → retry
  });

  it.each(["me", "mfaStatus", "logoutAll"] as const)("refreshes an expired cookie on authenticated %s and retries once", async (operation) => {
    let calls = 0;
    global.fetch = vi.fn().mockImplementation(async (url: string) => {
      calls += 1;
      if (String(url).endsWith("/auth/refresh")) return { ok: true, status: 200, json: async () => ({ csrf: "fresh" }) };
      return { ok: calls > 1, status: calls > 1 ? 200 : 401, json: async () => ({ id: "owner", enabled: true }) };
    });
    await api[operation]();
    expect(calls).toBe(3);
    expect(csrfToken()).toBe(operation === "logoutAll" ? null : "fresh");
  });

  it("does not loop when an authenticated account read still fails after refresh", async () => {
    global.fetch = vi.fn().mockImplementation(async (url: string) => String(url).endsWith("/auth/refresh")
      ? { ok: true, status: 200, json: async () => ({ csrf: "fresh" }) }
      : { ok: false, status: 401, json: async () => ({ detail: "Not authenticated" }) });
    await expect(api.me()).rejects.toThrow("Not authenticated");
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it("uses the rotated CSRF token when retrying after refresh", async () => {
    localStorage.setItem("fluctara_csrf", "stale");
    let call = 0;
    const fn = vi.fn().mockImplementation((url: string) => {
      call += 1;
      if (call === 1)
        return Promise.resolve({ ok: false, status: 401, json: async () => ({}) });
      if (String(url).includes("/auth/refresh"))
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ token: "x", csrf: "rotated" }),
        });
      return Promise.resolve({
        ok: true,
        status: 200,
        json: async () => ({ preset_id: "p", name: "X" }),
      });
    });
    global.fetch = fn as unknown as typeof fetch;

    await api.createPreset({
      name: "X",
      beat_frequency: 10,
      carrier_frequency: 200,
      duration_min: 5,
    });

    const retry = fn.mock.calls[2][1] as RequestInit;
    expect((retry.headers as Record<string, string>)["X-CSRF-Token"]).toBe("rotated");
  });

  it("keeps no CSRF copy in storage while the cookie is readable", async () => {
    // Same origin: the cookie is first-party and readable, so the token never enters storage —
    // and a copy an earlier cross-origin build left behind is dropped on the next rotation.
    localStorage.setItem("fluctara_csrf", "left-behind");
    document.cookie = "fl_csrf=cookie-token";
    global.fetch = vi.fn().mockImplementation(async () => ({
      ok: true,
      status: 200,
      json: async () => ({ csrf: "rotated-by-server" }),
    })) as unknown as typeof fetch;

    await api.me();

    expect(localStorage.getItem("fluctara_csrf")).toBeNull();
    const init = (global.fetch as unknown as ReturnType<typeof vi.fn>).mock
      .calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string> | undefined)?.["X-CSRF-Token"]).toBeUndefined();
  });

  it("revokes all refresh sessions for the current account", async () => {
    document.cookie = "fl_csrf=tok42";
    const fn = mockFetch({ status: 200, json: async () => ({ status: "logged_out_all" }) });
    const res = await api.logoutAll();
    expect(res.status).toBe("logged_out_all");
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/logout-all"),
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("tok42");
  });
});

describe("error handling", () => {
  it("throws the string detail from the backend", async () => {
    mockFetch({ status: 401, json: async () => ({ detail: "Invalid credentials" }) });
    await expect(api.login("x", "y")).rejects.toThrow("Invalid credentials");
  });

  it("stringifies a structured detail", async () => {
    mockFetch({ status: 422, json: async () => ({ detail: [{ msg: "bad" }] }) });
    await expect(api.login("x", "y")).rejects.toThrow(/msg/);
  });

  // The backend's constraint compiler refuses with 422 {detail: {code, message}}
  // (api/v1/personal_constraint_compiler.py); the person sees the message, not the JSON.
  const REFUSED_COMPILE = {
    programme_id: "programme.focus",
    programme_version: "1.0.0",
    expected_profile_revision: 2,
    context_revision: 3,
    device_id: "device.audio.1",
    compile_at: "2026-08-11T12:00:00Z",
    user_stop_active: false,
    contraindication_refs: [],
    candidate_ids: ["candidate.audio"],
  };
  const NO_SAFE_CANDIDATE =
    "no candidate satisfied the current personal, runtime, and safety constraints";

  it("throws the message of a coded detail object", async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail: { code: "no_safe_candidate", message: NO_SAFE_CANDIDATE } }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;
    await expect(api.compileRegisteredConstraints(REFUSED_COMPILE)).rejects.toHaveProperty(
      "message",
      NO_SAFE_CANDIDATE,
    );
  });

  it("stringifies a detail object whose message is not text", async () => {
    const detail = { code: "no_safe_candidate", message: 422 };
    global.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ detail }), {
        status: 422,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;
    await expect(api.compileRegisteredConstraints(REFUSED_COMPILE)).rejects.toHaveProperty(
      "message",
      JSON.stringify(detail),
    );
  });

  it("falls back to a generic message when the body is not JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("no json");
      },
    }) as unknown as typeof fetch;
    await expect(api.protocols()).rejects.toThrow("The server cannot answer at the moment.");
  });
});

describe("api.getStreamToken", () => {
  it("posts protocol id + duration and returns the signed url", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({
        token: "t",
        url: "/api/v1/stream/audio?token=t",
        expires_in: 21600,
        content_type: "audio/wav",
      }),
    });
    const res = await api.getStreamToken("deep_sleep_induction", 300);
    expect(res.url).toBe("/api/v1/stream/audio?token=t");
    expect(res.expires_in).toBe(21600);
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/stream/tokens"),
      expect.objectContaining({ method: "POST" }),
    );
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
    expect(JSON.parse(init.body as string)).toMatchObject({
      protocol_id: "deep_sleep_induction",
      duration_s: 300,
    });
  });

  it("includes the requested audio quality in the body", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ token: "t", url: "/u", expires_in: 1, content_type: "audio/wav" }),
    });
    const controller = new AbortController();
    await api.getStreamToken(
      "x",
      60,
      { sample_rate: 96000, bit_depth: 24 },
      controller.signal,
    );
    const init = fn.mock.calls[0][1] as RequestInit;
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(init.signal?.aborted).toBe(false);
    expect(JSON.parse(init.body as string)).toMatchObject({
      protocol_id: "x",
      duration_s: 60,
      sample_rate: 96000,
      bit_depth: 24,
    });
  });

  it("throws the backend detail when the token is refused", async () => {
    mockFetch({ status: 401, json: async () => ({ detail: "Invalid or expired token" }) });
    await expect(api.getStreamToken("x", 60)).rejects.toThrow("Invalid or expired token");
  });
});

describe("api presets", () => {
  it("lists presets, sending the session cookies", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ presets: [] }) });
    const res = await api.listPresets();
    expect(res.presets).toEqual([]);
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/presets/"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("posts a new preset", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ preset_id: "p1", name: "Focus" }) });
    const res = await api.createPreset({
      name: "Focus",
      beat_frequency: 14,
      carrier_frequency: 440,
      duration_min: 20,
      category: "focus",
    });
    expect(res.preset_id).toBe("p1");
    const [, init] = fn.mock.calls[0];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toMatchObject({ name: "Focus", beat_frequency: 14 });
  });

  it("deletes a preset by id", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ status: "deleted" }) });
    const res = await api.deletePreset("p1");
    expect(res.status).toBe("deleted");
    const [url, init] = fn.mock.calls[0];
    expect(url).toContain("/api/v1/presets/p1");
    expect(init.method).toBe("DELETE");
  });
});

describe("api onboarding", () => {
  it("fetches the three catalogues", async () => {
    const g = mockFetch({ status: 200, json: async () => ({ goals: { sleep: "sleep_induction" } }) });
    expect((await api.onboardingGoals()).goals.sleep).toBe("sleep_induction");
    expect(g.mock.calls[0][0]).toContain("/api/v1/onboarding/goals");

    const l = mockFetch({ status: 200, json: async () => ({ levels: ["beginner"] }) });
    expect((await api.onboardingExperienceLevels()).levels).toEqual(["beginner"]);
    expect(l.mock.calls[0][0]).toContain("/api/v1/onboarding/experience-levels");

    const c = mockFetch({ status: 200, json: async () => ({ contraindications: ["epilepsy"] }) });
    expect((await api.onboardingContraindications()).contraindications).toEqual(["epilepsy"]);
    expect(c.mock.calls[0][0]).toContain("/api/v1/onboarding/contraindications");
  });

  it("posts the onboarding answers and returns the recommendation", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({
        completed: true,
        recommended_preset: "deep_relaxation",
        warnings: [],
        profile: {},
      }),
    });
    const res = await api.submitOnboarding({
      goals: ["relaxation"],
      experience: "beginner",
      contraindications: [],
      uses_headphones: true,
      accepts_terms: true,
      age: 30,
    });
    expect(res.recommended_preset).toBe("deep_relaxation");
    const [url, init] = fn.mock.calls[0];
    expect(url).toContain("/api/v1/onboarding/process");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toMatchObject({ goals: ["relaxation"], accepts_terms: true });
  });
});

describe("api devices", () => {
  it("reads the catalogue, status and latest data", async () => {
    const cat = mockFetch({ status: 200, json: async () => ({ devices: [] }) });
    await api.deviceCatalog();
    expect(cat.mock.calls[0][0]).toContain("/api/v1/devices/catalog");

    const st = mockFetch({ status: 200, json: async () => ({ connections: {} }) });
    await api.deviceStatus();
    expect(st.mock.calls[0][0]).toContain("/api/v1/devices/status");

    const dt = mockFetch({ status: 200, json: async () => ({ timestamp: null, eeg_channels: null }) });
    await api.deviceData();
    expect(dt.mock.calls[0][0]).toContain("/api/v1/devices/data");
  });

  it("connects and disconnects a device", async () => {
    const con = mockFetch({
      status: 200,
      json: async () => ({ device_id: "abc", device_type: "synthetic_eeg", status: "connected" }),
    });
    const res = await api.connectDevice({ device_type: "synthetic_eeg", eeg_frequency_hz: 10 });
    expect(res.device_id).toBe("abc");
    expect(con.mock.calls[0][0]).toContain("/api/v1/devices/connect");
    expect(JSON.parse(con.mock.calls[0][1].body)).toMatchObject({ device_type: "synthetic_eeg" });

    const dis = mockFetch({ status: 200, json: async () => ({ status: "disconnected" }) });
    await api.disconnectDevice("abc");
    expect(dis.mock.calls[0][0]).toContain("/api/v1/devices/disconnect");
    expect(JSON.parse(dis.mock.calls[0][1].body)).toEqual({ device_id: "abc" });
  });
});

describe("api billing", () => {
  it("reads tiers, mode, subscription and invoices", async () => {
    const t = mockFetch({ status: 200, json: async () => ({ tiers: [] }) });
    await api.membershipTiers();
    expect(t.mock.calls[0][0]).toContain("/api/v1/membership/tiers");

    const m = mockFetch({ status: 200, json: async () => ({ live: false, mode: "demo" }) });
    expect((await api.billingMode()).mode).toBe("demo");
    expect(m.mock.calls[0][0]).toContain("/api/v1/billing/mode");

    const s = mockFetch({ status: 200, json: async () => ({ tier: "FREE", status: "none" }) });
    await api.billingSubscription();
    expect(s.mock.calls[0][0]).toContain("/api/v1/billing/subscription");

    const inv = mockFetch({ status: 200, json: async () => ({ invoices: [] }) });
    await api.billingInvoices();
    expect(inv.mock.calls[0][0]).toContain("/api/v1/billing/invoices");
  });

  it("opens, completes and cancels a checkout", async () => {
    const co = mockFetch({
      status: 200,
      json: async () => ({ session_id: "s1", url: "/x", amount_cents: 999, tier: "PREMIUM", interval: "monthly" }),
    });
    const res = await api.createCheckout("PREMIUM", "yearly");
    expect(res.session_id).toBe("s1");
    expect(co.mock.calls[0][0]).toContain("/api/v1/billing/checkout/session");
    expect(JSON.parse(co.mock.calls[0][1].body)).toEqual({ tier: "PREMIUM", interval: "yearly" });

    const cmp = mockFetch({ status: 200, json: async () => ({ tier: "PREMIUM", status: "active" }) });
    await api.completeCheckout("s1");
    expect(cmp.mock.calls[0][0]).toContain("/api/v1/billing/checkout/complete/s1");
    expect(cmp.mock.calls[0][1].method).toBe("POST");

    const can = mockFetch({ status: 200, json: async () => ({ tier: "FREE", status: "canceled" }) });
    await api.cancelSubscription();
    expect(can.mock.calls[0][0]).toContain("/api/v1/billing/subscription/cancel");
  });
});

describe("api gamification", () => {
  it("reads progress, levels and the leaderboard", async () => {
    const p = mockFetch({ status: 200, json: async () => ({ user_id: "u", xp: 0, level: 1 }) });
    await api.gamificationProgress();
    expect(p.mock.calls[0][0]).toContain("/api/v1/gamification/progress");

    const l = mockFetch({ status: 200, json: async () => ({ levels: [] }) });
    await api.gamificationLevels();
    expect(l.mock.calls[0][0]).toContain("/api/v1/gamification/levels");

    const lb = mockFetch({ status: 200, json: async () => ({ leaderboard: [], total: 0, you: null }) });
    await api.gamificationLeaderboard(5);
    expect(lb.mock.calls[0][0]).toContain("/api/v1/gamification/leaderboard/global?limit=5");
  });

  it("reads, joins and leaves leaderboard participation", async () => {
    const path = "/api/v1/gamification/leaderboard/participation";
    const state = { participating: true, display_name: "River", joined_at: "t" };

    const read = mockFetch({ status: 200, json: async () => state });
    await api.leaderboardParticipation();
    expect(read.mock.calls[0][0]).toContain(path);

    const join = mockFetch({ status: 200, json: async () => state });
    await api.joinLeaderboard("River");
    expect(join.mock.calls[0][0]).toContain(path);
    expect(join.mock.calls[0][1].method).toBe("PUT");
    expect(JSON.parse(join.mock.calls[0][1].body)).toEqual({ display_name: "River" });

    const leave = mockFetch({ status: 200, json: async () => ({ ...state, participating: false }) });
    await api.leaveLeaderboard();
    expect(leave.mock.calls[0][0]).toContain(path);
    expect(leave.mock.calls[0][1].method).toBe("DELETE");
  });

  it("requests a session award by history id, encoded in the path", async () => {
    const award = mockFetch({ status: 200, json: async () => ({ new_seconds: 0, xp: 0 }) });
    await api.awardSession("history/1");
    expect(award.mock.calls[0][0]).toContain("/api/v1/gamification/sessions/history%2F1/award");
    expect(award.mock.calls[0][1].method).toBe("POST");
  });
});

describe("api therapy", () => {
  it("reads exercises, categories and assessments", async () => {
    const e = mockFetch({ status: 200, json: async () => ({ exercises: [] }) });
    await api.therapyExercises();
    expect(e.mock.calls[0][0]).toContain("/api/v1/therapy/exercises");

    const c = mockFetch({ status: 200, json: async () => ({ categories: [] }) });
    await api.therapyCategories();
    expect(c.mock.calls[0][0]).toContain("/api/v1/therapy/exercises/categories");

    const a = mockFetch({ status: 200, json: async () => ({ measures: [] }) });
    await api.therapyAssessments();
    expect(a.mock.calls[0][0]).toContain("/api/v1/therapy/assessments");

    const crisis = mockFetch({ status: 200, json: async () => ({ helplines: [], emergency: [] }) });
    await api.therapyCrisisResources();
    expect(crisis.mock.calls[0][0]).toContain("/api/v1/therapy/crisis-resources");
  });
});

describe("api breathe", () => {
  it("reads the breathing pattern catalogue", async () => {
    const p = mockFetch({ status: 200, json: async () => ({ patterns: {} }) });
    await api.breathPatterns();
    expect(p.mock.calls[0][0]).toContain("/api/v2/breath-pacer/patterns");
  });
});

describe("api protocol generator", () => {
  it("reads goals and generates a blueprint", async () => {
    const g = mockFetch({ status: 200, json: async () => ({ goals: [] }) });
    await api.protocolGoals();
    expect(g.mock.calls[0][0]).toContain("/api/v1/protocolgen/goals");

    const b = mockFetch({
      status: 200,
      json: async () => ({ blueprint_id: "b", goal: "relaxation", status: "ready", stages: [] }),
    });
    await api.generateBlueprint("relaxation", 1200);
    expect(b.mock.calls[0][0]).toContain("/api/v1/protocolgen/blueprints");
    expect(JSON.parse(b.mock.calls[0][1].body)).toEqual({
      goal: "relaxation",
      duration_seconds: 1200,
    });
  });
});

describe("api preferences", () => {
  it("reads languages and reads/writes the preference profile", async () => {
    const l = mockFetch({ status: 200, json: async () => ({ languages: [] }) });
    await api.i18nLanguages();
    expect(l.mock.calls[0][0]).toContain("/api/v1/i18n/languages");

    const g = mockFetch({ status: 200, json: async () => ({ settings: {} }) });
    await api.getPreferenceProfile();
    expect(g.mock.calls[0][0]).toContain("/api/v1/i18n/profiles");

    const s = mockFetch({ status: 200, json: async () => ({ settings: { language: "sk" } }) });
    await api.setPreferenceProfile({ language: "sk" });
    expect(s.mock.calls[0][0]).toContain("/api/v1/i18n/profiles");
    expect(JSON.parse(s.mock.calls[0][1].body)).toEqual({ settings: { language: "sk" } });
  });
});

describe("api mood", () => {
  it("logs an entry and reads entries + summary", async () => {
    const log = mockFetch({
      status: 200,
      json: async () => ({ id: "m1", score: 7, energy: 6, anxiety: 3, sleep_hours: 7.5, timestamp: "t" }),
    });
    await api.logMood({ score: 7, energy: 6, anxiety: 3, sleep_hours: 7.5 });
    expect(log.mock.calls[0][0]).toContain("/api/v1/therapy/mood/entry");
    expect(JSON.parse(log.mock.calls[0][1].body)).toMatchObject({ score: 7, sleep_hours: 7.5 });

    const e = mockFetch({ status: 200, json: async () => ({ entries: [] }) });
    await api.moodEntries(10);
    expect(e.mock.calls[0][0]).toContain("/api/v1/therapy/mood/entries?limit=10");

    const s = mockFetch({ status: 200, json: async () => ({ period_days: 7, entries: 0 }) });
    await api.moodSummary(7);
    expect(s.mock.calls[0][0]).toContain("/api/v1/therapy/mood/summary?days=7");
  });
});

describe("api space weather", () => {
  it("reads the current conditions", async () => {
    const c = mockFetch({ status: 200, json: async () => ({ geomagnetic_activity: "quiet" }) });
    await api.spaceWeatherCurrent();
    expect(c.mock.calls[0][0]).toContain("/api/v1/spaceweather/current");
  });
});

describe("api gamma", () => {
  it("reads the GENUS protocol and its test battery", async () => {
    const p = mockFetch({ status: 200, json: async () => ({ id: "genus_40hz" }) });
    await api.genusProtocol();
    expect(p.mock.calls[0][0]).toContain("/api/v1/genus/protocol");

    const t = mockFetch({ status: 200, json: async () => ({ tests: [] }) });
    await api.genusTests();
    expect(t.mock.calls[0][0]).toContain("/api/v1/genus/tests");
  });
});

describe("api evs", () => {
  it("starts a demonstration with the target only, cookie-authenticated", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ source: "synthetic", target_hz: 40, baseline: null, status: "running" }) });
    await api.evsDemoStart(40);
    expect(fn.mock.calls[0][0]).toContain("/api/v1/evs/demo/start");
    const init = fn.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ target_hz: 40 });
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("steps the demonstration with the frequency and step only and returns the snapshot", async () => {
    const snap = { evs_score: 72.5, is_verified: true };
    const fn = mockFetch({ status: 200, json: async () => ({ source: "synthetic", snapshot: snap }) });
    const res = await api.evsDemoStep(10, 3);
    expect(fn.mock.calls[0][0]).toContain("/api/v1/evs/demo/step");
    expect(JSON.parse((fn.mock.calls[0][1] as RequestInit).body as string)).toEqual({ actual_hz: 10, step: 3 });
    expect(res.snapshot?.evs_score).toBe(72.5);
  });

  it("stops the demonstration and builds the history query", async () => {
    const stop = mockFetch({ status: 200, json: async () => ({ source: "synthetic", summary: { verification_grade: "A" } }) });
    const s = await api.evsDemoStop();
    expect(stop.mock.calls[0][0]).toContain("/api/v1/evs/demo/stop");
    expect(s.summary.verification_grade).toBe("A");

    const hist = mockFetch({ status: 200, json: async () => ({ history: [], count: 0 }) });
    await api.evsHistory(25);
    expect(hist.mock.calls[0][0]).toContain("/api/v1/evs/history?n=25");
  });
});

describe("api biometrics", () => {
  it("sends only the generator settings to the demonstration step", async () => {
    const answer = { source: "synthetic", rr_ms: 1012, buffer_len: 1, hrv: null, band_powers: { delta: 0, theta: 0, alpha: 1, beta: 0, gamma: 0, dominant: "Alpha" }, peak_hz: 10, has_artifact: false };
    const fn = mockFetch({ status: 200, json: async () => answer });
    const settings = { coherence: 0.8, step: 1, brain_hz: 10, restart: true };
    const res = await api.bioDemoStep(settings);
    expect(fn.mock.calls[0][0]).toContain("/api/v1/biometrics/demo/step");
    expect((fn.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((fn.mock.calls[0][1] as RequestInit).body as string)).toEqual(settings);
    expect(res.source).toBe("synthetic");
    expect(res.hrv).toBeNull();
  });
});

describe("api theta-gamma", () => {
  it("sends only the frequencies and coupling to the demo PAC and returns the measurement", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({
        modulation_index: 0.2,
        preferred_phase: 0,
        coupling_strength: 1,
        theta_power: 1,
        gamma_power: 0.3,
      }),
    });
    const res = await api.measureDemoPac(6, 40, 0.7);
    expect(fn.mock.calls[0][0]).toContain("/api/v1/protocols/theta-gamma/demo/pac");
    expect(JSON.parse((fn.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      theta_hz: 6,
      gamma_hz: 40,
      coupling: 0.7,
    });
    expect(res.coupling_strength).toBe(1);
  });

  it("reads the coupling-mode catalogue", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ modes: { attention: { theta_hz: 7, gamma_hz: 40 } } }),
    });
    const res = await api.thetaGammaModes();
    expect(fn.mock.calls[0][0]).toContain("/api/v1/protocols/theta-gamma/modes");
    expect(res.modes.attention.theta_hz).toBe(7);
  });
});

describe("cosmic catalogue", () => {
  it("requests the unfiltered catalogue with no query string", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ count: 0, bodies: [], disclaimer: "x" }) });
    await api.cosmicBodies();
    const url = String(fn.mock.calls[0][0]);
    expect(url).toContain("/api/v1/cosmic/catalogue/bodies");
    expect(url).not.toContain("?");
  });

  it("encodes body type and scale filters into the query string", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ count: 0, bodies: [], disclaimer: "x" }) });
    await api.cosmicBodies("galaxy", "local_group");
    const url = String(fn.mock.calls[0][0]);
    expect(url).toContain("body_type=galaxy");
    expect(url).toContain("scale=local_group");
  });

  it("fetches a single body by key, URL-encoded", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ key: "sirius", name: "Sirius" }) });
    await api.cosmicBody("sirius");
    expect(String(fn.mock.calls[0][0])).toContain("/api/v1/cosmic/catalogue/body/sirius");
  });

  it("reads the zodiac, metronome, statistics and galactic position", async () => {
    const zodiac = mockFetch({ status: 200, json: async () => ({ positions: {}, disclaimer: "x" }) });
    await api.cosmicZodiac();
    expect(String(zodiac.mock.calls[0][0])).toContain("/api/v1/cosmic/catalogue/zodiac");

    const metronome = mockFetch({ status: 200, json: async () => ({ frequencies: [30.23] }) });
    const m = await api.cosmicMetronome();
    expect(String(metronome.mock.calls[0][0])).toContain("/api/v1/cosmic/catalogue/metronome");
    expect(m.frequencies).toEqual([30.23]);

    const stats = mockFetch({ status: 200, json: async () => ({ total_bodies: 44 }) });
    const s = await api.cosmicStatistics();
    expect(String(stats.mock.calls[0][0])).toContain("/api/v1/cosmic/catalogue/statistics");
    expect(s.total_bodies).toBe(44);

    const galactic = mockFetch({ status: 200, json: async () => ({ spiral_arm: "Orion" }) });
    const g = await api.cosmicGalacticPosition();
    expect(String(galactic.mock.calls[0][0])).toContain("/api/v1/cosmic/catalogue/galactic-position");
    expect(g.spiral_arm).toBe("Orion");
  });
});

describe("privacy authority client", () => {
  it("reads the live registry and authenticated decisions", async () => {
    const registry = mockFetch({
      status: 200,
      json: async () => ({ purpose_registry_version: "2026-07-30.1", purposes: [] }),
    });
    expect((await api.privacyRegistry()).purpose_registry_version).toBe("2026-07-30.1");
    expect(String(registry.mock.calls[0][0])).toContain("/api/v1/privacy/registry");

    const decisions = mockFetch({ status: 200, json: async () => [] });
    expect(await api.privacyConsents()).toEqual([]);
    expect(String(decisions.mock.calls[0][0])).toContain("/api/v1/privacy/consent");
  });

  it("checks biometric collection without sending journal values", async () => {
    const check = mockFetch({ status: 200, json: async () => ({ allowed: false }) });
    expect(await api.checkBiometricCollection()).toEqual({ allowed: false });
    const [url, init] = check.mock.calls[0];
    expect(String(url)).toContain("/api/v1/privacy/processing/check");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ purpose: "PUR-BIOMETRIC", action: "collect" });
  });

  it("records contextual choices and calls the withdrawal route", async () => {
    const record = mockFetch({
      status: 200,
      json: async () => ({ purpose_id: "PUR-DEVICE", state: "granted" }),
    });
    await api.recordPrivacyConsent({
      purpose: "PUR-DEVICE",
      granted: true,
      notice_version: "2026-07-30.1",
      policy_region: "ch",
      duration_days: 365,
    });
    expect(String(record.mock.calls[0][0])).toContain("/api/v1/privacy/consent");
    expect(JSON.parse((record.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      purpose: "PUR-DEVICE",
      granted: true,
      notice_version: "2026-07-30.1",
      policy_region: "ch",
      duration_days: 365,
    });

    const withdraw = mockFetch({ status: 200, json: async () => ({ withdrawn: true }) });
    expect((await api.withdrawPrivacyConsent("PUR-DEVICE")).withdrawn).toBe(true);
    expect(String(withdraw.mock.calls[0][0])).toContain(
      "/api/v1/privacy/consent/withdraw/PUR-DEVICE",
    );
    expect(withdraw.mock.calls[0][1]).toEqual(
      expect.objectContaining({ method: "POST", credentials: "include" }),
    );
  });

  it("announces a withdrawal to every tab once the server has recorded it", async () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      "BroadcastChannel",
      class {
        postMessage(message: unknown) {
          posted.push(message);
        }
        close() {}
      },
    );
    try {
      mockFetch({ status: 400, json: async () => ({ detail: "refused" }) });
      await expect(api.withdrawPrivacyConsent("PUR-BIOMETRIC")).rejects.toThrow();
      expect(posted).toEqual([]);

      mockFetch({ status: 200, json: async () => ({ withdrawn: true }) });
      await api.withdrawPrivacyConsent("PUR-BIOMETRIC");
      expect(posted).toEqual(["PUR-BIOMETRIC"]);

      mockFetch({ status: 200, json: async () => ({ purpose_id: "PUR-BIOMETRIC", state: "withdrawn" }) });
      await api.recordPrivacyConsent({
        purpose: "PUR-BIOMETRIC",
        granted: false,
        notice_version: "2026-07-30.1",
        policy_region: "ch",
      });
      expect(posted).toEqual(["PUR-BIOMETRIC", "PUR-BIOMETRIC"]);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("uses the owner sovereignty routes for inspection, correction, deletion, export, and erasure", async () => {
    const inspect = mockFetch({
      status: 200,
      json: async () => ({ schema_version: "fluctara.user-sovereignty.v1" }),
    });
    expect((await api.privacySovereignty()).schema_version).toBe("fluctara.user-sovereignty.v1");
    expect(String(inspect.mock.calls[0][0])).toContain("/api/v1/privacy/sovereignty");

    const correction = mockFetch({ status: 201, json: async () => ({ revision: 2 }) });
    await api.appendBodyProfileRevision({
      idempotency_key: "correction-1",
      expected_revision: 1,
      schema_version: "profile-v1",
      notice_version: "notice-v1",
      purpose_id: "PUR-PERSONALISE",
      fields: [
        {
          field_id: "FLD-AUD-BINAURAL",
          state: "value",
          value: "low",
          provenance: "self_report",
          confidence: "declared",
          effective_at: "2026-08-11T10:00:00Z",
          correction_of_revision: 1,
        },
      ],
    });
    expect(String(correction.mock.calls[0][0])).toContain("/api/v1/body-profile/revisions");

    const deletion = mockFetch({ status: 200, json: async () => ({ deletion: { revision: 2 } }) });
    await api.deletePrivacyFields({
      domain: "body_profile",
      idempotency_key: "delete-1",
      expected_revision: 1,
      field_ids: ["FLD-AUD-BINAURAL"],
    });
    expect(String(deletion.mock.calls[0][0])).toContain("/field-deletions");
    expect((deletion.mock.calls[0][1] as RequestInit).method).toBe("POST");

    const portable = mockFetch({ status: 200, blob: async () => new Blob(["portable"]) });
    expect((await api.downloadPrivacyExport("human")).size).toBeGreaterThan(0);
    expect(String(portable.mock.calls[0][0])).toContain("format=human");

    const erase = mockFetch({
      status: 200,
      json: async () => ({ receipt: { status: "completed" } }),
    });
    expect((await api.deletePrivacyAccount("erase-1")).receipt.status).toBe("completed");
    expect(String(erase.mock.calls[0][0])).toContain("idempotency_key=erase-1");
    expect((erase.mock.calls[0][1] as RequestInit).method).toBe("DELETE");
  });
});

describe("compiled-session cockpit API", () => {
  it("loads package-free preflight authorities", async () => {
    const candidates = mockFetch({ status: 200, json: async () => [] });
    expect(await api.constraintCandidates()).toEqual([]);
    expect(String(candidates.mock.calls[0][0])).toContain(
      "/api/v1/personalization/constraint-candidates",
    );

    const capabilities = mockFetch({ status: 200, json: async () => [] });
    expect(await api.capabilities()).toEqual([]);
    expect(String(capabilities.mock.calls[0][0])).toContain(
      "/api/v1/capabilities/devices",
    );

    const readiness = mockFetch({
      status: 200,
      json: async () => ({ state: "available", revision: 3 }),
    });
    await api.readinessInputs(3);
    expect(String(readiness.mock.calls[0][0])).toContain(
      "/api/v1/context-profile/readiness-inputs",
    );
    expect(JSON.parse((readiness.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      context_revision: 3,
      user_stop_active: false,
      contraindication_refs: [],
    });
  });

  it("compiles identities and appends receipt events without package bodies", async () => {
    const compile = mockFetch({
      status: 200,
      json: async () => ({ selected_candidate_id: "candidate.audio" }),
    });
    await api.compileRegisteredConstraints({
      programme_id: "programme.focus",
      programme_version: "1.0.0",
      expected_profile_revision: 2,
      context_revision: 3,
      device_id: "device.audio.1",
      compile_at: "2026-08-11T12:00:00Z",
      user_stop_active: false,
      contraindication_refs: [],
      candidate_ids: ["candidate.audio"],
    });
    const compileBody = JSON.parse(
      (compile.mock.calls[0][1] as RequestInit).body as string,
    );
    expect(String(compile.mock.calls[0][0])).toContain("/constraint-compile/registered");
    expect(compileBody.candidate_ids).toEqual(["candidate.audio"]);
    expect(compileBody).not.toHaveProperty("candidates");

    const receipt = mockFetch({ status: 200, json: async () => ({ receipt_id: "r1" }) });
    await api.appendDeliveryEvent("r1", {
      event_id: "event.1",
      idempotency_key: "event.1",
      channel_id: "audio.main",
      device_ref: "device.audio.1",
      checkpoint: "stopped",
      availability: "observed",
      observation_layer: "executor",
      observed_at: {
        schema: "fluctara.scientific-time.v1",
        role: "utc_wall",
        origin: "wall_clock_observed",
        domain_id: "browser.wall-clock.ms",
        epoch_id: "unix",
        ticks: 1,
        sequence: null,
        uncertainty_ns: 1_000_000,
      },
      clock_alignment: {
        state: "unaligned",
        correction_ref: null,
        residual_uncertainty_ns: 1_000_000,
      },
      reason_code: "user_local_stop",
      delivery_fraction: null,
      metadata: { browser_local_executor: true },
    });
    expect(String(receipt.mock.calls[0][0])).toContain("/delivery/receipts/r1/events");
  });

  it("queries owner-scoped evidence linked to an exact delivery receipt", async () => {
    const evidence = mockFetch({ status: 200, json: async () => [] });
    expect(await api.evidenceGraphsForDelivery("delivery/1")).toEqual([]);
    const url = String(evidence.mock.calls[0][0]);
    expect(url).toContain("/api/v1/evidence-graphs?");
    expect(url).toContain("object_kind=delivery_receipt");
    expect(url).toContain("object_id=delivery%2F1");
    expect(url).toContain("limit=20");
  });
});

describe("streamSrc", () => {
  it("prefixes a backend-relative stream url with the API base", () => {
    expect(streamSrc("/api/v1/stream/audio?token=t")).toBe(
      `${API_BASE}/api/v1/stream/audio?token=t`,
    );
  });

  it("keeps provider checkout URLs absolute", () => {
    expect(streamSrc("https://buy.polar.sh/checkout")).toBe("https://buy.polar.sh/checkout");
  });
});

describe("api passkeys", () => {
  it("lists the account's passkeys", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ passkeys: [] }) });
    expect((await api.passkeys()).passkeys).toEqual([]);
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/passkeys"),
      expect.objectContaining({ credentials: "include" }),
    );
  });

  it("sends the password proof only in the options request", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ ceremony_token: "t", options: { challenge: "Y2g" } }),
    });
    const ceremony = await api.passkeyRegistrationOptions("correct-horse");
    expect(ceremony.ceremony_token).toBe("t");
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v1/auth/passkeys/registration/options");
    expect(JSON.parse(String(init.body))).toEqual({ password: "correct-horse" });
  });

  it("returns the attestation with the token that authorised it", async () => {
    const fn = mockFetch({
      status: 201,
      json: async () => ({ registered: true, credential_id: "Y3JlZA" }),
    });
    const result = await api.passkeyRegistrationVerify("token-1", { id: "cred" }, "Phone");
    expect(result.registered).toBe(true);
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v1/auth/passkeys/registration/verify");
    expect(JSON.parse(String(init.body))).toEqual({
      ceremony_token: "token-1", credential: { id: "cred" }, label: "Phone",
    });
  });

  it("sends an empty body when no account hint was given", async () => {
    // The hint is optional and the server answers identically either way; an
    // absent hint must not become the string "undefined" on the wire.
    const fn = mockFetch({
      status: 200,
      json: async () => ({ ceremony_token: "t", options: { challenge: "Y2g" } }),
    });
    await api.passkeyAuthenticationOptions();
    expect(JSON.parse(String((fn.mock.calls[0] as [string, RequestInit])[1].body))).toEqual({});
  });

  it("carries the account hint when one was given", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ ceremony_token: "t", options: { challenge: "Y2g" } }),
    });
    await api.passkeyAuthenticationOptions("a@b.c");
    expect(JSON.parse(String((fn.mock.calls[0] as [string, RequestInit])[1].body)))
      .toEqual({ email: "a@b.c" });
  });

  it("exchanges an assertion for the ordinary session", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ token: "t", csrf: "c", user: { id: "1", email: "a@b.c", display_name: "A" } }),
    });
    const res = await api.passkeyAuthenticationVerify("token-1", { id: "cred" });
    expect(res.user.id).toBe("1");
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/passkeys/authentication/verify"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("adopts the CSRF token from a passwordless session, as a password login does", async () => {
    // The token arrives in the response body and is stored by the shared request
    // path. A passkey sign-in that bypassed it would leave every later
    // state-changing call without the header the server requires.
    mockFetch({
      status: 200,
      json: async () => ({
        token: "t", csrf: "csrf-from-passkey",
        user: { id: "1", email: "a@b.c", display_name: "A" },
      }),
    });
    await api.passkeyAuthenticationVerify("token-1", { id: "cred" });
    expect(csrfToken()).toBe("csrf-from-passkey");
  });

  it("escapes a credential identifier into the path and sends password proof", async () => {
    // Identifiers are base64url and contain no reserved characters, but the path
    // is built by interpolation and must not become injectable if that changes.
    const fn = mockFetch({
      status: 200,
      json: async () => ({ deleted: true, csrf: "rotated-csrf-after-delete" }),
    });
    await api.passkeyDelete("a/b?c", "correct horse battery staple");
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v1/auth/passkeys/a%2Fb%3Fc");
    expect(init.method).toBe("DELETE");
    expect(init.body).toBe(JSON.stringify({ password: "correct horse battery staple" }));
    expect(csrfToken()).toBe("rotated-csrf-after-delete");
  });

  it("sends fresh password proof when initiating TOTP enrollment", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ secret: "SEC", provisioning_uri: "otpauth://totp/x" }),
    });
    await api.mfaEnroll("correct horse battery staple");
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v1/auth/mfa/enroll");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ password: "correct horse battery staple" }));
  });

  it("includes enrollment_id when confirming TOTP enrollment", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ enabled: true, recovery_codes: ["aaaa-bbbb"] }),
    });
    await api.mfaEnable("123456", "enroll-42");
    const [url, init] = fn.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/api/v1/auth/mfa/enable");
    expect(init.method).toBe("POST");
    expect(init.body).toBe(JSON.stringify({ code: "123456", enrollment_id: "enroll-42" }));
  });

  it("does not trigger token refresh when server tags a 401 as step_up_failed", async () => {
    const fn = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Password reauthentication failed" }), {
        status: 401,
        headers: {
          "Content-Type": "application/json",
          "X-Fluctara-Auth-Error": "step_up_failed",
        },
      }),
    );
    vi.stubGlobal("fetch", fn);
    await expect(api.mfaEnroll("wrong-password-1")).rejects.toThrow(
      /Password reauthentication failed/i,
    );
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("calls passkey signup, reauthentication, and verified-email recovery endpoints", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ status: "ok" }) });
    await api.passkeySignupOptions("nova@fluctara.test", "Nova");
    expect((fn.mock.calls[0] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/signup/options");
    expect(JSON.parse(String((fn.mock.calls[0] as [string, RequestInit])[1].body))).toEqual({
      email: "nova@fluctara.test",
      display_name: "Nova",
    });

    await api.passkeySignupVerify("tok", { id: "c1" }, "Primary");
    expect((fn.mock.calls[1] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/signup/verify");

    await api.passkeyReauthenticationOptions();
    expect((fn.mock.calls[2] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/reauthentication/options");

    await api.passkeyRegistrationOptions({
      reauth_ceremony_token: "rt",
      reauth_credential: { id: "c1" },
    });
    expect(JSON.parse(String((fn.mock.calls[3] as [string, RequestInit])[1].body))).toEqual({
      reauth_ceremony_token: "rt",
      reauth_credential: { id: "c1" },
    });

    await api.passkeyRecoveryRequest("nova@fluctara.test");
    expect((fn.mock.calls[4] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/recovery/request");

    await api.passkeyRecoveryOptions("nova@fluctara.test", "rec-tok");
    expect((fn.mock.calls[5] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/recovery/options");

    await api.passkeyRecoveryVerify("nova@fluctara.test", "rec-tok", "cer-1", { id: "c2" }, "Backup");
    expect((fn.mock.calls[6] as [string, RequestInit])[0]).toContain("/api/v1/auth/passkeys/recovery/verify");

    const aborted = new AbortController();
    aborted.abort();
    const prevEpoch = sessionEpoch();
    await expect(api.passkeyAuthenticationVerify("cer-aborted", { id: "c1" }, aborted.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(fn).toHaveBeenCalledTimes(7);
    expect(sessionEpoch()).toBe(prevEpoch);
  });
});

it.each(["logout", "logoutAll"] as const)("retains CSRF after rejected %s for retry and removes it after confirmation", async (operation) => {
  localStorage.setItem("fluctara_csrf", "synthetic-retry-csrf");
  mockFetch({ status: 503 });
  await expect(api[operation]()).rejects.toThrow();
  expect(csrfToken()).toBe("synthetic-retry-csrf");
  const request = mockFetch({ status: 200, json: async () => ({ status: "logged_out" }) });
  await api[operation]();
  expect(request).toHaveBeenCalledWith(expect.stringContaining(operation === "logout" ? "/api/v1/auth/logout" : "/api/v1/auth/logout-all"), expect.objectContaining({ headers: expect.objectContaining({ "X-CSRF-Token": "synthetic-retry-csrf" }) }));
  expect(csrfToken()).toBeNull();
});

it("waits for an in-flight refresh before logout and blocks background rotation during revocation", async () => {
  let releaseRefresh!: () => void;
  let startedRefresh!: () => void;
  const gate = new Promise<void>((resolve) => { releaseRefresh = resolve; });
  const started = new Promise<void>((resolve) => { startedRefresh = resolve; });
  const events: string[] = [];
  let rotated = false;
  global.fetch = vi.fn().mockImplementation(async (url: string) => {
    const path = new URL(url, window.location.origin).pathname;
    events.push(path);
    if (path.endsWith("/refresh")) {
      startedRefresh();
      await gate;
      rotated = true;
      events.push("rotation-complete");
      return { ok: true, status: 200, json: async () => ({ csrf: "rotated" }) };
    }
    if (path.endsWith("/logout")) return { ok: true, status: 200, json: async () => ({ status: "logged_out" }) };
    return { ok: rotated, status: rotated ? 200 : 401, json: async () => rotated ? { id: "owner" } : { detail: "Not authenticated" } };
  });
  const initial = api.me();
  await started;
  const logout = api.logout();
  await expect(api.mfaStatus()).rejects.toThrow("Not authenticated");
  expect(events.filter((path) => path.endsWith("/refresh"))).toHaveLength(1);
  expect(events).not.toContain("/api/v1/auth/logout");
  const rejectedOldRequest = expect(initial).rejects.toThrow("Your sign-in has ended. Sign in again.");
  releaseRefresh();
  await Promise.all([rejectedOldRequest, logout]);
  expect(events.filter((path) => path === "/api/v1/auth/me")).toHaveLength(1);
  expect(events.indexOf("rotation-complete")).toBeLessThan(events.indexOf("/api/v1/auth/logout"));
  expect(csrfToken()).toBeNull();
});

describe("serialized session observations", () => {
  it("reads the actual user or absence without attempting refresh", async () => {
    const user = { id: "observed", email: "observed@example.test", display_name: "Observed" };
    const fetch = mockFetch({ status: 200, json: async () => user });
    expect((await api.sessionSnapshot()).user).toEqual(user);
    fetch.mockResolvedValueOnce({ ok: false, status: 401 });
    expect((await api.sessionSnapshot()).user).toBeNull();
    expect(fetch.mock.calls.every(([url]) => String(url).endsWith("/api/v1/auth/me"))).toBe(true);
    fetch.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(api.sessionSnapshot()).rejects.toThrow("Session could not be verified");
  });

  it("coordinates session routes reached through the public raw-response entry point", async () => {
    const fetch = mockFetch({ status: 200 });
    const response = await authenticatedFetch("/api/v1/auth/logout", { method: "POST" });
    expect(response.status).toBe(200);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(["password", "mfa", "passkey"] as const)("queues %s issuance behind an unfinished logout", async (kind) => {
    let finish!: () => void;
    const calls: string[] = [];
    const user = { id: "new", email: "new@example.test", display_name: "New" };
    global.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input); calls.push(url);
      if (url.endsWith("/logout")) await new Promise<void>((resolve) => { finish = resolve; });
      return new Response(JSON.stringify(url.endsWith("/logout") ? { status: "logged_out" } : { user, csrf: "new-csrf" }), { status: 200 });
    });
    const logout = api.logout();
    await vi.waitFor(() => expect(calls).toHaveLength(1), { timeout: HANGING_STEP_MS });
    const login = kind === "password" ? api.login(user.email, "password") : kind === "mfa" ? api.mfaVerify("123456") : api.passkeyAuthenticationVerify("ceremony", { id: "credential" });
    await Promise.resolve(); expect(calls).toHaveLength(1);
    finish(); await logout; await login;
    expect(calls).toHaveLength(2);
    expect(localStorage.getItem("fluctara_csrf")).toBe("new-csrf");
  });
});

it.each(["me", "logoutAll"] as const)("keeps a failed %s refresh retryable without fabricating a session", async (operation) => {
  localStorage.setItem("fluctara_csrf", "retry-csrf");
  global.fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({detail:"Expired session"}), {status:401})).mockRejectedValueOnce(new TypeError("Failed to fetch"));
  await expect(api[operation]()).rejects.toThrow("Expired session");
  expect(localStorage.getItem("fluctara_csrf")).toBe("retry-csrf");
});

describe("session transitions follow server answers", () => {
  it.each(["logout", "logoutAll", "login"] as const)("an unanswered %s publishes no transition and keeps the CSRF value", async (operation) => {
    localStorage.setItem("fluctara_csrf", "kept-csrf");
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    global.fetch = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    const call = operation === "login" ? api.login("a@example.test", "password") : api[operation]();
    await expect(call).rejects.toThrow("Failed to fetch");
    expect(sessionEpoch()).toBe("initial");
    expect(listener).not.toHaveBeenCalled();
    expect(csrfToken()).toBe("kept-csrf");
    stop();
  });

  it.each(["logout", "logoutAll"] as const)("an answered but refused %s publishes one transition", async (operation) => {
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    mockFetch({ status: 503 });
    await expect(api[operation]()).rejects.toThrow("The server cannot answer at the moment.");
    expect(sessionEpoch()).not.toBe("initial");
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it("a sign-out that times out publishes no transition", async () => {
    vi.useFakeTimers();
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    global.fetch = vi.fn().mockImplementation((_url, init: RequestInit) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
      }),
    ) as unknown as typeof fetch;
    try {
      const rejection = expect(api.logout()).rejects.toThrow("Request timed out. Please try again.");
      await vi.advanceTimersByTimeAsync(API_REQUEST_TIMEOUT_MS);
      await rejection;
    } finally {
      vi.useRealTimers();
      stop();
    }
    expect(sessionEpoch()).toBe("initial");
    expect(listener).not.toHaveBeenCalled();
  });

  it("the raw-response entry point publishes only after the server answers", async () => {
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    global.fetch = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(authenticatedFetch("/api/v1/auth/logout", { method: "POST" })).rejects.toThrow("Failed to fetch");
    expect(listener).not.toHaveBeenCalled();
    mockFetch({ status: 200 });
    expect((await authenticatedFetch("/api/v1/auth/logout", { method: "POST" })).status).toBe(200);
    expect(listener).toHaveBeenCalledOnce();
    stop();
  });

  it("a retried sign-out after an unanswered one publishes exactly one transition", async () => {
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    global.fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "logged_out" }), { status: 200 }));
    await expect(api.logout()).rejects.toThrow("Failed to fetch");
    await expect(api.logout()).resolves.toEqual({ status: "logged_out" });
    expect(listener).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionEpoch()).kind).toBe("session");
    stop();
  });

  it("an expired global sign-out that rotates and retries publishes one session transition", async () => {
    const listener = vi.fn();
    const stop = subscribeSessionChanges(listener);
    global.fetch = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Expired session" }), { status: 401 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ csrf: "rotated" }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ status: "logged_out_all" }), { status: 200 }));
    await expect(api.logoutAll()).resolves.toEqual({ status: "logged_out_all" });
    expect(listener).toHaveBeenCalledOnce();
    expect(JSON.parse(sessionEpoch()).kind).toBe("session");
    stop();
  });

  it("coordinates updateAccountPreferences with navigator.locks and refuses stale session lineage before fetch", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ preferences: { time_zone: "Europe/Paris" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    localStorage.setItem(
      "fluctara.session-epoch.v1",
      JSON.stringify({ id: "e1", session: "lineage-a", kind: "session" }),
    );
    let lockCalls = 0;
    let chain = Promise.resolve();
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: {
        request: (_name: string, cb: () => Promise<unknown>) => {
          lockCalls += 1;
          const run = () => {
            // Simulate a concurrent session transition landing right before this lock callback runs.
            localStorage.setItem(
              "fluctara.session-epoch.v1",
              JSON.stringify({ id: "e2", session: "lineage-b", kind: "session" }),
            );
            return cb();
          };
          const next = chain.then(run, run);
          chain = next.then(() => undefined, () => undefined);
          return next;
        },
      },
    });
    try {
      await expect(
        api.updateAccountPreferences(
          { time_zone: "America/New_York" },
          { expectedSessionEpoch: JSON.stringify({ id: "e1", session: "lineage-a", kind: "session" }) },
        ),
      ).rejects.toThrow(/session changed/i);
      expect(lockCalls).toBe(1);
      expect(fetchMock).not.toHaveBeenCalled();

      // Same lineage after a refresh rotation is allowed to dispatch.
      localStorage.setItem(
        "fluctara.session-epoch.v1",
        JSON.stringify({ id: "e3", session: "lineage-b", kind: "refresh" }),
      );
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: { request: (_name: string, cb: () => Promise<unknown>) => cb() },
      });
      const ok = await api.updateAccountPreferences(
        { time_zone: "Europe/Paris" },
        { expectedSessionEpoch: JSON.stringify({ id: "e2", session: "lineage-b", kind: "session" }) },
      );
      expect(ok.preferences).toEqual({ time_zone: "Europe/Paris" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
      localStorage.clear();
      vi.unstubAllGlobals();
    }
  });

  it("refuses a queued preference write when the cookies identify another account before the browser observes the change", async () => {
    const fetch = mockFetch({
      status: 200,
      json: async () => ({ id: "new-account" }),
    });
    await expect(api.updateAccountPreferences(
      { time_zone: "Europe/Paris" },
      { expectedSessionEpoch: sessionEpoch(), expectedUserId: "old-account", isOwnerActive: () => true },
    )).rejects.toMatchObject({ name: "StaleSessionError" });
    expect(fetch).toHaveBeenCalledOnce();
    expect(String(fetch.mock.calls[0][0])).toContain("/api/v1/auth/me");
  });

  it("publishes a locked preference refresh on the same lineage so a waiting tab reuses it without rotating twice", async () => {
    let tail: Promise<unknown> = Promise.resolve();
    const requestLock = <T,>(_name: string, cb: () => Promise<T>): Promise<T> => {
      const next = tail.then(cb, cb);
      tail = next.then(
        () => undefined,
        () => undefined,
      );
      return next;
    };
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request: requestLock },
    });
    try {
      const initial = JSON.stringify({ id: "s1", session: "s1", kind: "session" });
      localStorage.setItem(SESSION_EPOCH_KEY, initial);
      let refreshCount = 0;
      let patchCount = 0;
      let tabTwoMeCount = 0;
      let releaseRefresh!: () => void;
      const refreshStarted = new Promise<void>((resolve) => {
        vi.stubGlobal(
          "fetch",
          vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
            const url = String(input);
            if (url.endsWith("/api/v1/auth/preferences")) {
              patchCount += 1;
              if (patchCount === 1) {
                return new Response(JSON.stringify({ detail: "expired" }), { status: 401 });
              }
              const headers = new Headers(init?.headers);
              expect(headers.get("X-CSRF-Token")).toBe("csrf-rotated");
              return new Response(
                JSON.stringify({ preferences: { time_zone: "Europe/Berlin" } }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (url.endsWith("/api/v1/auth/refresh")) {
              refreshCount += 1;
              resolve();
              await new Promise<void>((done) => {
                releaseRefresh = done;
              });
              return new Response(
                JSON.stringify({ csrf: "csrf-rotated" }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            if (url.endsWith("/api/v1/auth/me")) {
              tabTwoMeCount += 1;
              expect(patchCount).toBe(2);
              return new Response(
                JSON.stringify({ id: "u1", email: "a@example.com", display_name: "A" }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              );
            }
            return new Response("{}", { status: 404 });
          }),
        );
      });

      const settingsSave = api.updateAccountPreferences(
        { time_zone: "Europe/Berlin" },
        { expectedSessionEpoch: initial },
      );
      await refreshStarted;

      // Second tab observes the same expired epoch and enters the refresh queue while Settings holds the lock.
      const secondTabRotate = vi.fn(async () => true);
      const secondTabRefresh = refreshObservedSession(initial, secondTabRotate);
      const secondTabMe = api.me();

      expect(tabTwoMeCount).toBe(0);
      releaseRefresh();
      const saved = await settingsSave;
      expect(saved.preferences).toEqual({ time_zone: "Europe/Berlin" });
      await expect(secondTabRefresh).resolves.toBe(true);
      await expect(secondTabMe).resolves.toMatchObject({ id: "u1" });

      expect(refreshCount).toBe(1);
      expect(secondTabRotate).not.toHaveBeenCalled();
      expect(patchCount).toBe(2);
      expect(tabTwoMeCount).toBe(1);
      const after = sessionEpoch();
      expect(after).not.toBe(initial);
      expect(JSON.parse(after)).toMatchObject({ session: "s1", kind: "refresh" });
      expect(sameSessionLineage(initial, after)).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, "locks");
      localStorage.clear();
      vi.unstubAllGlobals();
    }
  });
});
