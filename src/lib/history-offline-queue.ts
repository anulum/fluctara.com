// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped offline session history

import type { SessionHistoryAnnotationInput } from "./api";

/** Prefix for pending observations, suffixed by their authenticated account ID. */
export const HISTORY_QUEUE_PREFIX = "fluctara.session-history.offline.v2:";
/** Prefix for per-account browser synchronization identities. */
export const HISTORY_DEVICE_PREFIX = "fluctara.session-history.device.v2:";

/** One retained annotation awaiting an owner-authorized synchronization receipt. */
export interface QueuedOperation {
  /** Idempotency key: a repeat from the same browser identity replays the first acknowledgement. */
  operation_id: string;
  /** Session-history entry the annotation belongs to. */
  history_id: string;
  /** The only queued action. */
  action: "add_annotation";
  /** Entry revision the note was written against; a newer revision is a conflict. */
  expected_revision: number;
  /** The note to add. */
  annotation: SessionHistoryAnnotationInput;
}

/** Retained operations and the browser identity they are synchronised under. */
export interface HistorySyncBatch {
  /** Per-account browser synchronisation identity, created on first use. */
  device_id: string;
  /** Operations retained for the account, in stored order. */
  operations: QueuedOperation[];
}

/** Read only the current account's retained changes; unowned legacy data is not adopted. */
export function loadHistoryQueue(ownerId: string): QueuedOperation[] {
  try {
    const value = JSON.parse(localStorage.getItem(HISTORY_QUEUE_PREFIX + ownerId) ?? "[]") as unknown;
    return Array.isArray(value) ? (value as QueuedOperation[]) : [];
  } catch {
    return [];
  }
}

/** A retained nonpersonal generation invalidates requests started before a clear. */
export const HISTORY_CLEAR_EPOCH_KEY = "fluctara.session-history.clear-epoch.v1";
const CHANGE_EVENT = "fluctara:history-storage";
const STORAGE_LOCK = "fluctara:history-storage";

/** Read the current generation without adopting an old request into a new one. */
export function historyQueueEpoch(): string {
  return localStorage.getItem(HISTORY_CLEAR_EPOCH_KEY) ?? "initial";
}

/** Subscribe mounted history views to same-document and cross-tab clearing. */
export function subscribeHistoryStorage(listener: () => void): () => void {
  window.addEventListener("storage", listener);
  window.addEventListener(CHANGE_EVENT, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(CHANGE_EVENT, listener);
  };
}

function changed(): void {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

function locked<T>(action: () => T): Promise<T> {
  if (!navigator.locks) {
    return Promise.reject(new Error("Offline notes are unavailable in this browser. Retry online."));
  }
  return navigator.locks.request(STORAGE_LOCK, action);
}

/** Merge only authorized current-generation edits while excluding concurrent clears. */
export async function updateHistoryQueue(
  ownerId: string,
  epoch: string,
  update: (current: QueuedOperation[]) => QueuedOperation[],
): Promise<boolean> {
  return locked(() => {
    if (epoch !== historyQueueEpoch()) return false;
    const queue = update(loadHistoryQueue(ownerId));
    const key = HISTORY_QUEUE_PREFIX + ownerId;
    if (queue.length) localStorage.setItem(key, JSON.stringify(queue));
    else localStorage.removeItem(key);
    changed();
    return true;
  });
}

/** Snapshot the retained queue and device together, without holding a network lock. */
export async function prepareHistorySync(ownerId: string, epoch: string): Promise<HistorySyncBatch | null> {
  return locked(() => {
    if (epoch !== historyQueueEpoch()) return null;
    const operations = loadHistoryQueue(ownerId);
    if (!operations.length) return null;
    const key = HISTORY_DEVICE_PREFIX + ownerId;
    const device_id = localStorage.getItem(key) ?? `history-browser-${crypto.randomUUID()}`;
    localStorage.setItem(key, device_id);
    return { device_id, operations };
  });
}

/** Revoke pending writers and erase retained notes atomically across cooperating tabs. */
export async function clearHistoryQueues(): Promise<string[]> {
  const clear = () => {
    const nextEpoch = crypto.randomUUID();
    const keys = Object.keys(localStorage).filter((key) =>
      key.startsWith(HISTORY_QUEUE_PREFIX) || key.startsWith(HISTORY_DEVICE_PREFIX) ||
      key === "fluctara.session-history.offline.v1" || key === "fluctara.session-history.device.v1",
    );
    for (const key of keys) localStorage.removeItem(key);
    // Publish last: another tab can react before this callback finishes.
    localStorage.setItem(HISTORY_CLEAR_EPOCH_KEY, nextEpoch);
    changed();
    return keys;
  };
  // Unsupported browsers cannot create or sync queues through locked writers.
  return navigator.locks ? navigator.locks.request(STORAGE_LOCK, clear) : clear();
}
