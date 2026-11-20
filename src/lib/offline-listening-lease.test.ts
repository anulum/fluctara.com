// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Signed offline listening lease tests
import { webcrypto } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CLOCK_SKEW_MS,
  OFFLINE_LEASE_SCHEMA,
  OFFLINE_LEASE_STORAGE_KEY,
  forgetOfflineLease,
  keepOfflineLease,
  keptOfflineLease,
  offlineAccountDigest,
  parseLeaseKeys,
  parseSignedLease,
  verifyOfflineLease,
  type OfflineLeaseKey,
  type SignedOfflineLease,
} from "./offline-listening-lease";

// Signed by the server's own issuer (fluctara.billing.offline_lease) with the seed
// bytes 0..31, key id "lease-vector-1", account "account-vector", PRO, 7200 s,
// issued 2026-11-20T00:30:00.123456Z. Ed25519 signatures are deterministic.
const SERVER_LEASE: SignedOfflineLease = {
  payload_base64url: "eyJzY2hlbWFfdmVyc2lvbiI6ImZsdWN0YXJhLm9mZmxpbmUtbGlzdGVuaW5nLWxlYXNlLnYxIiwibGVhc2VfaWQiOiI0NmJkMDk4YzRmZDA0ZmVhYTAxMGYwN2IzYjk4ZmRhNSIsImFjY291bnRfc2hhMjU2IjoiMGEyZTg2MzE1YWM4MjM4ZWY0MzI2NThiMWQ3ZTZmMmNjM2Y1MzAwZDM2YmQ1YTBmZDhjZTc1OTVkMzM0MmE5NSIsInRpZXIiOiJQUk8iLCJtYXhfZHVyYXRpb25fcyI6NzIwMCwiaXNzdWVkX2F0IjoiMjAyNi0xMS0yMFQwMDozMDowMC4xMjM0NTZaIiwiZXhwaXJlc19hdCI6IjIwMjYtMTEtMjFUMDA6MzA6MDAuMTIzNDU2WiIsImtleV9pZCI6ImxlYXNlLXZlY3Rvci0xIn0",
  signature_base64url: "Cd3levnwCSMvx3cBPAqV1pn-uNSmD5A2iZxIC2uFc2-xClUe7o1dOxTnXiq5-xCwjJ-97DCLbTyD48lARLB3Ag",
  key_id: "lease-vector-1",
};
const SERVER_KEYS = { keys: [{ key_id: "lease-vector-1", public_key_base64url: "A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg" }] };
const ISSUED = Date.UTC(2026, 10, 20, 0, 30, 0, 123);
const NOW = Date.UTC(2026, 10, 20, 1, 0, 0);

function base64url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

interface Signer {
  sign: (payload: unknown, keyId?: string) => Promise<SignedOfflineLease>;
  signBytes: (bytes: Uint8Array, keyId?: string) => Promise<SignedOfflineLease>;
  key: OfflineLeaseKey;
}

async function signer(keyId = "lease-1"): Promise<Signer> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const signBytes = async (bytes: Uint8Array, envelopeKeyId = keyId): Promise<SignedOfflineLease> => ({
    payload_base64url: base64url(bytes),
    signature_base64url: base64url(new Uint8Array(await crypto.subtle.sign({ name: "Ed25519" }, pair.privateKey, Uint8Array.from(bytes)))),
    key_id: envelopeKeyId,
  });
  return {
    key: { key_id: keyId, public_key_base64url: base64url(raw) },
    signBytes,
    sign: (payload, envelopeKeyId) => signBytes(new TextEncoder().encode(JSON.stringify(payload)), envelopeKeyId),
  };
}

async function payload(overrides: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  return {
    schema_version: OFFLINE_LEASE_SCHEMA,
    lease_id: "a".repeat(32),
    account_sha256: await offlineAccountDigest("account-a"),
    tier: "PRO",
    max_duration_s: 3600,
    issued_at: "2026-11-20T00:00:00Z",
    expires_at: "2026-11-21T00:00:00Z",
    key_id: "lease-1",
    ...overrides,
  };
}

beforeEach(() => vi.stubGlobal("crypto", webcrypto));
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("a lease the server issued", () => {
  it("verifies byte for byte and yields the signed terms", async () => {
    const lease = parseSignedLease(SERVER_LEASE);
    const keys = parseLeaseKeys(SERVER_KEYS);
    expect(lease).toEqual(SERVER_LEASE);
    expect(keys).toEqual(SERVER_KEYS.keys);
    expect(await offlineAccountDigest("account-vector")).toBe("0a2e86315ac8238ef432658b1d7e6f2cc3f5300d36bd5a0fd8ce7595d3342a95");
    await expect(verifyOfflineLease(lease!, keys!, "account-vector", NOW)).resolves.toEqual({
      leaseId: "46bd098c4fd04feaa010f07b3b98fda5",
      tier: "PRO",
      maxDurationS: 7200,
      issuedAt: ISSUED,
      expiresAt: ISSUED + 86_400_000,
    });
  });

  it("is refused for another account, before its window and from its expiry on", async () => {
    const keys = SERVER_KEYS.keys;
    await expect(verifyOfflineLease(SERVER_LEASE, keys, "account-other", NOW)).resolves.toBeNull();
    await expect(verifyOfflineLease(SERVER_LEASE, keys, "account-vector", ISSUED - CLOCK_SKEW_MS)).resolves.not.toBeNull();
    await expect(verifyOfflineLease(SERVER_LEASE, keys, "account-vector", ISSUED - CLOCK_SKEW_MS - 1)).resolves.toBeNull();
    await expect(verifyOfflineLease(SERVER_LEASE, keys, "account-vector", ISSUED + 86_400_000 - 1)).resolves.not.toBeNull();
    await expect(verifyOfflineLease(SERVER_LEASE, keys, "account-vector", ISSUED + 86_400_000)).resolves.toBeNull();
  });
});

describe("reading server responses", () => {
  it("accepts only well-formed lease envelopes", () => {
    for (const value of [
      null, [], "lease",
      { ...SERVER_LEASE, payload_base64url: "" },
      { ...SERVER_LEASE, payload_base64url: "a+b" },
      { ...SERVER_LEASE, signature_base64url: SERVER_LEASE.signature_base64url.slice(1) },
      { ...SERVER_LEASE, signature_base64url: 7 },
      { ...SERVER_LEASE, key_id: 7 },
      { ...SERVER_LEASE, key_id: "bad key" },
    ]) {
      expect(parseSignedLease(value)).toBeNull();
    }
  });

  it("accepts a key list only when every entry is well formed", () => {
    expect(parseLeaseKeys({ keys: [] })).toEqual([]);
    const key = SERVER_KEYS.keys[0];
    for (const value of [
      null, { keys: "none" }, { keys: [null] },
      { keys: [{ ...key, key_id: 1 }] },
      { keys: [{ ...key, key_id: "" }] },
      { keys: [{ ...key, public_key_base64url: key.public_key_base64url.slice(1) }] },
      { keys: [key, { key_id: "lease-2" }] },
    ]) {
      expect(parseLeaseKeys(value)).toBeNull();
    }
  });
});

describe("verification fails closed", () => {
  it("refuses an unknown key, a flipped signature bit and changed payload bytes", async () => {
    const issuer = await signer();
    const good = await issuer.sign(await payload());
    await expect(verifyOfflineLease(good, [issuer.key], "account-a", NOW)).resolves.not.toBeNull();
    await expect(verifyOfflineLease(good, [{ ...issuer.key, key_id: "lease-2" }], "account-a", NOW)).resolves.toBeNull();
    const signature = good.signature_base64url;
    const flipped = (signature[0] === "A" ? "B" : "A") + signature.slice(1);
    await expect(verifyOfflineLease({ ...good, signature_base64url: flipped }, [issuer.key], "account-a", NOW)).resolves.toBeNull();
    const other = await issuer.sign(await payload({ max_duration_s: 86_400 }));
    await expect(verifyOfflineLease({ ...good, payload_base64url: other.payload_base64url }, [issuer.key], "account-a", NOW)).resolves.toBeNull();
    const impostor = await signer();
    await expect(verifyOfflineLease(await impostor.sign(await payload()), [issuer.key], "account-a", NOW)).resolves.toBeNull();
  });

  it("refuses an undecodable payload and a browser without Ed25519", async () => {
    const issuer = await signer();
    const good = await issuer.sign(await payload());
    await expect(verifyOfflineLease({ ...good, payload_base64url: "abcde" }, [issuer.key], "account-a", NOW)).resolves.toBeNull();
    vi.spyOn(webcrypto.subtle, "importKey").mockRejectedValue(new DOMException("Unrecognized name", "NotSupportedError"));
    await expect(verifyOfflineLease(good, [issuer.key], "account-a", NOW)).resolves.toBeNull();
  });

  it("refuses signed bytes that are not the lease schema", async () => {
    const issuer = await signer();
    const encoder = new TextEncoder();
    const refused = [
      encoder.encode("not json"),
      Uint8Array.from([0xff, 0xfe]),
      encoder.encode("[]"),
      encoder.encode(JSON.stringify({ ...(await payload()), extra: true })),
      encoder.encode(JSON.stringify({ ...(await payload()), key_id: undefined })),
    ];
    for (const overrides of [
      { schema_version: "fluctara.offline-listening-lease.v2" },
      { lease_id: 7 },
      { lease_id: "A".repeat(32) },
      { account_sha256: 7 },
      { account_sha256: "f".repeat(63) },
      { tier: "FREE" },
      { max_duration_s: "3600" },
      { max_duration_s: 3600.5 },
      { max_duration_s: 0 },
      { issued_at: 0 },
      { issued_at: "2026-11-20 00:00:00Z" },
      { issued_at: "2026-02-30T00:00:00Z" },
      { expires_at: "2026-11-20T00:00:00Z" },
      { expires_at: "2026-11-21T00:00:01Z" },
      { key_id: "lease-2" },
    ]) {
      refused.push(encoder.encode(JSON.stringify(await payload(overrides))));
    }
    for (const bytes of refused) {
      await expect(verifyOfflineLease(await issuer.signBytes(bytes), [issuer.key], "account-a", NOW)).resolves.toBeNull();
    }
  });

  it("reads fractional seconds and every paid tier", async () => {
    const issuer = await signer();
    for (const tier of ["PREMIUM", "PRO", "ENTERPRISE"]) {
      const lease = await issuer.sign(await payload({ tier, issued_at: "2026-11-20T00:00:00.5Z", expires_at: "2026-11-20T12:00:00.25Z" }));
      await expect(verifyOfflineLease(lease, [issuer.key], "account-a", NOW)).resolves.toMatchObject({
        tier,
        issuedAt: Date.UTC(2026, 10, 20, 0, 0, 0, 500),
        expiresAt: Date.UTC(2026, 10, 20, 12, 0, 0, 250),
      });
    }
  });
});

describe("browser custody", () => {
  it("keeps one lease, moves the checked time forward and refuses a clock set back", async () => {
    await expect(keptOfflineLease("account-vector", NOW)).resolves.toBeNull();
    keepOfflineLease(SERVER_LEASE, SERVER_KEYS.keys, NOW);
    await expect(keptOfflineLease("account-vector", NOW)).resolves.toMatchObject({ maxDurationS: 7200 });
    await expect(keptOfflineLease("account-other", NOW)).resolves.toBeNull();
    const later = NOW + 3_600_000;
    await expect(keptOfflineLease("account-vector", later)).resolves.not.toBeNull();
    expect(JSON.parse(localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY)!).checked_at).toBe(later);
    await expect(keptOfflineLease("account-vector", later - CLOCK_SKEW_MS)).resolves.not.toBeNull();
    expect(JSON.parse(localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY)!).checked_at).toBe(later);
    await expect(keptOfflineLease("account-vector", later - CLOCK_SKEW_MS - 1)).resolves.toBeNull();
    forgetOfflineLease();
    expect(localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY)).toBeNull();
  });

  it("ignores custody that is corrupt or not its own schema", async () => {
    const custody = { schema: "fluctara.offline-lease-custody.v1", lease: SERVER_LEASE, keys: SERVER_KEYS.keys, checked_at: NOW };
    for (const stored of [
      "{",
      "[]",
      JSON.stringify({ ...custody, schema: "other" }),
      JSON.stringify({ ...custody, checked_at: "now" }),
      JSON.stringify({ ...custody, checked_at: null }),
      JSON.stringify(custody).replace(`"checked_at":${NOW}`, '"checked_at":1e999'),
      JSON.stringify({ ...custody, lease: { ...SERVER_LEASE, key_id: "" } }),
      JSON.stringify({ ...custody, keys: [{ key_id: "lease-vector-1" }] }),
    ]) {
      localStorage.setItem(OFFLINE_LEASE_STORAGE_KEY, stored);
      await expect(keptOfflineLease("account-vector", NOW)).resolves.toBeNull();
    }
    localStorage.setItem(OFFLINE_LEASE_STORAGE_KEY, JSON.stringify(custody));
    await expect(keptOfflineLease("account-vector", NOW)).resolves.not.toBeNull();
  });

  it("treats blocked storage as holding no lease", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("full", "QuotaExceededError"); });
    keepOfflineLease(SERVER_LEASE, SERVER_KEYS.keys, NOW);
    expect(localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY)).toBeNull();
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    expect(() => forgetOfflineLease()).not.toThrow();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("blocked", "SecurityError"); });
    await expect(keptOfflineLease("account-vector", NOW)).resolves.toBeNull();
  });
});
