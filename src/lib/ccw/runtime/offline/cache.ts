// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Cache Helpers

import { deleteRaw, getAllRaw, getRaw, putRaw } from './db';
import type { CacheRecord } from './schema';

export async function cacheData(
	db: IDBDatabase,
	key: string,
	data: unknown,
	ttl: number = 3_600_000
): Promise<void> {
	await putRaw<CacheRecord & { id: string }>(db, 'cache', {
		id: key,
		key,
		data,
		expiry: Date.now() + ttl,
		createdAt: Date.now()
	});
}

export async function getCachedData<T = unknown>(db: IDBDatabase, key: string): Promise<T | null> {
	const record = await getRaw<CacheRecord>(db, 'cache', key);
	if (!record) return null;
	if (record.expiry < Date.now()) {
		await deleteRaw(db, 'cache', key);
		return null;
	}
	return record.data as T;
}

export async function clearExpiredCache(db: IDBDatabase): Promise<void> {
	const now = Date.now();
	for (const record of await getAllRaw<CacheRecord>(db, 'cache')) {
		if (record.expiry < now) await deleteRaw(db, 'cache', record.key);
	}
}
