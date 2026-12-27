// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Client-side Ed25519 Resonance Card verification (PNG chunks + QR/short-code tokens)

import { authenticatedJson } from "@/lib/api";
import { API_BASE } from "@/lib/config";
import { refusalText } from "@/lib/failure-text";
import type { Palette, Study } from "./contracts";

/** Canonical schema version for signed Cymatic Resonance Card envelopes. */
export const RESONANCE_CARD_SCHEMA_V1 = "fluctara.resonance-card.v1";

/** Maximum canonical JSON-encoded UTF-8 byte length for a Resonance Card programme title. */
export const MAX_CARD_TITLE_UTF8_BYTES = 80;

/** Maximum canonical JSON-encoded UTF-8 byte length for an optional Resonance Card note. */
export const MAX_CARD_NOTE_UTF8_BYTES = 100;

/** Return exact UTF-8 byte length after compact JSON string encoding, matching backend validation. */
export function encodedCardFieldBytes(text: string): number {
  return new TextEncoder().encode(JSON.stringify(text.trim())).length - 2;
}

/** Canonical schema version for published Resonance Card public signing keys. */
export const RESONANCE_CARD_KEYS_SCHEMA_V1 = "fluctara.resonance-card-keys.v1";

/** Prefix identifying compact signed Resonance Card verification tokens. */
export const CARD_TOKEN_PREFIX = "FLC1";

/** Evidence classification vocabulary matching Fluctara's claims policy. */
export type EvidenceTier = "established" | "preliminary" | "exploratory" | "artistic";

/** One public Ed25519 key published for client-side Resonance Card verification. */
export interface ResonanceCardKey {
  /** Key identifier referenced by signed cards (`kid`). */
  readonly key_id: string;
  /** Raw 32-byte Ed25519 public key encoded as unpadded base64url (43 chars). */
  readonly public_key_base64url: string;
}

/** Published versioned key set and explicit revocation list for Resonance Cards. */
export interface ResonanceCardKeySet {
  /** Schema identifier (`fluctara.resonance-card-keys.v1`). */
  readonly schema_version: typeof RESONANCE_CARD_KEYS_SCHEMA_V1;
  /** Active and retained public verification keys. */
  readonly keys: readonly ResonanceCardKey[];
  /** Revoked key IDs whose signatures must always fail closed. */
  readonly revoked_key_ids: readonly string[];
}

/** Signed non-PHI metadata carried identically by PNG chunks and QR/short-code tokens. */
export interface ResonanceCardPayload {
  /** Schema integer version (`1`). */
  readonly v: 1;
  /** 16-hex unique card identifier (never linked to an account ID). */
  readonly id: string;
  /** Signing key identifier (`kid`). */
  readonly kid: string;
  /** Programme or study title (preserving traditional/esoteric names). */
  readonly p: string;
  /** Evidence classification tier. */
  readonly ev: EvidenceTier;
  /** Session duration in whole seconds. */
  readonly d: number;
  /** Mathematical cymatic wavefield kind. */
  readonly k: "chladni" | "faraday" | "lissajous" | "oscilloscope" | "spectrum" | "scpn";
  /** Colour palette name. */
  readonly pal: Palette;
  /** UTC ISO-8601 issue timestamp. */
  readonly at: string;
  /** Optional non-PHI descriptive summary. */
  readonly note?: string;
}

/** Request payload for minting a signed Cymatic Resonance Card on the server. */
export interface ResonanceCardRequest {
  /** Schema version (`fluctara.resonance-card.v1`). */
  readonly schema_version: typeof RESONANCE_CARD_SCHEMA_V1;
  /** Programme title shown on the card. */
  readonly programme_title: string;
  /** Evidence tier shown on the card. */
  readonly evidence_tier: EvidenceTier;
  /** Session duration in seconds (`1..86400`). */
  readonly duration_seconds: number;
  /** Mathematical cymatic study specification. */
  readonly study: Study;
  /** Colour scheme used for rendering. */
  readonly colour_scheme: Palette;
  /** Optional non-PHI summary (`<= 80` chars). */
  readonly summary?: string;
  /** Card width in pixels (`512..1024`). */
  readonly width?: number;
  /** Card height in pixels (`640..1280`). */
  readonly height?: number;
}

/** Server response for a newly minted signed Cymatic Resonance Card. */
export interface ResonanceCardResponse {
  /** Schema version. */
  readonly schema_version: typeof RESONANCE_CARD_SCHEMA_V1;
  /** 16-hex card identifier. */
  readonly card_id: string;
  /** Signing key identifier. */
  readonly key_id: string;
  /** Re-encode-surviving compact token (`FLC1.<payload>.<sig>`). */
  readonly verification_token: string;
  /** Static verifier URL carrying the signed token in the URL fragment (`#c=...`). */
  readonly verification_url: string;
  /** Canonical signed non-PHI payload. */
  readonly payload: ResonanceCardPayload;
  /** Numerical generator implementation used to render the wavefield. */
  readonly implementation: string;
  /** Encoded image format (`"png"`). */
  readonly image_format: "png";
  /** Rendered width in pixels. */
  readonly width: number;
  /** Rendered height in pixels. */
  readonly height: number;
  /** Lossless signed PNG encoded as base64. */
  readonly image_base64: string;
}

/** Fail-closed verification result for a PNG file or compact QR/short-code token. */
export interface CardVerificationResult {
  /** Whether signature, schema, non-revocation, and PII checks all passed. */
  readonly valid: boolean;
  /** Machine-readable rejection code when `valid` is `false`, otherwise `null`. */
  readonly reason: string | null;
  /** Verified signed payload when `valid` is `true`, otherwise `null`. */
  readonly payload: ResonanceCardPayload | null;
  /** Key identifier (`kid`) named by the card, when parseable. */
  readonly keyId: string | null;
  /** Verification path exercised (`"png_chunk"` or `"token"`). */
  readonly path: "png_chunk" | "token";
}

const KEY_ID_RE = /^[A-Za-z0-9._-]{1,32}$/;
const CARD_ID_RE = /^[0-9a-f]{16}$/;
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
const EVIDENCE_TIERS = new Set<string>(["established", "preliminary", "exploratory", "artistic"]);
const STUDY_KINDS = new Set<string>(["chladni", "faraday", "lissajous", "oscilloscope", "spectrum", "scpn"]);
const PALETTES = new Set<string>(["classic", "water", "golden", "thermal", "chakra", "scpn"]);
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CARD_TEXT_KEYWORD = "Fluctara resonance-card";
const CARD_ITXT_KEYWORD = "Fluctara resonance-card-utf8";

const FORBIDDEN_PRIVATE_KEYS = new Set([
  "email",
  "e_mail",
  "user_id",
  "userid",
  "account_id",
  "account",
  "phone",
  "telephone",
  "ip",
  "ip_address",
  "hrv",
  "rmssd",
  "sdnn",
  "eeg",
  "ecg",
  "ekg",
  "emg",
  "heart_rate",
  "spo2",
  "glucose",
  "dob",
  "date_of_birth",
  "ssn",
  "address",
  "patient",
  "patient_id",
  "biometric",
  "biometrics",
  "bearer",
  "password",
  "secret",
]);

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
const PHONE_RE = /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/;
const BIOMETRIC_VALUE_RE = /\b(?:hrv|rmssd|sdnn|eeg|ecg|ekg|emg|spo2|glucose|patient|user_id)\b|\b\d+(?:\.\d+)?\s*(?:bpm|µv|uv)\b/i;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = CRC32_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function decodeBase64Url(value: string, expectedLength?: number): Uint8Array<ArrayBuffer> {
  if (!BASE64URL_RE.test(value) || value.length % 4 === 1) {
    throw new Error("Malformed base64url");
  }
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const decoded = Uint8Array.from(atob(padded), (ch) => ch.charCodeAt(0));
  if (expectedLength !== undefined && decoded.length !== expectedLength) {
    throw new Error("Unexpected decoded length");
  }
  return decoded;
}

/** Recursively scan any value for forbidden PII, account IDs, or biometric fields. */
export function scanPrivateFields(value: unknown, path = "$"): string[] {
  const findings: string[] = [];
  if (typeof value === "string") {
    if (EMAIL_RE.test(value)) findings.push(`email address detected at ${path}`);
    if (IPV4_RE.test(value)) findings.push(`IPv4 address detected at ${path}`);
    if (PHONE_RE.test(value)) findings.push(`phone number detected at ${path}`);
    if (BIOMETRIC_VALUE_RE.test(value)) findings.push(`biometric or private marker detected at ${path}`);
    return findings;
  }
  if (Array.isArray(value)) {
    value.forEach((item, idx) => findings.push(...scanPrivateFields(item, `${path}[${idx}]`)));
    return findings;
  }
  const obj = asObject(value);
  if (obj) {
    for (const [k, v] of Object.entries(obj)) {
      if (FORBIDDEN_PRIVATE_KEYS.has(k.trim().toLowerCase())) {
        findings.push(`forbidden private key at ${path}.${k}`);
      }
      findings.push(...scanPrivateFields(v, `${path}.${k}`));
    }
  }
  return findings;
}

/** Parse and validate a published Resonance Card Ed25519 key set, failing closed to `null`. */
export function parseResonanceCardKeySet(value: unknown): ResonanceCardKeySet | null {
  const obj = asObject(value);
  if (!obj || obj.schema_version !== RESONANCE_CARD_KEYS_SCHEMA_V1 || !Array.isArray(obj.keys)) {
    return null;
  }
  const keys: ResonanceCardKey[] = [];
  for (const item of obj.keys) {
    const entry = asObject(item);
    if (
      !entry ||
      typeof entry.key_id !== "string" ||
      !KEY_ID_RE.test(entry.key_id) ||
      typeof entry.public_key_base64url !== "string" ||
      entry.public_key_base64url.length !== 43 ||
      !BASE64URL_RE.test(entry.public_key_base64url)
    ) {
      return null;
    }
    keys.push({ key_id: entry.key_id, public_key_base64url: entry.public_key_base64url });
  }
  const rawRevoked = obj.revoked_key_ids ?? [];
  if (!Array.isArray(rawRevoked)) return null;
  const revoked: string[] = [];
  for (const item of rawRevoked) {
    if (typeof item !== "string" || !KEY_ID_RE.test(item)) return null;
    revoked.push(item);
  }
  return {
    schema_version: RESONANCE_CARD_KEYS_SCHEMA_V1,
    keys,
    revoked_key_ids: revoked,
  };
}

function parsePayloadObject(raw: unknown): ResonanceCardPayload | null {
  const obj = asObject(raw);
  if (!obj) return null;
  const allowedKeys = new Set(["v", "id", "kid", "p", "ev", "d", "k", "pal", "at", "note"]);
  for (const key of Object.keys(obj)) {
    if (!allowedKeys.has(key)) return null;
  }
  if (
    obj.v !== 1 ||
    typeof obj.id !== "string" ||
    !CARD_ID_RE.test(obj.id) ||
    typeof obj.kid !== "string" ||
    !KEY_ID_RE.test(obj.kid) ||
    typeof obj.p !== "string" ||
    obj.p.length < 1 ||
    obj.p.length > 64 ||
    typeof obj.ev !== "string" ||
    !EVIDENCE_TIERS.has(obj.ev) ||
    typeof obj.d !== "number" ||
    !Number.isSafeInteger(obj.d) ||
    obj.d < 1 ||
    obj.d > 86_400 ||
    typeof obj.k !== "string" ||
    !STUDY_KINDS.has(obj.k) ||
    typeof obj.pal !== "string" ||
    !PALETTES.has(obj.pal) ||
    typeof obj.at !== "string" ||
    obj.at.length < 20 ||
    obj.at.length > 32
  ) {
    return null;
  }
  if (obj.note !== undefined && (typeof obj.note !== "string" || obj.note.length > 80)) {
    return null;
  }
  return obj as unknown as ResonanceCardPayload;
}

/** Extract the compact `FLC1.<payload>.<sig>` token from either a full URL or raw token string. */
export function extractTokenFromInput(tokenOrUrl: string): string {
  const trimmed = tokenOrUrl.trim();
  const idx = trimmed.indexOf("#c=");
  return idx >= 0 ? trimmed.slice(idx + 3).trim() : trimmed;
}

/**
 * Verify a compact `FLC1.<payload>.<sig>` Resonance Card token or verifier URL locally via WebCrypto Ed25519.
 */
export async function verifyResonanceCardToken(
  tokenOrUrl: string,
  keySet: ResonanceCardKeySet,
  path: "png_chunk" | "token" = "token",
): Promise<CardVerificationResult> {
  const token = extractTokenFromInput(tokenOrUrl);
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== CARD_TOKEN_PREFIX) {
    return { valid: false, reason: "malformed_token", payload: null, keyId: null, path };
  }
  let payloadBytes: Uint8Array<ArrayBuffer>;
  let sigBytes: Uint8Array<ArrayBuffer>;
  let rawObj: unknown;
  try {
    payloadBytes = decodeBase64Url(parts[1]);
    sigBytes = decodeBase64Url(parts[2], 64);
    rawObj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes));
  } catch {
    return { valid: false, reason: "malformed_payload", payload: null, keyId: null, path };
  }
  const payload = parsePayloadObject(rawObj);
  if (!payload) {
    return { valid: false, reason: "malformed_payload", payload: null, keyId: null, path };
  }
  if (scanPrivateFields(rawObj).length > 0) {
    return { valid: false, reason: "private_data_rejected", payload: null, keyId: payload.kid, path };
  }
  if (keySet.revoked_key_ids.includes(payload.kid)) {
    return { valid: false, reason: "key_revoked", payload: null, keyId: payload.kid, path };
  }
  const key = keySet.keys.find((candidate) => candidate.key_id === payload.kid);
  if (!key) {
    return { valid: false, reason: "unknown_key", payload: null, keyId: payload.kid, path };
  }
  try {
    const publicKey = await crypto.subtle.importKey(
      "raw",
      decodeBase64Url(key.public_key_base64url, 32),
      { name: "Ed25519" },
      false,
      ["verify"],
    );
    const ok = await crypto.subtle.verify({ name: "Ed25519" }, publicKey, sigBytes, payloadBytes);
    if (!ok) {
      return { valid: false, reason: "invalid_signature", payload: null, keyId: payload.kid, path };
    }
  } catch {
    return { valid: false, reason: "invalid_signature", payload: null, keyId: payload.kid, path };
  }
  return { valid: true, reason: null, payload, keyId: payload.kid, path };
}

/** Verify a raw Resonance Card PNG file locally by checking PNG CRCs, `tEXt`/`iTXt` chunks, and Ed25519 signature. */
export async function verifyResonanceCardPng(
  pngBytes: Uint8Array,
  keySet: ResonanceCardKeySet,
): Promise<CardVerificationResult> {
  if (pngBytes.length < 8 || !PNG_SIGNATURE.every((b, i) => pngBytes[i] === b)) {
    return { valid: false, reason: "corrupt_png", payload: null, keyId: null, path: "png_chunk" };
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const view = new DataView(pngBytes.buffer, pngBytes.byteOffset, pngBytes.byteLength);
  let pos = 8;
  let seenIend = false;
  let textEnv: string | null = null;
  let itxtEnv: string | null = null;

  while (pos < pngBytes.length) {
    if (pos + 12 > pngBytes.length) {
      return { valid: false, reason: "corrupt_png", payload: null, keyId: null, path: "png_chunk" };
    }
    const len = view.getUint32(pos, false);
    const kindEnd = pos + 8;
    const dataEnd = kindEnd + len;
    const crcEnd = dataEnd + 4;
    if (crcEnd > pngBytes.length) {
      return { valid: false, reason: "corrupt_png", payload: null, keyId: null, path: "png_chunk" };
    }
    const storedCrc = view.getUint32(dataEnd, false);
    if (crc32(pngBytes.subarray(pos + 4, dataEnd)) !== storedCrc) {
      return { valid: false, reason: "corrupt_png", payload: null, keyId: null, path: "png_chunk" };
    }
    const kind = String.fromCharCode(
      pngBytes[pos + 4],
      pngBytes[pos + 5],
      pngBytes[pos + 6],
      pngBytes[pos + 7],
    );
    const data = pngBytes.subarray(kindEnd, dataEnd);
    if (kind === "tEXt") {
      const nul = data.indexOf(0);
      if (nul > 0) {
        try {
          if (decoder.decode(data.subarray(0, nul)) === CARD_TEXT_KEYWORD) {
            textEnv = decoder.decode(data.subarray(nul + 1));
          }
        } catch {
          return { valid: false, reason: "malformed_metadata_chunk", payload: null, keyId: null, path: "png_chunk" };
        }
      }
    } else if (kind === "iTXt") {
      const nul = data.indexOf(0);
      if (nul > 0 && nul + 5 <= data.length) {
        try {
          if (decoder.decode(data.subarray(0, nul)) === CARD_ITXT_KEYWORD) {
            const compFlag = data[nul + 1];
            const compMethod = data[nul + 2];
            const langEnd = data.indexOf(0, nul + 3);
            const transEnd = langEnd >= 0 ? data.indexOf(0, langEnd + 1) : -1;
            if (compFlag !== 0 || compMethod !== 0 || transEnd < 0) {
              return { valid: false, reason: "malformed_metadata_chunk", payload: null, keyId: null, path: "png_chunk" };
            }
            itxtEnv = decoder.decode(data.subarray(transEnd + 1));
          }
        } catch {
          return { valid: false, reason: "malformed_metadata_chunk", payload: null, keyId: null, path: "png_chunk" };
        }
      }
    }
    pos = crcEnd;
    if (kind === "IEND") {
      seenIend = true;
      break;
    }
  }
  if (!seenIend) {
    return { valid: false, reason: "corrupt_png", payload: null, keyId: null, path: "png_chunk" };
  }
  if (textEnv === null && itxtEnv === null) {
    return { valid: false, reason: "missing_card_metadata", payload: null, keyId: null, path: "png_chunk" };
  }
  if (textEnv !== null && itxtEnv !== null && textEnv !== itxtEnv) {
    return { valid: false, reason: "mismatched_metadata_chunks", payload: null, keyId: null, path: "png_chunk" };
  }
  const chosen = textEnv ?? itxtEnv!;
  let envObj: Record<string, unknown> | null;
  try {
    envObj = asObject(JSON.parse(chosen));
  } catch {
    return { valid: false, reason: "malformed_metadata_chunk", payload: null, keyId: null, path: "png_chunk" };
  }
  if (!envObj || envObj.schema_version !== RESONANCE_CARD_SCHEMA_V1 || typeof envObj.verification_token !== "string") {
    return { valid: false, reason: "unsupported_schema", payload: null, keyId: null, path: "png_chunk" };
  }
  if (scanPrivateFields(envObj).length > 0) {
    return { valid: false, reason: "private_data_rejected", payload: null, keyId: null, path: "png_chunk" };
  }
  return verifyResonanceCardToken(envObj.verification_token, keySet, "png_chunk");
}

/** Fetch the public Ed25519 Resonance Card verification key set anonymously (zero cookies, zero tracking). */
export async function fetchResonanceCardKeys(signal?: AbortSignal): Promise<ResonanceCardKeySet> {
  const res = await fetch(`${API_BASE}/api/v1/cymatics/cards/keys`, {
    method: "GET",
    credentials: "omit",
    signal,
  });
  if (!res.ok) {
    throw new Error(`The verification keys could not be loaded. ${refusalText(res.status)}`);
  }
  const parsed = parseResonanceCardKeySet(await res.json());
  if (!parsed) {
    throw new Error("Verification key set response was malformed");
  }
  return parsed;
}

/** Request an authenticated signed Cymatic Resonance Card PNG and verification token from the server. */
export async function mintResonanceCard(
  request: ResonanceCardRequest,
  signal?: AbortSignal,
): Promise<ResonanceCardResponse> {
  const leaks = scanPrivateFields({
    programme_title: request.programme_title,
    summary: request.summary,
  });
  if (leaks.length > 0) {
    throw new Error(`Private or biometric text cannot be placed on a shareable card: ${leaks[0]}`);
  }
  return authenticatedJson<ResonanceCardResponse>("/api/v1/cymatics/cards", {
    method: "POST",
    body: JSON.stringify(request),
    signal,
  });
}
