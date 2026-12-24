// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Purchase library and encrypted offline custody
"use client";

import { failureText } from "@/lib/failure-text";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AppHeader } from "@/components/AppHeader";
import { useAuth } from "@/lib/auth";
import {
  DownloadInterruptedError,
  downloadVerifiedAsset,
  issueDeliveryTicket,
  listEntitledAssets,
  listOrders,
  purchaseExport,
  type AssetPassport,
  type CommerceEntitlement,
  type DownloadCheckpoint,
} from "@/lib/commerce";
import {
  BrowserOfflineVault,
  OFFLINE_NOTICE,
  openOfflineAsset,
  sealOfflineAsset,
  type OfflineVaultRecord,
} from "@/lib/offline-vault";

interface LibraryItem {
  entitlement: CommerceEntitlement;
  asset: AssetPassport;
}

const LIBRARY_REQUEST_FAILURE = "The purchase library request failed";

function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KiB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MiB`;
}

function saveBytes(bytes: Uint8Array, filename: string, mediaType: string): void {
  const url = URL.createObjectURL(new Blob([bytes.slice().buffer], { type: mediaType }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function fileExtension(mediaType: string): string {
  return (
    {
      "audio/flac": ".flac",
      "audio/mpeg": ".mp3",
      "audio/wav": ".wav",
      "application/zip": ".zip",
      "application/json": ".json",
    }[mediaType] ?? ".bin"
  );
}

/** Render authenticated one-time purchases and encrypted browser custody controls. */
export default function PurchaseLibraryPage() {
  const { user, hydrated } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && !user) router.replace("/login");
  }, [hydrated, user, router]);

  if (!hydrated || !user) {
    return <div className="flex flex-1 items-center justify-center text-muted">Loading…</div>;
  }

  return <AccountLibrary key={user.id} />;
}

/** Keep secrets, download checkpoints and pending actions within one verified account. */
function AccountLibrary() {
  // Unmount also invalidates work already awaiting a ticket, crypto or export.
  const active = useRef(false);
  useLayoutEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  const vault = useMemo(() => new BrowserOfflineVault(), []);
  const [items, setItems] = useState<LibraryItem[] | null>(null);
  const [offline, setOffline] = useState<OfflineVaultRecord[]>([]);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [checkpoints, setCheckpoints] = useState<Record<string, DownloadCheckpoint>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refreshOffline = useCallback(async () => {
    try {
      setOffline(await vault.list());
    } catch (vaultError) {
      setError(failureText(vaultError, LIBRARY_REQUEST_FAILURE));
    }
  }, [vault]);

  const load = useCallback(async () => {
    try {
      const orders = await listOrders();
      const entitlements = orders.flatMap((view) =>
        view.entitlements.filter((entitlement) => entitlement.state === "active"),
      );
      const assets = await Promise.all(
        entitlements.map(async (entitlement) => ({
          entitlement,
          assets: await listEntitledAssets(entitlement.entitlement_id),
        })),
      );
      setItems(
        assets.flatMap(({ entitlement, assets: passports }) =>
          passports.map((asset) => ({ entitlement, asset })),
        ),
      );
    } catch (loadError) {
      setError(failureText(loadError, LIBRARY_REQUEST_FAILURE));
      setItems([]);
    }
  }, []);

  useEffect(() => {
    void Promise.all([load(), refreshOffline()]);
  }, [load, refreshOffline]);

  const storeOffline = async (item: LibraryItem) => {
    const key = item.asset.artifact_sha256;
    setBusy(key);
    setError(null);
    setMessage(null);
    try {
      const issued = await issueDeliveryTicket(
        item.entitlement.entitlement_id,
        item.asset.asset_id,
        `library.${crypto.randomUUID()}`,
      );
      if (!active.current) return;
      const download = await downloadVerifiedAsset(
        issued,
        checkpoints[key],
        (received, total) =>
          setProgress((current) => ({ ...current, [key]: Math.round((received / total) * 100) })),
      );
      if (!active.current) return;
      const record = await sealOfflineAsset(
        passphrase,
        item.entitlement.entitlement_id,
        download,
      );
      if (!active.current) return;
      await vault.put(record);
      setCheckpoints((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      await refreshOffline();
      setMessage(`${item.asset.asset_id} verified and encrypted for offline custody.`);
    } catch (downloadError) {
      if (downloadError instanceof DownloadInterruptedError) {
        setCheckpoints((current) => ({ ...current, [key]: downloadError.checkpoint }));
        setError("Download interrupted. Resume uses a fresh short-lived ticket from the verified prefix.");
      } else {
        setError(failureText(downloadError, LIBRARY_REQUEST_FAILURE));
      }
    } finally {
      setBusy(null);
    }
  };

  const openOffline = async (record: OfflineVaultRecord) => {
    setBusy(record.asset.artifact_sha256);
    setError(null);
    try {
      const download = await openOfflineAsset(passphrase, record);
      if (!active.current) return;
      saveBytes(
        download.bytes,
        `${record.asset.asset_id}${fileExtension(record.asset.media_type)}`,
        record.asset.media_type,
      );
      setMessage(`${record.asset.asset_id} decrypted and verified.`);
    } catch (openError) {
      setError(failureText(openError, LIBRARY_REQUEST_FAILURE));
    } finally {
      setBusy(null);
    }
  };

  const removeOffline = async (record: OfflineVaultRecord) => {
    await vault.remove(record.asset.artifact_sha256);
    await refreshOffline();
    setMessage(`${record.asset.asset_id} removed from this browser.`);
  };

  const exportRecovery = async () => {
    setError(null);
    try {
      const envelope = await purchaseExport();
      if (!active.current) return;
      saveBytes(
        new TextEncoder().encode(`${JSON.stringify(envelope, null, 2)}\n`),
        `fluctara-purchase-export-${envelope.export.exported_at.slice(0, 10)}.json`,
        "application/json",
      );
      setMessage("Purchase export verified and saved.");
    } catch (exportError) {
      setError(failureText(exportError, LIBRARY_REQUEST_FAILURE));
    }
  };

  return (
    <div className="flex-1">
      <AppHeader />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Purchase library</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted">
              Download only assets covered by your current one-time entitlement. Every file is
              checked against its immutable SHA-256 passport before encrypted offline storage.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void exportRecovery()}
            className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm hover:border-accent"
          >
            Export purchase record
          </button>
        </div>

        <section aria-labelledby="vault-key" className="mt-6 rounded-xl border border-border bg-surface p-5">
          <h2 id="vault-key" className="font-medium">Offline vault passphrase</h2>
          <p className="mt-1 text-sm text-muted">
            At least 12 characters. It never leaves this browser and cannot be recovered by Fluctara.
          </p>
          <input
            type="password"
            value={passphrase}
            onChange={(event) => setPassphrase(event.target.value)}
            autoComplete="new-password"
            aria-label="Offline vault passphrase"
            className="mt-3 min-h-11 w-full max-w-md rounded-lg border border-border bg-surface-2 px-3"
          />
        </section>

        {error && <p role="alert" className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-lg border border-accent/40 bg-accent/10 p-3 text-sm">{message}</p>}

        <section aria-labelledby="available-assets" className="mt-8">
          <h2 id="available-assets" className="text-lg font-semibold">Available downloads</h2>
          {items === null ? (
            <p className="mt-3 text-sm text-muted">Loading entitled assets…</p>
          ) : items.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No active one-time purchase assets are available.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {items.map((item) => {
                const key = item.asset.artifact_sha256;
                return (
                  <li key={`${item.entitlement.entitlement_id}:${item.asset.asset_id}`} className="rounded-xl border border-border bg-surface p-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium">{item.asset.asset_id}</p>
                        <p className="mt-1 break-all font-mono text-xs text-muted">SHA-256 {key}</p>
                        <p className="mt-1 text-xs text-muted">{item.asset.media_type} · {formatBytes(item.asset.byte_length)}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy !== null || passphrase.length < 12}
                        onClick={() => void storeOffline(item)}
                        className="min-h-11 rounded-lg bg-accent px-4 py-2 text-sm text-white disabled:opacity-40"
                      >
                        {busy === key ? "Verifying…" : checkpoints[key] ? "Resume securely" : "Save encrypted offline"}
                      </button>
                    </div>
                    {progress[key] !== undefined && (
                      <progress className="mt-3 w-full" value={progress[key]} max={100} aria-label={`${item.asset.asset_id} download progress`} />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="offline-assets" className="mt-8">
          <h2 id="offline-assets" className="text-lg font-semibold">Encrypted on this browser</h2>
          <p className="mt-2 text-sm text-amber-300">{OFFLINE_NOTICE}</p>
          {offline.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No encrypted offline assets are stored here.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {offline.map((record) => (
                <li key={record.asset.artifact_sha256} className="rounded-xl border border-border bg-surface p-4">
                  <p className="font-medium">{record.asset.asset_id}</p>
                  <p className="mt-1 text-xs text-muted">Entitlement last verified {new Date(record.entitlement_last_verified_at).toLocaleString()}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button type="button" disabled={busy !== null || passphrase.length < 12} onClick={() => void openOffline(record)} className="min-h-11 rounded-lg border border-accent px-4 py-2 text-sm disabled:opacity-40">Decrypt and save</button>
                    <button type="button" disabled={busy !== null} onClick={() => void removeOffline(record)} className="min-h-11 rounded-lg border border-border px-4 py-2 text-sm text-red-300 disabled:opacity-40">Remove local copy</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
    </div>
  );
}
