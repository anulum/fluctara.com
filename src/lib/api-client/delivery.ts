// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Backend client: delivery receipts and their reconciliation

/**
 * Types and client methods for `/api/v1/delivery`: owner-scoped delivery receipts for a
 * compiled intervention, the per-channel checkpoints the compiler declares and the local
 * executor observes, and the server's reconciliation of what was actually delivered. Creating
 * a receipt and appending an event are idempotent by key.
 *
 * @module
 */
import { request } from "./transport";

/** Browser wall-clock observation shaped for the delivery evidence contract. */
export interface DeliveryTimePoint {
  /** Version of the scientific time contract. */
  schema: "fluctara.scientific-time.v1";
  /** Wall-clock time. */
  role: "utc_wall";
  /** Read from the browser's clock, not derived. */
  origin: "wall_clock_observed";
  /** Clock domain: the browser wall clock in milliseconds. */
  domain_id: "browser.wall-clock.ms";
  /** Counted from the Unix epoch. */
  epoch_id: "unix";
  /** Milliseconds since the Unix epoch. */
  ticks: number;
  /** Always `null` for a browser wall-clock reading. */
  sequence: null;
  /** Uncertainty of the reading in nanoseconds. */
  uncertainty_ns: number;
}

/** Clock alignment of a browser checkpoint, kept without rewriting the source time. */
export interface DeliveryClockAlignment {
  /** Always `unaligned`: the browser clock is not aligned to a reference. */
  state: "unaligned";
  /** Always `null`: no correction applies. */
  correction_ref: null;
  /** Remaining uncertainty in nanoseconds. */
  residual_uncertainty_ns: number;
}

/** One compiler or local-executor checkpoint appended to a delivery receipt. */
export interface DeliveryEventInput {
  /** Unique event identifier. */
  event_id: string;
  /** Key that makes a retried append replay the stored event. */
  idempotency_key: string;
  /** The delivery channel the checkpoint belongs to. */
  channel_id: string;
  /** Reference of the output device, or `null`. */
  device_ref: string | null;
  /** `compiled` (declared by the compiler), `delivered` or `stopped` (observed by the executor). */
  checkpoint: "compiled" | "delivered" | "stopped";
  /** `declared` for the compiler's statement, `observed` for what the executor saw. */
  availability: "declared" | "observed";
  /** Who reports the checkpoint. */
  observation_layer: "compiler" | "executor";
  /** When the checkpoint happened, on the browser wall clock. */
  observed_at: DeliveryTimePoint;
  /** Alignment of that clock reading. */
  clock_alignment: DeliveryClockAlignment;
  /** Coded reason; required when evidence is unavailable, otherwise `null`. */
  reason_code: string | null;
  /** Share of the planned stimulus delivered, 0–1, or `null`. */
  delivery_fraction: number | null;
  /** Small key-value details of the checkpoint. */
  metadata: Record<string, boolean | number | string>;
}

/** A stored checkpoint as the receipt returns it. */
export interface DeliveryStoredEvent extends DeliveryEventInput {
  /** Position of the event in the receipt's append order. */
  sequence: number;
  /** When the server accepted the event; `null` on events stored before this was recorded. */
  received_at: string | null;
}

/** The reconciliation of one expected channel. */
export interface DeliveryChannelReconciliation {
  /** The channel. */
  channel_id: string;
  /** Furthest observed lifecycle checkpoint, or `null` before any observation. */
  latest_observed_checkpoint: string | null;
  /** Last declared checkpoint, or `null`. */
  latest_declared_checkpoint: string | null;
  /** Whether a delivered or measured checkpoint was observed. */
  delivered_observed: boolean;
  /** Whether a stop was observed. */
  stopped_observed: boolean;
  /** Checkpoints reported as unavailable, sorted. */
  unavailable_checkpoints: string[];
  /** Whether delivery was observed with nothing unavailable and nothing dropped. */
  complete: boolean;
}

/** The server's reconciliation of a receipt's checkpoints. */
export interface DeliveryReconciliation {
  /** `complete` when every expected channel is complete, otherwise `partial`. */
  status: "complete" | "partial";
  /** One entry per expected channel. */
  channels: DeliveryChannelReconciliation[];
}

/** Owner-scoped delivery receipt with server-side reconciliation state. */
export interface DeliveryReceipt {
  /** Receipt identifier. */
  receipt_id: string;
  /** Identifier of the compiled intervention the receipt covers. */
  ir_id: string;
  /** Digest of that intervention, `sha256:` followed by 64 hex digits. */
  ir_digest: string;
  /** Channels expected to report checkpoints. */
  expected_channel_ids: string[];
  /** Number of stored events. */
  event_count: number;
  /** Stored events; `received_at` is the server's acceptance time, null on events stored before it existed. */
  events: DeliveryStoredEvent[];
  /** What the checkpoints show was delivered. */
  reconciliation: DeliveryReconciliation;
}

/** The immutable header of a new delivery receipt. */
export interface DeliveryReceiptCreate {
  /** Key that makes a retried creation replay the same receipt. */
  idempotency_key: string;
  /** Identifier of the compiled intervention. */
  ir_id: string;
  /** Digest of that intervention, `sha256:` followed by 64 hex digits. */
  ir_digest: string;
  /** Channels expected to report, at least one and without duplicates. */
  expected_channel_ids: string[];
}

/** Client methods for the delivery routes, merged into the shared `api` object. */
export const deliveryApi = {
  /** Create, or idempotently replay, one owner-scoped delivery receipt. */
  createDeliveryReceipt: (body: DeliveryReceiptCreate) =>
    request<DeliveryReceipt>(
      "/api/v1/delivery/receipts",
      { method: "POST", body: JSON.stringify(body) },
      true,
    ),

  /** Append, or idempotently replay, one validated checkpoint; returns the updated receipt. */
  appendDeliveryEvent: (receiptId: string, event: DeliveryEventInput) =>
    request<DeliveryReceipt>(
      `/api/v1/delivery/receipts/${encodeURIComponent(receiptId)}/events`,
      { method: "POST", body: JSON.stringify(event) },
      true,
    ),

  /** One of the caller's receipts with its events and reconciliation. */
  deliveryReceipt: (receiptId: string) =>
    request<DeliveryReceipt>(
      `/api/v1/delivery/receipts/${encodeURIComponent(receiptId)}`,
      {},
      true,
    ),
};
