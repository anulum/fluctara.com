// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline IndexedDB Helpers
//
// Thin wrappers over the IndexedDB API that accept a provided `IDBDatabase`
// handle. The facade owns lifetime; these helpers just expose typed CRUD.
// No state is retained here.

import { STORES, type StoreName, type StoreSchema } from './schema';
import { DB_NAME, DB_VERSION } from './schema';

export function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === 'undefined') {
			reject(new Error('IndexedDB unavailable in this environment'));
			return;
		}
		const request = indexedDB.open(DB_NAME, DB_VERSION);
		request.onerror = () => reject(request.error ?? new Error('indexedDB open failed'));
		request.onsuccess = () => resolve(request.result);
		request.onupgradeneeded = (event) => {
			const target = event.target as IDBOpenDBRequest;
			const next = target.result;
			for (const [name, schema] of Object.entries(STORES) as [StoreName, StoreSchema][]) {
				if (!next.objectStoreNames.contains(name)) {
					const store = next.createObjectStore(name, { keyPath: schema.keyPath });
					if (schema.indexes) {
						for (const idx of schema.indexes) {
							store.createIndex(idx, idx, { unique: false });
						}
					}
				}
			}
		};
	});
}

export function runTransaction<T>(
	db: IDBDatabase,
	storeName: StoreName,
	mode: IDBTransactionMode,
	handler: (store: IDBObjectStore) => Promise<T> | T
): Promise<T> {
	return new Promise((resolve, reject) => {
		const tx = db.transaction(storeName, mode);
		const store = tx.objectStore(storeName);
		tx.onerror = () => reject(tx.error ?? new Error('transaction failed'));
		tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
		Promise.resolve(handler(store)).then(resolve).catch(reject);
	});
}

export async function putRaw<T extends { id: string }>(
	db: IDBDatabase,
	storeName: StoreName,
	record: T
): Promise<T> {
	return runTransaction(db, storeName, 'readwrite', (store) => {
		return new Promise<T>((resolve, reject) => {
			const req = store.put(record);
			req.onsuccess = () => resolve(record);
			req.onerror = () => reject(req.error);
		});
	});
}

export async function getRaw<T>(
	db: IDBDatabase,
	storeName: StoreName,
	key: IDBValidKey
): Promise<T | undefined> {
	return runTransaction(db, storeName, 'readonly', (store) => {
		return new Promise<T | undefined>((resolve, reject) => {
			const req = store.get(key);
			req.onsuccess = () => resolve(req.result as T | undefined);
			req.onerror = () => reject(req.error);
		});
	});
}

export async function getAllRaw<T>(
	db: IDBDatabase,
	storeName: StoreName,
	indexName?: string,
	value?: IDBValidKey
): Promise<T[]> {
	return runTransaction(db, storeName, 'readonly', (store) => {
		return new Promise<T[]>((resolve, reject) => {
			const req = indexName && value !== undefined
				? store.index(indexName).getAll(value)
				: store.getAll();
			req.onsuccess = () => resolve((req.result ?? []) as T[]);
			req.onerror = () => reject(req.error);
		});
	});
}

export async function deleteRaw(
	db: IDBDatabase,
	storeName: StoreName,
	key: IDBValidKey
): Promise<void> {
	return runTransaction(db, storeName, 'readwrite', (store) => {
		return new Promise<void>((resolve, reject) => {
			const req = store.delete(key);
			req.onsuccess = () => resolve();
			req.onerror = () => reject(req.error);
		});
	});
}

export async function clearRaw(db: IDBDatabase, storeName: StoreName): Promise<void> {
	return runTransaction(db, storeName, 'readwrite', (store) => {
		return new Promise<void>((resolve, reject) => {
			const req = store.clear();
			req.onsuccess = () => resolve();
			req.onerror = () => reject(req.error);
		});
	});
}
