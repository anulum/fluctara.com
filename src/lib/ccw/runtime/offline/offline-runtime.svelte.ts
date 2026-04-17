// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — CCW Offline Runtime (IndexedDB queue + sync reconciliation)

/**
 * Offline data manager. Parity-grade with CCW Standalone's
 * `offline-sync.js`, extended with Svelte 5 runes so pages can react
 * to network/queue state directly.
 *
 * Stores (object stores in the IndexedDB database `fluctara_offline_db`):
 *   - sessions      – recorded session metadata
 *   - presets       – user-authored protocol presets
 *   - biometrics    – time-series biometric samples tied to sessions
 *   - settings      – key/value user settings
 *   - syncQueue     – pending mutations awaiting replay
 *   - cache         – TTL-bounded opaque cache of fetched payloads
 *
 * Public API on the exported `offline` store:
 *   - put / get / getAll / delete / clear / query  – generic CRUD
 *   - saveSession / getSessions / getSessionById
 *   - savePreset / getPresets / getPresetById
 *   - saveBiometricData / getBiometricsBySession
 *   - saveSetting / getSetting / getAllSettings
 *   - cacheData / getCachedData / clearExpiredCache
 *   - queueSync / processSync
 *   - requestPersistentStorage / checkStorageQuota
 *   - cleanupOldData / exportData / importData
 *   - bootstrap / tearDown
 *
 * Reactive getters:
 *   - status        – one of 'idle' | 'syncing' | 'offline'
 *   - isOnline      – boolean
 *   - lastSyncTime  – epoch ms or null
 *   - queueLength   – current syncQueue row count (updated after
 *                     processSync completes)
 *   - storageInfo   – { usage, quota, usagePercent } or null
 *   - ready         – true once the DB has opened
 *
 * Events dispatched on `window` as `fluctara:offline:<name>`:
 *   - ready | online | offline | sync-started | sync-completed |
 *     storage-warning | import-completed
 */

export type StoreName =
	| 'sessions'
	| 'presets'
	| 'biometrics'
	| 'settings'
	| 'syncQueue'
	| 'cache';

interface StoreSchema {
	keyPath: string;
	indexes?: string[];
}

const DB_NAME = 'fluctara_offline_db';
const DB_VERSION = 1;
const DEFAULT_SYNC_INTERVAL_MS = 30_000;
const DEFAULT_QUOTA_WARN_PCT = 80;
const MAX_SYNC_RETRIES = 3;
const SYNC_ENDPOINT_PREFIX = '/api/v1/sync';

const STORES: Record<StoreName, StoreSchema> = {
	sessions: { keyPath: 'id', indexes: ['timestamp', 'synced', 'userId'] },
	presets: { keyPath: 'id', indexes: ['name', 'synced', 'isPublic'] },
	biometrics: { keyPath: 'id', indexes: ['sessionId', 'timestamp', 'synced'] },
	settings: { keyPath: 'key' },
	syncQueue: { keyPath: 'id', indexes: ['timestamp', 'type'] },
	cache: { keyPath: 'key', indexes: ['expiry'] }
};

interface SessionRecord {
	id: string;
	timestamp: number;
	duration: number;
	coherenceAvg: number;
	layer: number;
	parameters: Record<string, unknown>;
	synced?: boolean;
	updatedAt?: number;
	[key: string]: unknown;
}

interface PresetRecord {
	id: string;
	createdAt: number;
	updatedAt: number;
	synced?: boolean;
	[key: string]: unknown;
}

interface BiometricRecord {
	id: string;
	sessionId: string;
	timestamp: number;
	synced?: boolean;
	[key: string]: unknown;
}

interface SettingRecord {
	key: string;
	value: unknown;
	updatedAt: number;
}

interface CacheRecord {
	key: string;
	data: unknown;
	expiry: number;
	createdAt: number;
}

interface SyncQueueItem {
	id: string;
	operation: 'put' | 'delete';
	storeName: StoreName;
	data: { id: string } & Record<string, unknown>;
	timestamp: number;
	retries: number;
}

interface StorageInfo {
	usage: number;
	quota: number;
	usagePercent: number;
}

export type OfflineStatus = 'idle' | 'syncing' | 'offline';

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
let onlineListener: (() => void) | null = null;
let offlineListener: (() => void) | null = null;

function dispatch(event: string, detail: Record<string, unknown> = {}): void {
	if (typeof window === 'undefined') return;
	window.dispatchEvent(new CustomEvent(`fluctara:offline:${event}`, { detail }));
}

function updateStatus(): void {
	if (!isOnlineState) status = 'offline';
	else if (syncInFlight) status = 'syncing';
	else status = 'idle';
}

function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

// ---- IndexedDB lifecycle ----

function openDatabase(): Promise<IDBDatabase> {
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

function runTransaction<T>(
	storeName: StoreName,
	mode: IDBTransactionMode,
	handler: (store: IDBObjectStore) => Promise<T> | T
): Promise<T> {
	return new Promise((resolve, reject) => {
		if (!db) {
			reject(new Error('offline DB not initialised'));
			return;
		}
		const tx = db.transaction(storeName, mode);
		const store = tx.objectStore(storeName);
		tx.onerror = () => reject(tx.error ?? new Error('transaction failed'));
		tx.onabort = () => reject(tx.error ?? new Error('transaction aborted'));
		Promise.resolve(handler(store)).then(resolve).catch(reject);
	});
}

async function putRaw<T extends { id: string }>(
	storeName: StoreName,
	record: T
): Promise<T> {
	return runTransaction(storeName, 'readwrite', (store) => {
		return new Promise<T>((resolve, reject) => {
			const req = store.put(record);
			req.onsuccess = () => resolve(record);
			req.onerror = () => reject(req.error);
		});
	});
}

async function getRaw<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
	return runTransaction(storeName, 'readonly', (store) => {
		return new Promise<T | undefined>((resolve, reject) => {
			const req = store.get(key);
			req.onsuccess = () => resolve(req.result as T | undefined);
			req.onerror = () => reject(req.error);
		});
	});
}

async function getAllRaw<T>(storeName: StoreName, indexName?: string, value?: IDBValidKey): Promise<T[]> {
	return runTransaction(storeName, 'readonly', (store) => {
		return new Promise<T[]>((resolve, reject) => {
			const req = indexName && value !== undefined
				? store.index(indexName).getAll(value)
				: store.getAll();
			req.onsuccess = () => resolve((req.result ?? []) as T[]);
			req.onerror = () => reject(req.error);
		});
	});
}

async function deleteRaw(storeName: StoreName, key: IDBValidKey): Promise<void> {
	return runTransaction(storeName, 'readwrite', (store) => {
		return new Promise<void>((resolve, reject) => {
			const req = store.delete(key);
			req.onsuccess = () => resolve();
			req.onerror = () => reject(req.error);
		});
	});
}

async function clearRaw(storeName: StoreName): Promise<void> {
	return runTransaction(storeName, 'readwrite', (store) => {
		return new Promise<void>((resolve, reject) => {
			const req = store.clear();
			req.onsuccess = () => resolve();
			req.onerror = () => reject(req.error);
		});
	});
}

// ---- Sync queue ----

async function enqueueSync(
	operation: 'put' | 'delete',
	storeName: StoreName,
	data: { id: string } & Record<string, unknown>
): Promise<void> {
	const item: SyncQueueItem = {
		id: generateId(),
		operation,
		storeName,
		data,
		timestamp: Date.now(),
		retries: 0
	};
	await putRaw<SyncQueueItem>('syncQueue', item);
	queueLength = (await getAllRaw<SyncQueueItem>('syncQueue')).length;
	if (isOnlineState) offline.processSync().catch(() => { /* swallow; scheduler retries */ });
}

async function replayItem(item: SyncQueueItem): Promise<void> {
	const endpoint = `${SYNC_ENDPOINT_PREFIX}/${item.storeName}`;
	const response = await fetch(endpoint, {
		method: item.operation === 'delete' ? 'DELETE' : 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(item.data)
	});
	if (!response.ok) throw new Error(`sync HTTP ${response.status}`);
}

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
		queueLength = (await getAllRaw<SyncQueueItem>('syncQueue')).length;
		await this.checkStorageQuota();
		if (typeof window !== 'undefined') {
			// Clean up any stale listeners left over from a prior module
			// instance (e.g. after vi.resetModules in tests or hot-reload).
			const G = window as unknown as Record<string, EventListener | undefined>;
			if (G.__fluctara_offline_online) {
				window.removeEventListener('online', G.__fluctara_offline_online as EventListener);
			}
			if (G.__fluctara_offline_offline) {
				window.removeEventListener('offline', G.__fluctara_offline_offline as EventListener);
			}
			onlineListener = () => {
				isOnlineState = true;
				dispatch('online');
				updateStatus();
				this.processSync().catch(() => {});
			};
			offlineListener = () => {
				isOnlineState = false;
				dispatch('offline');
				updateStatus();
			};
			window.addEventListener('online', onlineListener);
			window.addEventListener('offline', offlineListener);
			G.__fluctara_offline_online = onlineListener as EventListener;
			G.__fluctara_offline_offline = offlineListener as EventListener;
		}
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
		if (typeof window !== 'undefined') {
			if (onlineListener) window.removeEventListener('online', onlineListener);
			if (offlineListener) window.removeEventListener('offline', offlineListener);
		}
		onlineListener = null;
		offlineListener = null;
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
		await putRaw(storeName, record);
		if (queue) await enqueueSync('put', storeName, record as { id: string } & Record<string, unknown>);
		return record;
	},

	async get<T>(storeName: StoreName, key: IDBValidKey): Promise<T | undefined> {
		return getRaw<T>(storeName, key);
	},

	async getAll<T>(storeName: StoreName, query?: { index: string; value: IDBValidKey }): Promise<T[]> {
		return query ? getAllRaw<T>(storeName, query.index, query.value) : getAllRaw<T>(storeName);
	},

	async delete(storeName: StoreName, key: IDBValidKey, { queue = true } = {}): Promise<void> {
		await deleteRaw(storeName, key);
		if (queue) await enqueueSync('delete', storeName, { id: String(key) });
	},

	async clear(storeName: StoreName): Promise<void> {
		await clearRaw(storeName);
	},

	async query<T>(storeName: StoreName, indexName: string, value: IDBValidKey): Promise<T[]> {
		return getAllRaw<T>(storeName, indexName, value);
	},

	// ---- Sessions ----

	async saveSession(partial: Partial<SessionRecord>): Promise<SessionRecord> {
		return this.put<SessionRecord>('sessions', {
			id: partial.id ?? generateId(),
			timestamp: partial.timestamp ?? Date.now(),
			duration: partial.duration ?? 0,
			coherenceAvg: partial.coherenceAvg ?? 0,
			layer: partial.layer ?? 1,
			parameters: partial.parameters ?? {},
			...partial
		});
	},

	async getSessions(options: { startDate?: number; endDate?: number; limit?: number } = {}): Promise<SessionRecord[]> {
		let sessions = await getAllRaw<SessionRecord>('sessions');
		if (options.startDate) sessions = sessions.filter((s) => s.timestamp >= options.startDate!);
		if (options.endDate) sessions = sessions.filter((s) => s.timestamp <= options.endDate!);
		sessions.sort((a, b) => b.timestamp - a.timestamp);
		if (options.limit) sessions = sessions.slice(0, options.limit);
		return sessions;
	},

	async getSessionById(id: string): Promise<SessionRecord | undefined> {
		return getRaw<SessionRecord>('sessions', id);
	},

	// ---- Presets ----

	async savePreset(partial: Partial<PresetRecord>): Promise<PresetRecord> {
		return this.put<PresetRecord>('presets', {
			id: partial.id ?? generateId(),
			createdAt: partial.createdAt ?? Date.now(),
			updatedAt: Date.now(),
			...partial
		});
	},

	async getPresets(): Promise<PresetRecord[]> {
		return getAllRaw<PresetRecord>('presets');
	},

	async getPresetById(id: string): Promise<PresetRecord | undefined> {
		return getRaw<PresetRecord>('presets', id);
	},

	// ---- Biometrics ----

	async saveBiometricData(
		data: { sessionId: string } & Partial<BiometricRecord> & Record<string, unknown>
	): Promise<BiometricRecord> {
		return this.put<BiometricRecord>('biometrics', {
			id: generateId(),
			timestamp: Date.now(),
			...data
		});
	},

	async getBiometricsBySession(sessionId: string): Promise<BiometricRecord[]> {
		return getAllRaw<BiometricRecord>('biometrics', 'sessionId', sessionId);
	},

	// ---- Settings ----

	async saveSetting(key: string, value: unknown): Promise<SettingRecord> {
		const record: SettingRecord = { key, value, updatedAt: Date.now() };
		await putRaw<SettingRecord & { id: string }>('settings', { ...record, id: key });
		return record;
	},

	async getSetting<T = unknown>(key: string, defaultValue: T | null = null): Promise<T | null> {
		const record = await getRaw<SettingRecord>('settings', key);
		return record ? (record.value as T) : defaultValue;
	},

	async getAllSettings(): Promise<Record<string, unknown>> {
		const rows = await getAllRaw<SettingRecord>('settings');
		return rows.reduce<Record<string, unknown>>((acc, row) => {
			acc[row.key] = row.value;
			return acc;
		}, {});
	},

	// ---- Cache ----

	async cacheData(key: string, data: unknown, ttl: number = 3_600_000): Promise<void> {
		await putRaw<CacheRecord & { id: string }>('cache', {
			id: key,
			key,
			data,
			expiry: Date.now() + ttl,
			createdAt: Date.now()
		});
	},

	async getCachedData<T = unknown>(key: string): Promise<T | null> {
		const record = await getRaw<CacheRecord>('cache', key);
		if (!record) return null;
		if (record.expiry < Date.now()) {
			await deleteRaw('cache', key);
			return null;
		}
		return record.data as T;
	},

	async clearExpiredCache(): Promise<void> {
		const now = Date.now();
		for (const record of await getAllRaw<CacheRecord>('cache')) {
			if (record.expiry < now) await deleteRaw('cache', record.key);
		}
	},

	// ---- Sync loop ----

	async processSync(): Promise<{ successCount: number; failCount: number }> {
		if (!isOnlineState || syncInFlight) return { successCount: 0, failCount: 0 };
		syncInFlight = true;
		updateStatus();
		const queue = await getAllRaw<SyncQueueItem>('syncQueue');
		if (queue.length === 0) {
			syncInFlight = false;
			updateStatus();
			queueLength = 0;
			return { successCount: 0, failCount: 0 };
		}
		dispatch('sync-started', { itemCount: queue.length });
		let successCount = 0;
		let failCount = 0;
		for (const item of queue) {
			try {
				await replayItem(item);
				await deleteRaw('syncQueue', item.id);
				if (item.operation !== 'delete') {
					const rec = await getRaw<Record<string, unknown>>(item.storeName, item.data.id);
					if (rec) {
						rec.synced = true;
						await putRaw(item.storeName, rec as { id: string });
					}
				}
				successCount++;
			} catch (error) {
				item.retries++;
				if (item.retries < MAX_SYNC_RETRIES) {
					await putRaw('syncQueue', item);
				} else {
					await deleteRaw('syncQueue', item.id);
					failCount++;
				}
				console.warn('[Fluctara offline] sync item failed:', error);
			}
		}
		queueLength = (await getAllRaw<SyncQueueItem>('syncQueue')).length;
		lastSyncTime = Date.now();
		syncInFlight = false;
		updateStatus();
		dispatch('sync-completed', { successCount, failCount });
		return { successCount, failCount };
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

	async cleanupOldData(daysToKeep: number = 30): Promise<void> {
		const cutoff = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;
		for (const s of await getAllRaw<SessionRecord>('sessions')) {
			if (s.timestamp < cutoff && s.synced) await deleteRaw('sessions', s.id);
		}
		for (const b of await getAllRaw<BiometricRecord>('biometrics')) {
			if (b.timestamp < cutoff && b.synced) await deleteRaw('biometrics', b.id);
		}
		await this.clearExpiredCache();
	},

	// ---- Export / import ----

	async exportData(): Promise<{
		sessions: SessionRecord[];
		presets: PresetRecord[];
		settings: Record<string, unknown>;
		exportedAt: number;
		version: number;
	}> {
		return {
			sessions: await getAllRaw<SessionRecord>('sessions'),
			presets: await getAllRaw<PresetRecord>('presets'),
			settings: await this.getAllSettings(),
			exportedAt: Date.now(),
			version: DB_VERSION
		};
	},

	async importData(payload: {
		version?: number;
		sessions?: Partial<SessionRecord>[];
		presets?: Partial<PresetRecord>[];
		settings?: Record<string, unknown>;
	}): Promise<void> {
		if (!payload?.version) throw new Error('invalid import payload');
		for (const s of payload.sessions ?? []) {
			await this.saveSession({ ...s, id: generateId() });
		}
		for (const p of payload.presets ?? []) {
			await this.savePreset({ ...p, id: generateId() });
		}
		for (const [key, value] of Object.entries(payload.settings ?? {})) {
			await this.saveSetting(key, value);
		}
		dispatch('import-completed', {
			sessions: payload.sessions?.length ?? 0,
			presets: payload.presets?.length ?? 0
		});
	}
};
