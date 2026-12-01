// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Encrypted offline vault tests

import { webcrypto } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { sha256Hex, type VerifiedDownload } from "./commerce";
import {
  BrowserOfflineVault,
  clearOfflineVault,
  isVaultCleanupPending,
  retryOfflineVaultCleanup,
  subscribeVaultCleanup,
  VAULT_CLEANUP_PENDING_KEY,
  OFFLINE_NOTICE,
  openOfflineAsset,
  sealOfflineAsset,
  type OfflineVaultRecord,
} from "./offline-vault";

beforeAll(() => {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
});

afterEach(() => vi.restoreAllMocks());

async function download(): Promise<VerifiedDownload> {
  const bytes = new TextEncoder().encode("offline encrypted protocol payload");
  return {
    asset: {
      asset_id: "asset-offline",
      programme_id: "programme-offline",
      programme_version: "1.0.0",
      role: "source_master",
      artifact_sha256: await sha256Hex(bytes),
      media_type: "audio/flac",
      byte_length: bytes.byteLength,
      codec: null,
      locale: null,
    },
    bytes,
    verified_at: "2026-08-09T02:00:00Z",
  };
}

describe("offline vault", () => {
  it("encrypts with passphrase custody and re-verifies decrypted bytes", async () => {
    const source = await download();
    const record = await sealOfflineAsset(
      "correct horse battery staple",
      "entitlement-one",
      source,
    );
    expect(record.ciphertext_base64).not.toContain("offline encrypted protocol payload");
    expect(record.offline_notice).toBe(OFFLINE_NOTICE);
    expect(record.kdf.iterations).toBe(250_000);
    const opened = await openOfflineAsset("correct horse battery staple", record);
    expect(Array.from(opened.bytes)).toEqual(Array.from(source.bytes));
    expect(opened.asset.artifact_sha256).toBe(source.asset.artifact_sha256);
  });

  it("rejects weak or incorrect passphrases and tampered records", async () => {
    const source = await download();
    await expect(sealOfflineAsset("short", "entitlement-one", source)).rejects.toThrow(
      "at least 12",
    );
    const record = await sealOfflineAsset(
      "correct horse battery staple",
      "entitlement-one",
      source,
    );
    await expect(openOfflineAsset("wrong passphrase value", record)).rejects.toThrow(
      "authenticate",
    );
    const tampered = { ...record, offline_notice: "changed" as typeof OFFLINE_NOTICE };
    await expect(openOfflineAsset("correct horse battery staple", tampered)).rejects.toThrow(
      "custody contract",
    );
    await expect(
      sealOfflineAsset("correct horse battery staple", "  ", source),
    ).rejects.toThrow("Entitlement identity");
  });

  it("refuses plaintext that did not pass passport verification", async () => {
    const source = await download();
    source.asset.artifact_sha256 = "0".repeat(64);
    await expect(
      sealOfflineAsset("correct horse battery staple", "entitlement-one", source),
    ).rejects.toThrow("do not match");
  });

  it("fails honestly when IndexedDB custody is unavailable", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    Object.defineProperty(globalThis, "indexedDB", { value: undefined, configurable: true });
    await expect(new BrowserOfflineVault().list()).rejects.toThrow("unavailable");
    if (descriptor) Object.defineProperty(globalThis, "indexedDB", descriptor);
  });

  it("stores, sorts, retrieves, removes, and clears encrypted IndexedDB records", async () => {
    const records = new Map<string, Awaited<ReturnType<typeof sealOfflineAsset>>>();
    const objectStore = (transaction: Record<string, unknown>) => ({
      put: (record: Awaited<ReturnType<typeof sealOfflineAsset>>) => {
        records.set(record.asset.artifact_sha256, record);
        queueMicrotask(() => (transaction.oncomplete as (() => void) | null)?.());
        return {};
      },
      get: (key: string) => request(records.get(key)),
      getAll: () => request([...records.values()]),
      delete: (key: string) => {
        records.delete(key);
        queueMicrotask(() => (transaction.oncomplete as (() => void) | null)?.());
        return {};
      },
      clear: () => {
        records.clear();
        queueMicrotask(() => (transaction.oncomplete as (() => void) | null)?.());
        return {};
      },
    });
    const db = {
      objectStoreNames: { contains: () => false },
      createObjectStore: vi.fn(),
      close: vi.fn(),
      transaction: vi.fn(() => {
        const transaction: Record<string, unknown> = {
          oncomplete: null,
          onerror: null,
          onabort: null,
        };
        transaction.objectStore = () => objectStore(transaction);
        return transaction;
      }),
    };
    const openRequest: Record<string, unknown> = { result: db, error: null };
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open: vi.fn(() => {
          queueMicrotask(() => {
            (openRequest.onupgradeneeded as (() => void) | null)?.();
            (openRequest.onsuccess as (() => void) | null)?.();
          });
          return openRequest;
        }),
      },
    });
    const first = await sealOfflineAsset(
      "correct horse battery staple",
      "entitlement-one",
      await download(),
    );
    const second = {
      ...first,
      asset: {
        ...first.asset,
        asset_id: "asset-a",
        artifact_sha256: "b".repeat(64),
      },
    };
    const vault = new BrowserOfflineVault();
    await vault.put(first);
    await vault.put(second);
    expect(db.createObjectStore).toHaveBeenCalledWith("assets", {
      keyPath: "asset.artifact_sha256",
    });
    expect((await vault.list()).map((record) => record.asset.asset_id)).toEqual([
      "asset-a",
      "asset-offline",
    ]);
    await expect(vault.get(first.asset.artifact_sha256)).resolves.toEqual(first);
    await expect(vault.get("f".repeat(64))).resolves.toBeNull();
    await vault.remove(second.asset.artifact_sha256);
    expect(await vault.list()).toHaveLength(1);
    await vault.clear();
    expect(await vault.list()).toEqual([]);
    expect(db.close).toHaveBeenCalled();
  });

  it("rejects invalid base64 and IndexedDB open failures", async () => {
    const record = await sealOfflineAsset(
      "correct horse battery staple",
      "entitlement-one",
      await download(),
    );
    await expect(
      openOfflineAsset("correct horse battery staple", {
        ...record,
        kdf: { ...record.kdf, salt_base64: "%%%" },
      }),
    ).rejects.toThrow("invalid base64");

    const openRequest: Record<string, unknown> = {
      error: new Error("open failed"),
    };
    Object.defineProperty(globalThis, "indexedDB", {
      configurable: true,
      value: {
        open: () => {
          queueMicrotask(() => (openRequest.onerror as (() => void) | null)?.());
          return openRequest;
        },
      },
    });
    await expect(new BrowserOfflineVault().list()).rejects.toThrow("open failed");

    openRequest.error = null;
    await expect(new BrowserOfflineVault().list()).rejects.toThrow("could not open");
  });

  it("rejects authenticated plaintext that differs from its declared passport", async () => {
    const record = await mismatchedEncryptedRecord();
    await expect(openOfflineAsset("correct horse battery staple", record)).rejects.toThrow(
      "plaintext does not match",
    );
  });

  it("handles an existing store and rejects request, transaction, and abort failures", async () => {
    installIndexedDbFailure("request", new Error("request broke"), true);
    await expect(new BrowserOfflineVault().list()).rejects.toThrow("request broke");

    installIndexedDbFailure("request", null, true);
    await expect(new BrowserOfflineVault().list()).rejects.toThrow("request failed");

    const record = await sealOfflineAsset(
      "correct horse battery staple",
      "entitlement-one",
      await download(),
    );
    installIndexedDbFailure("transaction", new Error("transaction broke"));
    await expect(new BrowserOfflineVault().put(record)).rejects.toThrow("transaction broke");

    installIndexedDbFailure("transaction", null);
    await expect(new BrowserOfflineVault().put(record)).rejects.toThrow("Offline vault failed");

    installIndexedDbFailure("abort", null);
    await expect(new BrowserOfflineVault().put(record)).rejects.toThrow("Offline vault aborted");
  });
  it("closes open connections on versionchange and clears pending state when a blocked delete finishes", async () => {
    localStorage.clear();
    const events: boolean[] = [];
    const unsub = subscribeVaultCleanup(() => events.push(isVaultCleanupPending()));

    const req: { onblocked?: () => void; onsuccess?: () => void } = {};
    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        queueMicrotask(() => req.onblocked?.());
        return req;
      }),
    });

    await expect(clearOfflineVault()).rejects.toThrow(/blocked by another tab/i);
    expect(isVaultCleanupPending()).toBe(true);
    expect(localStorage.getItem(VAULT_CLEANUP_PENDING_KEY)).toBe("1");

    // Simulate the blocking tab releasing its handle so the queued delete succeeds.
    req.onsuccess?.();
    expect(isVaultCleanupPending()).toBe(false);
    expect(localStorage.getItem(VAULT_CLEANUP_PENDING_KEY)).toBeNull();
    expect(events).toEqual([true, false]);

    // Bounded retry joins the single active deleteDatabase request and succeeds once the blocker closes.
    let calls = 0;
    vi.stubGlobal("indexedDB", {
      deleteDatabase: vi.fn(() => {
        calls += 1;
        const r: { onblocked?: () => void; onsuccess?: () => void } = {};
        queueMicrotask(() => r.onblocked?.());
        setTimeout(() => r.onsuccess?.(), 50);
        return r;
      }),
    });
    await expect(retryOfflineVaultCleanup(2)).resolves.toBe(true);
    expect(calls).toBe(1);
    expect(isVaultCleanupPending()).toBe(false);
    unsub();
    vi.unstubAllGlobals();
  });
  it("coordinates a single active deleteDatabase request and settles bounded retry promptly while native onsuccess still clears", async () => {
    localStorage.clear();
    const req: { onblocked?: () => void; onsuccess?: () => void } = {};
    const deleteDatabase = vi.fn(() => {
      queueMicrotask(() => req.onblocked?.());
      return req;
    });
    vi.stubGlobal("indexedDB", { deleteDatabase });

    await expect(clearOfflineVault()).rejects.toThrow(/blocked by another tab/i);
    expect(isVaultCleanupPending()).toBe(true);
    expect(deleteDatabase).toHaveBeenCalledTimes(1);

    // Retrying while the first native request is still queued does NOT stack another deleteDatabase
    // and settles promptly within bounded time so the UI button is never stuck disabled.
    const startedAt = Date.now();
    await expect(retryOfflineVaultCleanup(2)).resolves.toBe(false);
    expect(Date.now() - startedAt).toBeLessThan(500);
    expect(deleteDatabase).toHaveBeenCalledTimes(1);
    expect(isVaultCleanupPending()).toBe(true);

    // Once the other tab closes its handle, the single native request completes and clears pending state.
    req.onsuccess?.();
    expect(isVaultCleanupPending()).toBe(false);
    expect(localStorage.getItem(VAULT_CLEANUP_PENDING_KEY)).toBeNull();
    vi.unstubAllGlobals();
  });
});

function request<T>(result: T): IDBRequest<T> {
  const fake: Record<string, unknown> = { result, error: null };
  queueMicrotask(() => (fake.onsuccess as (() => void) | null)?.());
  return fake as unknown as IDBRequest<T>;
}

async function mismatchedEncryptedRecord(): Promise<OfflineVaultRecord> {
  const source = await download();
  const salt = new Uint8Array(16);
  const iv = new Uint8Array(12);
  const asset = { ...source.asset, artifact_sha256: "0".repeat(64) };
  const metadata: Omit<OfflineVaultRecord, "ciphertext_base64"> = {
    schema: "fluctara.offline-vault.v1" as const,
    entitlement_id: "entitlement-one",
    entitlement_last_verified_at: source.verified_at,
    offline_notice: OFFLINE_NOTICE,
    asset,
    kdf: {
      name: "PBKDF2" as const,
      hash: "SHA-256" as const,
      iterations: 250_000,
      salt_base64: base64(salt),
    },
    cipher: { name: "AES-GCM" as const, iv_base64: base64(iv) },
  };
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode("correct horse battery staple"),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  const key = await crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 250_000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt"],
  );
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv,
      additionalData: new TextEncoder().encode(JSON.stringify(metadata)),
    },
    key,
    source.bytes.slice().buffer,
  );
  return { ...metadata, ciphertext_base64: base64(new Uint8Array(ciphertext)) };
}

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function installIndexedDbFailure(
  kind: "request" | "transaction" | "abort",
  error: Error | null,
  upgradeExistingStore = false,
): void {
  const db = {
    objectStoreNames: { contains: () => true },
    close: vi.fn(),
    transaction: () => {
      const transaction: Record<string, unknown> = {
        error,
        oncomplete: null,
        onerror: null,
        onabort: null,
      };
      const fail = () => {
        if (kind === "transaction") {
          (transaction.onerror as (() => void) | null)?.();
        } else if (kind === "abort") {
          (transaction.onabort as (() => void) | null)?.();
        }
      };
      transaction.objectStore = () => ({
        getAll: () => {
          const failedRequest: Record<string, unknown> = { error };
          queueMicrotask(() => (failedRequest.onerror as (() => void) | null)?.());
          return failedRequest;
        },
        put: () => {
          queueMicrotask(fail);
          return {};
        },
      });
      return transaction;
    },
  };
  const openRequest: Record<string, unknown> = { result: db, error: null };
  Object.defineProperty(globalThis, "indexedDB", {
    configurable: true,
    value: {
      open: () => {
        queueMicrotask(() => {
          if (upgradeExistingStore) {
            (openRequest.onupgradeneeded as (() => void) | null)?.();
          }
          (openRequest.onsuccess as (() => void) | null)?.();
        });
        return openRequest;
      },
    },
  });
}
