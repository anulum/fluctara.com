// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Account-scoped offline session history

import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  HISTORY_CLEAR_EPOCH_KEY, HISTORY_QUEUE_PREFIX, clearHistoryQueues,
  historyQueueEpoch, loadHistoryQueue, prepareHistorySync,
  subscribeHistoryStorage, updateHistoryQueue, type QueuedOperation,
} from "./history-offline-queue";

const note: QueuedOperation = {
  operation_id: "note-1", history_id: "history-1", action: "add_annotation", expected_revision: 1,
  annotation: { idempotency_key: "note-1", kind: "note", summary: "My observation", observed_at: "2026-09-08T00:00:00Z" },
};

beforeEach(() => {
  localStorage.clear();
  // Unit boundary only; real cross-tab exclusion is qualified in browser regressions.
  let tail = Promise.resolve<unknown>(undefined);
  Object.defineProperty(navigator, "locks", { configurable: true, value: {
    request: (_name: string, action: () => unknown) => {
      const result = tail.then(action); tail = result.catch(() => undefined); return result;
    },
  } });
});
afterEach(() => { localStorage.clear(); Reflect.deleteProperty(navigator, "locks"); });

it("revokes pre-clear completions while retaining new edits and their stable device", async () => {
  const epoch = historyQueueEpoch();
  expect(await prepareHistorySync("owner", epoch)).toBeNull();
  await updateHistoryQueue("owner", epoch, () => [note]);
  const before = await prepareHistorySync("owner", epoch);
  expect(before?.operations).toEqual([note]);
  expect(await prepareHistorySync("owner", epoch)).toEqual(before);
  expect(await clearHistoryQueues()).toContain(HISTORY_QUEUE_PREFIX + "owner");
  expect(await updateHistoryQueue("owner", epoch, () => [note])).toBe(false);
  expect(await prepareHistorySync("owner", epoch)).toBeNull();
  expect(loadHistoryQueue("owner")).toEqual([]);
  const fresh = historyQueueEpoch();
  expect(fresh).not.toBe(epoch);
  expect(await updateHistoryQueue("owner", fresh, () => [note])).toBe(true);
  expect(loadHistoryQueue("owner")).toEqual([note]);
  expect(loadHistoryQueue("other")).toEqual([]);
  await updateHistoryQueue("owner", fresh, () => []);
  expect(localStorage.getItem(HISTORY_QUEUE_PREFIX + "owner")).toBeNull();
});

it("merges concurrent edits and removes only acknowledged operations", async () => {
  const epoch = historyQueueEpoch();
  const second = { ...note, operation_id: "note-2" };
  await Promise.all([
    updateHistoryQueue("owner", epoch, (current) => [...current, note]),
    updateHistoryQueue("owner", epoch, (current) => [...current, second]),
  ]);
  await updateHistoryQueue("owner", epoch, (current) => current.filter((item) => item.operation_id !== note.operation_id));
  expect(loadHistoryQueue("owner")).toEqual([second]);
});

it("notifies same-tab and cross-tab observers and removes subscriptions", async () => {
  const listener = vi.fn();
  const unsubscribe = subscribeHistoryStorage(listener);
  await clearHistoryQueues();
  window.dispatchEvent(new StorageEvent("storage", { key: HISTORY_CLEAR_EPOCH_KEY }));
  expect(listener).toHaveBeenCalledTimes(2);
  unsubscribe();
  await clearHistoryQueues();
  window.dispatchEvent(new StorageEvent("storage"));
  expect(listener).toHaveBeenCalledTimes(2);
});

it.each(["{", "{}"])("does not adopt invalid retained data %s", (value) => {
  localStorage.setItem(HISTORY_QUEUE_PREFIX + "owner", value);
  expect(loadHistoryQueue("owner")).toEqual([]);
});

it("allows erasure but refuses offline writers without browser coordination", async () => {
  Reflect.deleteProperty(navigator, "locks");
  localStorage.setItem(HISTORY_QUEUE_PREFIX + "owner", JSON.stringify([note]));
  localStorage.setItem("fluctara.session-history.offline.v1", "legacy");
  localStorage.setItem("fluctara.session-history.device.v1", "legacy-device");
  await expect(updateHistoryQueue("owner", historyQueueEpoch(), () => [note])).rejects.toThrow("Retry online");
  expect(await clearHistoryQueues()).toHaveLength(3);
  expect(loadHistoryQueue("owner")).toEqual([]);
});
