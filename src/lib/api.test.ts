// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Tests for the typed backend client
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, clearToken, getToken, setToken } from "./api";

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

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe("token storage", () => {
  it("sets, reads and clears the token", () => {
    expect(getToken()).toBeNull();
    setToken("abc");
    expect(getToken()).toBe("abc");
    clearToken();
    expect(getToken()).toBeNull();
  });
});

describe("api.login / register", () => {
  it("posts credentials and returns the auth payload", async () => {
    const fn = mockFetch({
      status: 200,
      json: async () => ({ token: "t", user: { id: "1", email: "a@b.c", display_name: "A" } }),
    });
    const res = await api.login("a@b.c", "pw");
    expect(res.token).toBe("t");
    expect(fn).toHaveBeenCalledWith(
      expect.stringContaining("/api/v1/auth/login"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("registers a new account", async () => {
    mockFetch({
      status: 201,
      json: async () => ({ token: "t2", user: { id: "2", email: "r@b.c", display_name: "R" } }),
    });
    const res = await api.register("r@b.c", "password", "R");
    expect(res.user.display_name).toBe("R");
  });
});

describe("authorised requests", () => {
  it("attaches the bearer token when present", async () => {
    setToken("tk");
    const fn = mockFetch({ status: 200, json: async () => ({ protocols: [] }) });
    await api.protocols();
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tk");
  });

  it("omits the bearer header when no token", async () => {
    const fn = mockFetch({ status: 200, json: async () => ({ protocols: [] }) });
    await api.protocols();
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBeUndefined();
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

  it("falls back to a generic message when the body is not JSON", async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error("no json");
      },
    }) as unknown as typeof fetch;
    await expect(api.protocols()).rejects.toThrow("500");
  });
});

describe("api.generateBinaural", () => {
  it("returns a blob and sends the bearer token", async () => {
    setToken("tk");
    const fn = mockFetch({ status: 200 });
    const blob = await api.generateBinaural(200, 10, 30);
    expect(blob).toBeInstanceOf(Blob);
    const init = fn.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tk");
    expect(JSON.parse(init.body as string)).toMatchObject({ carrier_hz: 200, beat_hz: 10, duration_s: 30 });
  });

  it("throws when generation fails", async () => {
    mockFetch({ status: 500 });
    await expect(api.generateBinaural(200, 10, 30)).rejects.toThrow("500");
  });
});
