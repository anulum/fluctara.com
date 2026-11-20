// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Signed offline listening lease: verification and browser custody

/** Schema of the lease payload the server signs. */
export const OFFLINE_LEASE_SCHEMA = "fluctara.offline-listening-lease.v1";

/** Local storage key of the one lease this browser keeps. */
export const OFFLINE_LEASE_STORAGE_KEY = "fluctara_offline_listening_lease_v1";

/** Clock difference tolerated between this device and the server, in milliseconds. */
export const CLOCK_SKEW_MS = 300_000;

const CUSTODY_SCHEMA = "fluctara.offline-lease-custody.v1";
const ACCOUNT_DOMAIN = "fluctara.offline-account.v1:";
const MAX_LEASE_MS = 86_400_000;
const TIERS = ["PREMIUM", "PRO", "ENTERPRISE"] as const;
const PAYLOAD_FIELDS = "account_sha256,expires_at,issued_at,key_id,lease_id,max_duration_s,schema_version,tier";
const KEY_ID = /^[A-Za-z0-9._-]{1,64}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;
const ISO_UTC = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,6}))?Z$/;

/** A lease as the server returns it: the signed payload bytes, their signature and the signing key. */
export interface SignedOfflineLease {
  /** The signed payload JSON, base64url without padding. */
  payload_base64url: string;
  /** Ed25519 signature over the payload bytes, base64url without padding. */
  signature_base64url: string;
  /** Identifier of the key that signed the payload. */
  key_id: string;
}

/** One public key the server lists for verifying leases. */
export interface OfflineLeaseKey {
  /** Key identifier a lease names. */
  key_id: string;
  /** Raw 32-byte Ed25519 public key, base64url without padding. */
  public_key_base64url: string;
}

/** Terms read from the signed bytes of a verified lease. */
export interface OfflineLeaseTerms {
  /** Server-issued lease identifier. */
  leaseId: string;
  /** Membership tier the lease was issued under. */
  tier: (typeof TIERS)[number];
  /** Longest local plan the lease admits, in seconds. */
  maxDurationS: number;
  /** Issue time, in milliseconds since the epoch. */
  issuedAt: number;
  /** End of the lease, in milliseconds since the epoch; the lease is no longer valid at this instant. */
  expiresAt: number;
}

interface Custody {
  schema: typeof CUSTODY_SCHEMA;
  lease: SignedOfflineLease;
  keys: OfflineLeaseKey[];
  /** Latest device time a check observed; a clock set back before it is refused. */
  checked_at: number;
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function encoded(value: unknown, length?: number): value is string {
  return typeof value === "string" && BASE64URL.test(value) && (length === undefined || value.length === length);
}

function decode(value: string): Uint8Array<ArrayBuffer> {
  if (value.length % 4 === 1) throw new Error("Invalid base64url length");
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  return Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
}

function utcTime(value: unknown): number | null {
  if (typeof value !== "string") return null;
  const match = ISO_UTC.exec(value);
  if (!match) return null;
  const [, year, month, day, hour, minute, second, fraction = ""] = match;
  const time = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second, +fraction.padEnd(3, "0").slice(0, 3));
  return new Date(time).toISOString().slice(0, 19) === value.slice(0, 19) ? time : null;
}

/** Read a lease envelope from a server response; `null` when it is not one. */
export function parseSignedLease(value: unknown): SignedOfflineLease | null {
  const lease = objectValue(value);
  if (!lease || !encoded(lease.payload_base64url) || !encoded(lease.signature_base64url, 86)
      || typeof lease.key_id !== "string" || !KEY_ID.test(lease.key_id)) {
    return null;
  }
  return {
    payload_base64url: lease.payload_base64url,
    signature_base64url: lease.signature_base64url,
    key_id: lease.key_id,
  };
}

/** Read the server's list of lease verification keys; `null` when any entry is malformed. */
export function parseLeaseKeys(value: unknown): OfflineLeaseKey[] | null {
  const keys = objectValue(value)?.keys;
  if (!Array.isArray(keys)) return null;
  const parsed: OfflineLeaseKey[] = [];
  for (const entry of keys) {
    const key = objectValue(entry);
    if (!key || typeof key.key_id !== "string" || !KEY_ID.test(key.key_id) || !encoded(key.public_key_base64url, 43)) {
      return null;
    }
    parsed.push({ key_id: key.key_id, public_key_base64url: key.public_key_base64url });
  }
  return parsed;
}

/** Return the account binding a lease carries: the SHA-256 of the domain prefix and the account id, in hex. */
export async function offlineAccountDigest(accountId: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ACCOUNT_DOMAIN + accountId));
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

function payloadTerms(bytes: Uint8Array): (OfflineLeaseTerms & { account: string; keyId: unknown }) | null {
  const payload = objectValue(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
  if (!payload || Object.keys(payload).sort().join() !== PAYLOAD_FIELDS) return null;
  const issuedAt = utcTime(payload.issued_at);
  const expiresAt = utcTime(payload.expires_at);
  const { lease_id: leaseId, account_sha256: account, tier, max_duration_s: maxDurationS } = payload;
  if (payload.schema_version !== OFFLINE_LEASE_SCHEMA
      || typeof leaseId !== "string" || !/^[0-9a-f]{32}$/.test(leaseId)
      || typeof account !== "string" || !/^[0-9a-f]{64}$/.test(account)
      || !TIERS.some((known) => known === tier)
      || typeof maxDurationS !== "number" || !Number.isSafeInteger(maxDurationS) || maxDurationS <= 0
      || issuedAt === null || expiresAt === null || expiresAt <= issuedAt || expiresAt - issuedAt > MAX_LEASE_MS) {
    return null;
  }
  return {
    leaseId,
    tier: tier as OfflineLeaseTerms["tier"],
    maxDurationS,
    issuedAt,
    expiresAt,
    account,
    keyId: payload.key_id,
  };
}

/**
 * Verify `lease` for `accountId` at `now` and return its terms, or `null`.
 *
 * Verification fails closed: an unknown key, a bad signature, a payload that is not the
 * signed schema, another account, a time outside the lease window, or a browser without
 * Ed25519 in Web Crypto all yield `null`. Terms are read only from the signed bytes.
 */
export async function verifyOfflineLease(
  lease: SignedOfflineLease,
  keys: readonly OfflineLeaseKey[],
  accountId: string,
  now: number,
): Promise<OfflineLeaseTerms | null> {
  const key = keys.find((candidate) => candidate.key_id === lease.key_id);
  if (!key) return null;
  try {
    const payload = decode(lease.payload_base64url);
    const publicKey = await crypto.subtle.importKey("raw", decode(key.public_key_base64url), { name: "Ed25519" }, false, ["verify"]);
    if (!(await crypto.subtle.verify({ name: "Ed25519" }, publicKey, decode(lease.signature_base64url), payload))) return null;
    const terms = payloadTerms(payload);
    if (!terms || terms.keyId !== lease.key_id || terms.account !== (await offlineAccountDigest(accountId))
        || now < terms.issuedAt - CLOCK_SKEW_MS || now >= terms.expiresAt) {
      return null;
    }
    const { leaseId, tier, maxDurationS, issuedAt, expiresAt } = terms;
    return { leaseId, tier, maxDurationS, issuedAt, expiresAt };
  } catch {
    return null;
  }
}

/** Keep `lease` and the keys that verified it as the one offline lease of this browser. */
export function keepOfflineLease(lease: SignedOfflineLease, keys: readonly OfflineLeaseKey[], now: number): void {
  const custody: Custody = { schema: CUSTODY_SCHEMA, lease, keys: [...keys], checked_at: now };
  try {
    window.localStorage.setItem(OFFLINE_LEASE_STORAGE_KEY, JSON.stringify(custody));
  } catch {
    // Blocked or full storage leaves this browser without an offline lease.
  }
}

/** Remove the offline lease this browser keeps. */
export function forgetOfflineLease(): void {
  try {
    window.localStorage.removeItem(OFFLINE_LEASE_STORAGE_KEY);
  } catch {
    // Storage that cannot be read holds no lease this code could use.
  }
}

function keptCustody(): Custody | null {
  let value: unknown;
  try {
    value = JSON.parse(window.localStorage.getItem(OFFLINE_LEASE_STORAGE_KEY) ?? "null");
  } catch {
    return null;
  }
  const custody = objectValue(value);
  if (!custody || custody.schema !== CUSTODY_SCHEMA || typeof custody.checked_at !== "number"
      || !Number.isFinite(custody.checked_at)) {
    return null;
  }
  const lease = parseSignedLease(custody.lease);
  const keys = parseLeaseKeys({ keys: custody.keys });
  return lease && keys ? { schema: CUSTODY_SCHEMA, lease, keys, checked_at: custody.checked_at } : null;
}

/**
 * Return the terms of the kept lease when it verifies for `accountId` at `now`.
 *
 * A device clock set back more than `CLOCK_SKEW_MS` before the latest check is refused, so
 * turning the clock back cannot stretch a lease; each successful check moves that mark forward.
 */
export async function keptOfflineLease(accountId: string, now: number): Promise<OfflineLeaseTerms | null> {
  const custody = keptCustody();
  if (!custody || now < custody.checked_at - CLOCK_SKEW_MS) return null;
  const terms = await verifyOfflineLease(custody.lease, custody.keys, accountId, now);
  if (terms && now > custody.checked_at) keepOfflineLease(custody.lease, custody.keys, now);
  return terms;
}
