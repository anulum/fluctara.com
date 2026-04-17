// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Runtime Facade
//
// Reactive Svelte 5 state + public API. All heavy lifting lives in submodules:
//   ./schema     constants, StoreName, record shapes, generateId
//   ./db         IndexedDB open + transaction helpers
//   ./sync       enqueue + drain
//   ./domain     saveSession / getSessions / savePreset / settings / retention
//   ./cache      TTL-bounded cache helpers
//   ./io         export / import snapshots

import * as cache from './cache';
import {
	clearRaw,
	deleteRaw,
	getAllRaw,
	getRaw,
	openDatabase,
	putRaw
} from './db';
import * as domain from './domain';
import * as io from './io';
import { removeNetworkListeners, wireNetworkListeners, type NetworkListeners } from './network';
import { drainQueue, enqueueSync } from './sync';
import {
	DEFAULT_QUOTA_WARN_PCT,
	DEFAULT_SYNC_INTERVAL_MS,
	generateId,
	type BiometricRecord,
	type OfflineStatus,
	type PresetRecord,
	type SessionRecord,
	type SettingRecord,
	type StorageInfo,
	type StoreName,
	type SyncQueueItem
} from './schema';

// ---- Reactive state ----

let db: IDBDatabase | null = null;
let isOnlineState = $state(true);
let lastSyncTime = $state<number | null>(null);
let storageInfo = $state<StorageInfo | null>(null);
let queueLength = $state(0);
let ready = $state(false);
let status = $state<OfflineStatus>('offline');

let schedulerHandle: ReturnType<typeof setInterval> | null = null;
let syncInFlight = false;
let networkListeners: NetworkListeners | null = null;

function dispatch(event: string, detail: Record<string, unknown> = {}): void {
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new CustomEvent(`fluctara:offline:${event}`, { detail }));
}

function updateStatus(): void {
	if (!isOnlineState) status = 'offline';
	else if (syncInFlight) status = 'syncing';
	else status = 'idle';
}

function requireDb(): IDBDatabase {
	if (!db) throw new Error('offline DB not initialised');
	return db;
}

async function refreshQueueLength(): Promise<void> {
	if (!db) return;
	queueLength = (await getAllRaw<SyncQueueItem>(db, 'syncQueue')).length;
}

// The typed `put` function the domain helpers use.
const putFn: domain.PutFn = (storeName, data, options) => offline.put(storeName, data, options);

// ---- Public API ----

export const offline = {
	get status(): OfflineStatus {
		return status;
	},
	get isOnline(): boolean {
		return isOnlineState;
	},
	get lastSyncTime(): number | null {
		return lastSyncTime;
	},
	get storageInfo(): StorageInfo | null {
		return storageInfo;
	},
	get queueLength(): number {
		return queueLength;
	},
	get ready(): boolean {
		return ready;
	},

	async bootstrap(): Promise<void> {
		if (ready) return;
		try {
			db = await openDatabase();
		} catch (error) {
			console.warn('[Fluctara offline] DB unavailable:', error);
			return;
		}
		isOnlineState = typeof navigator === 'undefined' ? true : navigator.onLine;
		updateStatus();
		await refreshQueueLength();
		await this.checkStorageQuota();
		networkListeners = wireNetworkListeners({
			onOnline: () => {
				isOnlineState = true;
				dispatch('online');
				updateStatus();
				this.processSync().catch(() => {});
			},
			onOffline: () => {
				isOnlineState = false;
				dispatch('offline');
				updateStatus();
			}
		});
		if (schedulerHandle === null) {
			schedulerHandle = setInterval(() => {
				if (!isOnlineState) return;
				this.processSync().catch(() => {});
				this.clearExpiredCache().catch(() => {});
			}, DEFAULT_SYNC_INTERVAL_MS);
		}
		ready = true;
		dispatch('ready', { isOnline: isOnlineState });
	},

	tearDown(): void {
		if (schedulerHandle !== null) {
			clearInterval(schedulerHandle);
			schedulerHandle = null;
		}
		removeNetworkListeners(networkListeners);
		networkListeners = null;
		if (db) {
			db.close();
			db = null;
		}
		ready = false;
	},

	// ---- Generic CRUD ----

	async put<T extends { id?: string }>(
		storeName: StoreName,
		data: T,
		options: { queue?: boolean } = {}
	): Promise<T & { id: string }> {
		const queue = options.queue ?? (storeName !== 'settings' && storeName !== 'cache');
		const record = {
			...data,
			id: data.id ?? generateId(),
			updatedAt: Date.now(),
			synced: false
		} as T & { id: string; updatedAt: number; synced: boolean };
		await putRaw(requireDb(), storeName, record);
		if (queue) {
			queueLength = await enqueueSync(
				requireDb(),
				'put',
				storeName,
				record as { id: string } & Record<string, unknown>
			);
			if (isOnlineState) this.processSync().catch(() => {});
		}
		return record;
	},

	get<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
		return getRaw<T>(requireDb(), storeName, key);
	},

	getAll<T>(storeName: StoreName, query?: { index: string; value: IDBValidKey }): Promise<T[]> {
		return query
			? getAllRaw<T>(requireDb(), storeName, query.index, query.value)
			: getAllRaw<T>(requireDb(), storeName);
	},

	async delete(storeName: StoreName, key: IDBValidKey, { queue = true } = {}): Promise<void> {
		await deleteRaw(requireDb(), storeName, key);
		if (queue) {
			queueLength = await enqueueSync(requireDb(), 'delete', storeName, { id: String(key) });
			if (isOnlineState) this.processSync().catch(() => {});
		}
	},

	clear(storeName: StoreName): Promise<void> {
		return clearRaw(requireDb(), storeName);
	},

	query<T>(storeName: StoreName, indexName: string, value: IDBValidKey): Promise<T[]> {
		return getAllRaw<T>(requireDb(), storeName, indexName, value);
	},

	// ---- Domain helpers (delegated) ----

	saveSession: (p: Partial<SessionRecord>) => domain.saveSession(putFn, p),
	getSessions: (o: { startDate?: number; endDate?: number; limit?: number } = {}) =>
		domain.listSessions(requireDb(), o),
	getSessionById: (id: string) => domain.getSessionById(requireDb(), id),
	savePreset: (p: Partial<PresetRecord>) => domain.savePreset(putFn, p),
	getPresets: () => domain.listPresets(requireDb()),
	getPresetById: (id: string) => domain.getPresetById(requireDb(), id),
	saveBiometricData: (
		d: { sessionId: string } & Partial<BiometricRecord> & Record<string, unknown>
	) => domain.saveBiometricData(putFn, d),
	getBiometricsBySession: (sid: string) => domain.getBiometricsBySession(requireDb(), sid),
	saveSetting: (key: string, value: unknown) => domain.saveSetting(requireDb(), key, value),
	getSetting: <T = unknown>(key: string, defaultValue: T | null = null) =>
		domain.getSetting<T>(requireDb(), key, defaultValue),
	getAllSettings: () => domain.getAllSettings(requireDb()),

	// ---- Cache ----

	cacheData: (key: string, data: unknown, ttl?: number) =>
		cache.cacheData(requireDb(), key, data, ttl),
	getCachedData: <T = unknown>(key: string) => cache.getCachedData<T>(requireDb(), key),
	clearExpiredCache: () => cache.clearExpiredCache(requireDb()),

	// ---- Sync ----

	async processSync(): Promise<{ successCount: number; failCount: number }> {
		if (!isOnlineState || syncInFlight || !db) return { successCount: 0, failCount: 0 };
		syncInFlight = true;
		updateStatus();
		await refreshQueueLength();
		if (queueLength === 0) {
			syncInFlight = false;
			updateStatus();
			return { successCount: 0, failCount: 0 };
		}
		dispatch('sync-started', { itemCount: queueLength });
		const result = await drainQueue(db);
		queueLength = result.queueLength;
		lastSyncTime = Date.now();
		syncInFlight = false;
		updateStatus();
		dispatch('sync-completed', {
			successCount: result.successCount,
			failCount: result.failCount
		});
		return { successCount: result.successCount, failCount: result.failCount };
	},

	// ---- Storage ----

	async checkStorageQuota(): Promise<StorageInfo | null> {
		if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
		const estimate = await navigator.storage.estimate();
		storageInfo = {
			usage: estimate.usage ?? 0,
			quota: estimate.quota ?? 0,
			usagePercent: estimate.quota ? ((estimate.usage ?? 0) / estimate.quota) * 100 : 0
		};
		if (storageInfo.usagePercent > DEFAULT_QUOTA_WARN_PCT) {
			dispatch('storage-warning', { ...storageInfo });
		}
		return storageInfo;
	},

	async requestPersistentStorage(): Promise<boolean> {
		if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
		return navigator.storage.persist();
	},

	cleanupOldData: (daysToKeep: number = 30) =>
		domain.cleanupOldData(requireDb(), daysToKeep, () => cache.clearExpiredCache(requireDb())),

	// ---- Export / import ----

	exportData: () => io.exportData(requireDb()),

	async importData(payload: io.ImportPayload): Promise<void> {
		const counts = await io.importData(requireDb(), putFn, payload);
		dispatch('import-completed', counts);
	}
};
