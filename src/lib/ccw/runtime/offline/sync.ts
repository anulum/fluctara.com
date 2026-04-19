// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Sync Queue
//
// Stateless sync primitives: enqueue a mutation onto the persistent queue and
// replay a single queue item against the backend. The facade owns the
// scheduler and drain loop.

import { deleteRaw, getAllRaw, getRaw, putRaw } from './db';
import {
	generateId,
	MAX_SYNC_RETRIES,
	SYNC_ENDPOINT_PREFIX,
	type StoreName,
	type SyncQueueItem
} from './schema';

/** Persist a mutation in the queue and return its fresh length. */
export async function enqueueSync(
	db: IDBDatabase,
	operation: 'put' | 'delete',
	storeName: StoreName,
	data: { id: string } & Record<string, unknown>
): Promise<number> {
	const item: SyncQueueItem = {
		id: generateId(),
		operation,
		storeName,
		data,
		timestamp: Date.now(),
		retries: 0
	};
	await putRaw<SyncQueueItem>(db, 'syncQueue', item);
	const all = await getAllRaw<SyncQueueItem>(db, 'syncQueue');
	return all.length;
}

/** Replay one queued mutation against the backend sync façade. */
export async function replayItem(item: SyncQueueItem): Promise<void> {
	const endpoint = `${SYNC_ENDPOINT_PREFIX}/${item.storeName}`;
	const response = await fetch(endpoint, {
		method: item.operation === 'delete' ? 'DELETE' : 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(item.data)
	});
	if (!response.ok) throw new Error(`sync HTTP ${response.status}`);
}

export interface DrainResult {
	successCount: number;
	failCount: number;
	queueLength: number;
}

/**
 * Drain every pending queue item once. On HTTP failure the item is retried
 * up to {@link MAX_SYNC_RETRIES} times and then dropped. On success we flip
 * the original record's `synced` flag (for non-delete mutations) so the UI
 * can distinguish authoritative from local-only data.
 */
export async function drainQueue(db: IDBDatabase): Promise<DrainResult> {
	const queue = await getAllRaw<SyncQueueItem>(db, 'syncQueue');
	let successCount = 0;
	let failCount = 0;
	for (const item of queue) {
		try {
			await replayItem(item);
			await deleteRaw(db, 'syncQueue', item.id);
			if (item.operation !== 'delete') {
				const rec = await getRaw<Record<string, unknown>>(db, item.storeName, item.data.id);
				if (rec) {
					rec.synced = true;
					await putRaw(db, item.storeName, rec as { id: string });
				}
			}
			successCount++;
		} catch (error) {
			item.retries++;
			if (item.retries < MAX_SYNC_RETRIES) {
				await putRaw(db, 'syncQueue', item);
			} else {
				await deleteRaw(db, 'syncQueue', item.id);
				failCount++;
			}
			console.warn('[Fluctara offline] sync item failed:', error);
		}
	}
	const remaining = await getAllRaw<SyncQueueItem>(db, 'syncQueue');
	return { successCount, failCount, queueLength: remaining.length };
}
