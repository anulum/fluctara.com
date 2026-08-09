// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — One-time purchase delivery client

import { authenticatedFetch, authenticatedJson } from "./api";

/** Immutable backend asset identity verified before offline custody. */
export interface AssetPassport {
  asset_id: string;
  programme_id: string;
  programme_version: string;
  role: string;
  artifact_sha256: string;
  media_type: string;
  byte_length: number;
  codec: string | null;
  locale: string | null;
}

/** Minimal account entitlement projection used by the purchase library. */
export interface CommerceEntitlement {
  entitlement_id: string;
  order_id: string;
  programme_id: string;
  programme_version: string;
  state: "pending_claim" | "active" | "suspended" | "revoked" | "refunded";
  updated_at: string;
}

/** Owner-safe order view returned by the provider-independent commerce API. */
export interface CommerceOrderView {
  order: {
    order_id: string;
    sku_id: string;
    programme_id: string;
    programme_version: string;
    currency: string;
    unit_amount_minor: number;
    state: string;
    updated_at: string;
  };
  entitlements: CommerceEntitlement[];
  payment_attempts: unknown[];
  grants: unknown[];
  events: unknown[];
}

/** Short-lived token and digest-bound asset ticket. */
export interface DeliveryTicketIssued {
  ticket: {
    delivery_id: string;
    entitlement_id: string;
    asset: AssetPassport;
    state: "active" | "completed" | "expired" | "revoked";
    request_count: number;
    served_ranges: Array<{ start: number; end: number }>;
    expires_at: string;
    created_at: string;
    updated_at: string;
    completed_at: string | null;
  };
  token: string;
  download_path: string;
}

/** Resumable verified prefix retained only in caller-controlled memory. */
export interface DownloadCheckpoint {
  bytes: Uint8Array;
  next_offset: number;
}

/** Fully downloaded bytes that match the immutable asset passport. */
export interface VerifiedDownload {
  asset: AssetPassport;
  bytes: Uint8Array;
  verified_at: string;
}

/** Raised with the verified prefix needed to resume using a fresh ticket. */
export class DownloadInterruptedError extends Error {
  readonly checkpoint: DownloadCheckpoint;

  constructor(message: string, checkpoint: DownloadCheckpoint) {
    super(message);
    this.name = "DownloadInterruptedError";
    this.checkpoint = checkpoint;
  }
}

/** Provider-independent purchase export and its canonical SHA-256 digest. */
export interface PurchaseExportEnvelope {
  export: {
    schema_name: "fluctara.purchase-export.v1";
    subject_user_id: string;
    exported_at: string;
    orders: CommerceOrderView[];
    assets: AssetPassport[];
  };
  export_sha256: string;
}

/** List the current account's one-time orders without consulting a provider. */
export function listOrders(): Promise<CommerceOrderView[]> {
  return authenticatedJson<CommerceOrderView[]>("/api/v1/orders");
}

/** List immutable assets for one active account entitlement. */
export function listEntitledAssets(entitlementId: string): Promise<AssetPassport[]> {
  return authenticatedJson<AssetPassport[]>(
    `/api/v1/order-delivery/entitlements/${encodeURIComponent(entitlementId)}/assets`,
  );
}

/** Issue or replay one account-bound delivery ticket. */
export function issueDeliveryTicket(
  entitlementId: string,
  assetId: string,
  idempotencyKey: string,
): Promise<DeliveryTicketIssued> {
  return authenticatedJson<DeliveryTicketIssued>("/api/v1/order-delivery/tickets", {
    method: "POST",
    body: JSON.stringify({
      idempotency_key: idempotencyKey,
      entitlement_id: entitlementId,
      asset_id: assetId,
    }),
  });
}

/** Download fixed-size ranges and verify the complete bytes against the passport. */
export async function downloadVerifiedAsset(
  issued: DeliveryTicketIssued,
  checkpoint?: DownloadCheckpoint,
  onProgress?: (received: number, total: number) => void,
  chunkSize = 1024 * 1024,
): Promise<VerifiedDownload> {
  const asset = issued.ticket.asset;
  const prefix = checkpoint?.bytes ?? new Uint8Array();
  let offset = checkpoint?.next_offset ?? 0;
  if (offset !== prefix.byteLength || offset < 0 || offset > asset.byte_length) {
    throw new Error("Download checkpoint does not match its byte prefix");
  }
  if (chunkSize < 1) throw new Error("Download chunk size must be positive");
  const chunks: Uint8Array[] = prefix.byteLength ? [prefix] : [];
  onProgress?.(offset, asset.byte_length);
  try {
    while (offset < asset.byte_length) {
      const end = Math.min(asset.byte_length - 1, offset + chunkSize - 1);
      const response = await authenticatedFetch(issued.download_path, {
        headers: {
          "X-Fluctara-Delivery-Token": issued.token,
          Range: `bytes=${offset}-${end}`,
        },
      });
      if (!response.ok) throw new Error(await responseError(response));
      if (response.status !== 206) throw new Error("Delivery server did not honour byte range");
      const expectedRange = `bytes ${offset}-${end}/${asset.byte_length}`;
      if (response.headers.get("Content-Range") !== expectedRange) {
        throw new Error("Delivery server returned an unexpected byte range");
      }
      const chunk = new Uint8Array(await response.arrayBuffer());
      if (chunk.byteLength !== end - offset + 1) {
        throw new Error("Delivery byte range length is incomplete");
      }
      chunks.push(chunk);
      offset += chunk.byteLength;
      onProgress?.(offset, asset.byte_length);
    }
  } catch (error) {
    throw new DownloadInterruptedError(
      error instanceof Error ? error.message : "Download interrupted",
      { bytes: joinBytes(chunks), next_offset: offset },
    );
  }
  const bytes = joinBytes(chunks);
  const digest = await sha256Hex(bytes);
  if (digest !== asset.artifact_sha256) {
    throw new Error("Downloaded asset does not match its immutable SHA-256 passport");
  }
  return { asset, bytes, verified_at: new Date().toISOString() };
}

/** Fetch and independently verify a provider-independent purchase export. */
export async function purchaseExport(): Promise<PurchaseExportEnvelope> {
  const envelope = await authenticatedJson<PurchaseExportEnvelope>(
    "/api/v1/order-delivery/export",
  );
  const digest = await sha256Hex(new TextEncoder().encode(stableJson(envelope.export)));
  if (digest !== envelope.export_sha256) {
    throw new Error("Purchase export digest verification failed");
  }
  return envelope;
}

/** Return lowercase SHA-256 for exact browser bytes. */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes.slice().buffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
}

function joinBytes(chunks: Uint8Array[]): Uint8Array {
  const length = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function stableJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
    .join(",")}}`;
}

async function responseError(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { detail?: unknown };
    if (typeof body.detail === "string") return body.detail;
  } catch {
    // Preserve the bounded status-only fallback for non-JSON delivery errors.
  }
  return `Delivery failed (${response.status})`;
}
