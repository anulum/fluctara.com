// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Encrypted offline paid-asset custody

import { sha256Hex, type AssetPassport, type VerifiedDownload } from "./commerce";

/** IndexedDB database name storing encrypted offline assets for this browser. */
export const OFFLINE_VAULT_DB_NAME = "fluctara-offline-vault-v1";
/** Local storage marker recording an unfinished offline-vault deletion waiting for retry. */
export const VAULT_CLEANUP_PENDING_KEY = "fluctara.offline-vault.cleanup-pending.v1";
const DB_NAME = OFFLINE_VAULT_DB_NAME;
const STORE_NAME = "assets";
const KDF_ITERATIONS = 250_000;
const openDbs = new Set<IDBDatabase>();
const cleanupListeners = new Set<() => void>();
let cleanupPending = false;
let channel: BroadcastChannel | null = null;
let activeDelete: { idb: IDBFactory; promise: Promise<boolean>; blocked: boolean } | null = null;
const BLOCKED_PROBE_MS = 120;

function readPendingFlag(): boolean {
  if (typeof window === "undefined") return cleanupPending;
  try {
    return window.localStorage.getItem(VAULT_CLEANUP_PENDING_KEY) === "1" || cleanupPending;
  } catch {
    return cleanupPending;
  }
}

function setCleanupPending(next: boolean): void {
  cleanupPending = next;
  if (typeof window !== "undefined") {
    try {
      if (next) window.localStorage.setItem(VAULT_CLEANUP_PENDING_KEY, "1");
      else window.localStorage.removeItem(VAULT_CLEANUP_PENDING_KEY);
    } catch {
      /* storage unavailable */
    }
  }
  cleanupListeners.forEach((fn) => fn());
}

function closeOpenDbs(): void {
  for (const db of openDbs) {
    openDbs.delete(db);
    db.close();
  }
}

function ensureVaultChannel(): BroadcastChannel | null {
  if (channel || typeof BroadcastChannel === "undefined") return channel;
  channel = new BroadcastChannel("fluctara:offline-vault");
  channel.onmessage = (e) => {
    if (e.data === "close") closeOpenDbs();
  };
  return channel;
}

/** Return whether an offline-vault deletion is still waiting on another tab or retry. */
export function isVaultCleanupPending(): boolean {
  return readPendingFlag();
}

/** Subscribe to changes in the pending offline-vault cleanup state. */
export function subscribeVaultCleanup(listener: () => void): () => void {
  cleanupListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key === VAULT_CLEANUP_PENDING_KEY) {
      cleanupPending = e.newValue === "1";
      listener();
    }
  };
  if (typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    cleanupListeners.delete(listener);
    if (typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

/** Honest offline licence notice retained beside every encrypted asset. */
export const OFFLINE_NOTICE =
  "Offline access is a last-verified purchase snapshot, not proof of current entitlement. Reconnect to refresh refunds, revocations, migrations, and safety notices.";

/** JSON-safe encrypted asset record stored in account-controlled browser custody. */
export interface OfflineVaultRecord {
  /** Record schema identifier. */
  schema: "fluctara.offline-vault.v1";
  /** Entitlement that allowed the asset to be kept offline. */
  entitlement_id: string;
  /** When the entitlement was last verified online (ISO 8601). */
  entitlement_last_verified_at: string;
  /** Notice shown with every offline copy. */
  offline_notice: typeof OFFLINE_NOTICE;
  /** Verified passport of the sealed asset. */
  asset: AssetPassport;
  /** Key derivation that turns the passphrase into the encryption key. */
  kdf: {
    /** Key derivation function. */
    name: "PBKDF2";
    /** Hash the derivation uses. */
    hash: "SHA-256";
    /** Derivation iteration count. */
    iterations: number;
    /** Random salt, base64-encoded. */
    salt_base64: string;
  };
  /** Authenticated cipher that sealed the asset. */
  cipher: {
    /** Cipher name. */
    name: "AES-GCM";
    /** Random initialisation vector, base64-encoded. */
    iv_base64: string;
  };
  /** The sealed asset bytes, base64-encoded. */
  ciphertext_base64: string;
}

/** Verify, encrypt, and serialise one asset without retaining the passphrase. */
export async function sealOfflineAsset(
  passphrase: string,
  entitlementId: string,
  download: VerifiedDownload,
): Promise<OfflineVaultRecord> {
  validatePassphrase(passphrase);
  if (!entitlementId.trim()) throw new Error("Entitlement identity is required");
  const digest = await sha256Hex(download.bytes);
  if (digest !== download.asset.artifact_sha256) {
    throw new Error("Offline vault refused bytes that do not match the asset passport");
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const metadata: Omit<OfflineVaultRecord, "ciphertext_base64"> = {
    schema: "fluctara.offline-vault.v1" as const,
    entitlement_id: entitlementId,
    entitlement_last_verified_at: download.verified_at,
    offline_notice: OFFLINE_NOTICE,
    asset: download.asset,
    kdf: {
      name: "PBKDF2" as const,
      hash: "SHA-256" as const,
      iterations: KDF_ITERATIONS,
      salt_base64: toBase64(salt),
    },
    cipher: {
      name: "AES-GCM" as const,
      iv_base64: toBase64(iv),
    },
  };
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: arrayBuffer(iv), additionalData: aad(metadata) },
    key,
    download.bytes.slice().buffer,
  );
  return { ...metadata, ciphertext_base64: toBase64(new Uint8Array(ciphertext)) };
}

/** Decrypt and re-verify one offline record before returning playable bytes. */
export async function openOfflineAsset(
  passphrase: string,
  record: OfflineVaultRecord,
): Promise<VerifiedDownload> {
  validateRecord(record);
  const salt = fromBase64(record.kdf.salt_base64);
  const iv = fromBase64(record.cipher.iv_base64);
  const key = await deriveKey(passphrase, salt);
  const metadata = metadataOf(record);
  let plaintext: ArrayBuffer;
  try {
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: arrayBuffer(iv), additionalData: aad(metadata) },
      key,
      arrayBuffer(fromBase64(record.ciphertext_base64)),
    );
  } catch {
    throw new Error("Offline vault could not authenticate this passphrase or record");
  }
  const bytes = new Uint8Array(plaintext);
  if ((await sha256Hex(bytes)) !== record.asset.artifact_sha256) {
    throw new Error("Offline vault plaintext does not match its asset passport");
  }
  return {
    asset: record.asset,
    bytes,
    verified_at: record.entitlement_last_verified_at,
  };
}

/** IndexedDB adapter for encrypted records; it never sees plaintext or passphrases. */
async function withDb<T>(fn: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDatabase();
  try {
    return await fn(db);
  } finally {
    openDbs.delete(db);
    db.close();
  }
}

/** IndexedDB store of sealed offline assets, keyed by asset SHA-256; every record is validated on the way in and out. */
export class BrowserOfflineVault {
  /** Store or replace one sealed record after validating it. */
  async put(record: OfflineVaultRecord): Promise<void> {
    validateRecord(record);
    await withDb((db) => transactionDone(db, "readwrite", (store) => store.put(record)));
  }

  /** Read the record sealed for `assetSha256`, or `null` when none is stored. */
  async get(assetSha256: string): Promise<OfflineVaultRecord | null> {
    const value = await withDb((db) =>
      requestResult<OfflineVaultRecord | undefined>(
        db.transaction(STORE_NAME).objectStore(STORE_NAME).get(assetSha256),
      ),
    );
    if (value) validateRecord(value);
    return value ?? null;
  }

  /** Every stored record, validated and ordered by asset id. */
  async list(): Promise<OfflineVaultRecord[]> {
    const values = await withDb((db) =>
      requestResult<OfflineVaultRecord[]>(
        db.transaction(STORE_NAME).objectStore(STORE_NAME).getAll(),
      ),
    );
    values.forEach(validateRecord);
    return values.sort((left, right) =>
      left.asset.asset_id.localeCompare(right.asset.asset_id),
    );
  }

  /** Delete the record sealed for `assetSha256`; deleting an absent one changes nothing. */
  async remove(assetSha256: string): Promise<void> {
    await withDb((db) =>
      transactionDone(db, "readwrite", (store) => store.delete(assetSha256)),
    );
  }

  /** Delete every stored record. */
  async clear(): Promise<void> {
    await withDb((db) => transactionDone(db, "readwrite", (store) => store.clear()));
  }
}

function broadcastCloseRequest(): void {
  closeOpenDbs();
  try {
    ensureVaultChannel()?.postMessage("close");
  } catch {
    /* channel closed */
  }
}

function awaitBoundedDelete(entry: { promise: Promise<boolean>; blocked: boolean }): Promise<boolean> {
  return new Promise<boolean>((resolve, reject) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      entry.blocked = true;
      setCleanupPending(true);
      reject(new Error("Offline vault deletion is blocked by another tab"));
    }, BLOCKED_PROBE_MS);
    entry.promise.then(
      (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(ok);
      },
      (err) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/** Delete the encrypted offline vault database with single-flight coordination across tabs. */
export async function clearOfflineVault(): Promise<boolean> {
  if (typeof indexedDB === "undefined") {
    setCleanupPending(false);
    return false;
  }
  broadcastCloseRequest();
  if (activeDelete && activeDelete.idb === indexedDB) {
    return awaitBoundedDelete(activeDelete);
  }
  let resolveNative!: (ok: boolean) => void;
  let rejectNative!: (err: unknown) => void;
  const nativePromise = new Promise<boolean>((res, rej) => {
    resolveNative = res;
    rejectNative = rej;
  });
  // Keep unhandled rejections quiet when a caller already settled via onblocked/timeout.
  void nativePromise.catch(() => undefined);
  const entry = { idb: indexedDB, promise: nativePromise, blocked: false };
  activeDelete = entry;

  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      entry.blocked = true;
      setCleanupPending(true);
      reject(new Error("Offline vault deletion is blocked by another tab"));
    }, BLOCKED_PROBE_MS);
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => {
      clearTimeout(timer);
      if (activeDelete === entry) activeDelete = null;
      setCleanupPending(false);
      resolveNative(true);
      if (!settled) {
        settled = true;
        resolve(true);
      }
    };
    request.onerror = () => {
      clearTimeout(timer);
      if (activeDelete === entry) activeDelete = null;
      setCleanupPending(true);
      const err = request.error ?? new Error("Offline vault could not be deleted");
      rejectNative(err);
      if (!settled) {
        settled = true;
        reject(err);
      }
    };
    request.onblocked = () => {
      clearTimeout(timer);
      entry.blocked = true;
      setCleanupPending(true);
      if (!settled) {
        settled = true;
        reject(new Error("Offline vault deletion is blocked by another tab"));
      }
    };
  });
}

/** Retry a blocked offline-vault deletion with bounded settlement while native completion stays active. */
export async function retryOfflineVaultCleanup(maxAttempts = 2): Promise<boolean> {
  for (let i = 0; i < maxAttempts; i += 1) {
    try {
      await clearOfflineVault();
      return true;
    } catch {
      if (i + 1 < maxAttempts) {
        await new Promise((r) => setTimeout(r, 30));
      }
    }
  }
  return false;
}

function validatePassphrase(passphrase: string): void {
  if (passphrase.length < 12) {
    throw new Error("Offline vault passphrase must contain at least 12 characters");
  }
}

function validateRecord(record: OfflineVaultRecord): void {
  if (
    record.schema !== "fluctara.offline-vault.v1" ||
    record.offline_notice !== OFFLINE_NOTICE ||
    record.kdf.name !== "PBKDF2" ||
    record.kdf.hash !== "SHA-256" ||
    record.kdf.iterations !== KDF_ITERATIONS ||
    record.cipher.name !== "AES-GCM" ||
    !/^[0-9a-f]{64}$/.test(record.asset.artifact_sha256)
  ) {
    throw new Error("Offline vault record violates the custody contract");
  }
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  validatePassphrase(passphrase);
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: arrayBuffer(salt),
      iterations: KDF_ITERATIONS,
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

function metadataOf(
  record: OfflineVaultRecord,
): Omit<OfflineVaultRecord, "ciphertext_base64"> {
  return {
    schema: record.schema,
    entitlement_id: record.entitlement_id,
    entitlement_last_verified_at: record.entitlement_last_verified_at,
    offline_notice: record.offline_notice,
    asset: record.asset,
    kdf: record.kdf,
    cipher: record.cipher,
  };
}

function aad(metadata: Omit<OfflineVaultRecord, "ciphertext_base64">): ArrayBuffer {
  return Uint8Array.from(new TextEncoder().encode(JSON.stringify(metadata))).buffer;
}

function arrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return Uint8Array.from(bytes).buffer;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  let binary: string;
  try {
    binary = atob(value);
  } catch {
    throw new Error("Offline vault record contains invalid base64");
  }
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Encrypted offline custody is unavailable in this browser"));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, {
          keyPath: "asset.artifact_sha256",
        });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      ensureVaultChannel();
      openDbs.add(db);
      db.onversionchange = () => {
        openDbs.delete(db);
        db.close();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error ?? new Error("Offline vault could not open"));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Offline vault request failed"));
  });
}

function transactionDone(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  mutate: (store: IDBObjectStore) => IDBRequest,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE_NAME, mode);
    mutate(transaction.objectStore(STORE_NAME));
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("Offline vault failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("Offline vault aborted"));
  });
}
