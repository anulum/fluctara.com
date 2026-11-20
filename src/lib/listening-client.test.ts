// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Listening admission client
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isConnectionFailure, ListeningClient } from "./listening-client";
import {
  OFFLINE_LEASE_SCHEMA, OFFLINE_LEASE_STORAGE_KEY, offlineAccountDigest, type SignedOfflineLease,
} from "./offline-listening-lease";

const paid = {
  policy: { tier: "PREMIUM", max_duration_s: 3600, sessions_per_week: null,
    offline_allowed: true, valid_until: "2999-01-01T00:00:00Z" },
  usage: { used: 0, limit: null, remaining: null, resets_at: "2999-01-04T00:00:00Z" },
};
const transport = vi.fn();
beforeEach(() => { transport.mockReset(); vi.stubGlobal("fetch", transport); vi.stubGlobal("crypto", webcrypto); });
afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });

it("keeps started admissions charged when Stop overtakes acknowledgement", async () => {
  transport.mockResolvedValue(Response.json({ admission_id: "one" }));
  const client = new ListeningClient("u");
  const lease = await client.local("intent", "focus", 1200);
  let resolve!: (value: Response) => void;
  transport.mockImplementationOnce(() => new Promise<Response>(r => { resolve = r; }));
  const ack = lease.started();
  await lease.cancel();
  expect(transport).toHaveBeenCalledTimes(2);
  transport.mockResolvedValue(Response.json(paid));
  resolve(Response.json({ started: true }));
  await ack;
  expect(transport.mock.calls.some(([url]) => String(url).endsWith("/cancel"))).toBe(false);
});

it("allows verified paid offline starts but refuses an explicit service error", async () => {
  const client = new ListeningClient("u");
  transport.mockResolvedValueOnce(Response.json(paid));
  await client.refresh();
  transport.mockRejectedValueOnce(new TypeError("offline"));
  await expect(client.local("i", "focus", 1200)).resolves.toBeDefined();
  transport.mockResolvedValueOnce(Response.json({detail:"Unavailable"}, {status:503}));
  await expect(client.local("j", "focus", 1200)).rejects.toThrow("temporarily unavailable");
});

it("refuses offline Free, expired paid and excessive duration", async () => {
  for (const policy of [
    { ...paid.policy, tier:"FREE",offline_allowed:false,sessions_per_week:3 },
    { ...paid.policy, valid_until:"2000-01-01T00:00:00Z" },
    { ...paid.policy, max_duration_s:600 },
  ]) {
    const client = new ListeningClient("u");
    transport.mockResolvedValueOnce(Response.json({...paid,policy}));
    await client.refresh();
    transport.mockRejectedValueOnce(new TypeError("offline"));
    await expect(client.local("i", "focus", 1200)).rejects.toThrow();
  }
});

it("activates exactly the prepared stream and never invents a URL", async () => {
  const client = new ListeningClient("u");
  transport.mockResolvedValueOnce(Response.json({ admission_id:"s",url:"/audio?token=active" }));
  const lease = await client.stream("intent", "/audio?token=prepared");
  expect(lease.src).toContain("token=active");
  expect(JSON.parse(transport.mock.calls[0][1].body)).toEqual({intent_id:"intent",token:"prepared"});
  await expect(client.stream("intent", "/missing")).rejects.toThrow("token is missing");
  transport.mockResolvedValueOnce(Response.json({ admission_id:"s" }));
  await expect(client.stream("intent", "/audio?token=prepared")).rejects.toThrow("Invalid stream");
});

const LISTENING = "/api/v1/membership/listening";
const HOUR = 3_600_000;

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function issuer() {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  return {
    keys: { keys: [{ key_id: "lease-1", public_key_base64url: base64url(raw) }] },
    lease: async (account: string, issuedAt: number, expiresAt: number): Promise<SignedOfflineLease> => {
      const bytes = new TextEncoder().encode(JSON.stringify({
        schema_version: OFFLINE_LEASE_SCHEMA, lease_id: "b".repeat(32),
        account_sha256: await offlineAccountDigest(account), tier: "PREMIUM", max_duration_s: 3600,
        issued_at: new Date(issuedAt).toISOString(), expires_at: new Date(expiresAt).toISOString(), key_id: "lease-1",
      }));
      const signature = new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, bytes));
      return { payload_base64url: base64url(bytes), signature_base64url: base64url(signature), key_id: "lease-1" };
    },
  };
}

/** Answer each listed path with a fresh response; any other path behaves as a lost connection. */
function serve(routes: Record<string, () => Response>): void {
  transport.mockImplementation(async (input: RequestInfo | URL) => {
    const route = routes[new URL(String(input), window.location.origin).pathname];
    if (!route) throw new TypeError("Failed to fetch");
    return route();
  });
}

function leaseRequests(): number {
  return transport.mock.calls.filter(([url]) => String(url).endsWith("/offline-lease")).length;
}

function kept(): unknown {
  return JSON.parse(localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY) ?? "null");
}

describe("signed offline lease", () => {
  it("asks nothing of the server without a signed-in account", async () => {
    await expect(new ListeningClient(undefined).refresh()).rejects.toThrow("Sign in to check listening allowance");
    expect(transport).not.toHaveBeenCalled();
  });

  it("keeps a lease for a paid plan and starts a local plan offline after a reload", async () => {
    const now = Date.now();
    const server = await issuer();
    const lease = await server.lease("u", now - 60_000, now + 23 * HOUR);
    serve({
      [LISTENING]: () => Response.json(paid),
      [`${LISTENING}/offline-lease`]: () => Response.json(lease),
      [`${LISTENING}/offline-keys`]: () => Response.json(server.keys),
    });
    await new ListeningClient("u").refresh();
    expect(kept()).toMatchObject({ lease, keys: server.keys.keys });
    serve({});
    await expect(new ListeningClient("u").local("i", "focus", 1200)).resolves.toBeDefined();
    await expect(new ListeningClient("u").local("i", "focus", 3601)).rejects.toThrow("Connect to the internet");
    await expect(new ListeningClient("u").local("i", "focus", 0)).rejects.toThrow("Connect to the internet");
    await expect(new ListeningClient("v").local("i", "focus", 1200)).rejects.toThrow("Connect to the internet");
    await expect(new ListeningClient(undefined).local("i", "focus", 1200)).rejects.toThrow("Connect to the internet");
  });

  it("asks for a lease only when none is kept or half of the kept one has run", async () => {
    const now = Date.now();
    const server = await issuer();
    const fresh = await server.lease("u", now - 60_000, now + 23 * HOUR);
    serve({
      [LISTENING]: () => Response.json(paid),
      [`${LISTENING}/offline-lease`]: () => Response.json(fresh),
      [`${LISTENING}/offline-keys`]: () => Response.json(server.keys),
    });
    const client = new ListeningClient("u");
    await client.refresh();
    await client.refresh();
    expect(leaseRequests()).toBe(1);
    const aging = await server.lease("u", now - 13 * HOUR, now + 11 * HOUR);
    localStorage.setItem(OFFLINE_LEASE_STORAGE_KEY, JSON.stringify({
      schema: "fluctara.offline-lease-custody.v1", lease: aging, keys: server.keys.keys, checked_at: now,
    }));
    await client.refresh();
    expect(leaseRequests()).toBe(2);
    expect(kept()).toMatchObject({ lease: fresh });
  });

  it("stays online-only, without asking again, when the server cannot sign", async () => {
    serve({
      [LISTENING]: () => Response.json(paid),
      [`${LISTENING}/offline-lease`]: () => Response.json({ detail: "Offline lease signing is currently unavailable." }, { status: 503 }),
    });
    const client = new ListeningClient("u");
    await expect(client.refresh()).resolves.toMatchObject({ policy: { tier: "PREMIUM" } });
    await client.refresh();
    expect(leaseRequests()).toBe(1);
    expect(kept()).toBeNull();
  });

  it("does not keep a lease the listed keys cannot verify", async () => {
    const now = Date.now();
    const server = await issuer();
    const forged = await (await issuer()).lease("u", now - 60_000, now + HOUR);
    serve({
      [LISTENING]: () => Response.json(paid),
      [`${LISTENING}/offline-lease`]: () => Response.json(forged),
      [`${LISTENING}/offline-keys`]: () => Response.json(server.keys),
    });
    const client = new ListeningClient("u");
    await client.refresh();
    await client.refresh();
    expect(leaseRequests()).toBe(1);
    expect(kept()).toBeNull();
  });

  it("forgets the kept lease once the plan no longer allows offline use", async () => {
    const now = Date.now();
    const server = await issuer();
    const lease = await server.lease("u", now - 60_000, now + 23 * HOUR);
    const free = { ...paid, policy: { ...paid.policy, tier: "FREE", offline_allowed: false, sessions_per_week: 3 } };
    let status: object = paid;
    serve({
      [LISTENING]: () => Response.json(status),
      [`${LISTENING}/offline-lease`]: () => Response.json(lease),
      [`${LISTENING}/offline-keys`]: () => Response.json(server.keys),
    });
    const client = new ListeningClient("u");
    await client.refresh();
    expect(kept()).not.toBeNull();
    status = free;
    await client.refresh();
    expect(kept()).toBeNull();
  });
});

describe("offline readiness", () => {
  it("reports the kept lease's terms for its account only", async () => {
    const now = Date.now();
    const server = await issuer();
    const lease = await server.lease("u", now - 60_000, now + 23 * HOUR);
    serve({
      [LISTENING]: () => Response.json(paid),
      [`${LISTENING}/offline-lease`]: () => Response.json(lease),
      [`${LISTENING}/offline-keys`]: () => Response.json(server.keys),
    });
    await new ListeningClient("u").refresh();
    await expect(new ListeningClient("u").offlineLease()).resolves.toMatchObject({ tier: "PREMIUM", maxDurationS: 3600 });
    await expect(new ListeningClient("v").offlineLease()).resolves.toBeNull();
    await expect(new ListeningClient(undefined).offlineLease()).resolves.toBeNull();
  });

  it("tells a lost connection apart from an answer of the server", async () => {
    serve({});
    const lost = await new ListeningClient("u").refresh().catch((error: unknown) => error);
    expect(isConnectionFailure(lost)).toBe(true);
    expect(isConnectionFailure(new Error("Membership is temporarily unavailable"))).toBe(false);
  });
});
