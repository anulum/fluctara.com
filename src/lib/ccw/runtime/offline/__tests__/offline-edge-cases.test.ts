// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Runtime Edge-Case Tests
//
// Covers retention cleanup, teardown, and the DB-unavailable branches that
// the happy-path suite does not exercise.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

async function freshFakeIndexedDB(): Promise<void> {
	vi.resetModules();
	const fid = (await import('fake-indexeddb')) as unknown as {
		default?: { IDBFactory: new () => IDBFactory };
		IDBFactory?: new () => IDBFactory;
	};
	const Factory = fid.default?.IDBFactory ?? fid.IDBFactory;
	if (!Factory) throw new Error('fake-indexeddb did not expose IDBFactory');
	(globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = new Factory();
}

async function loadModule() {
	const mod = await import('../offline-runtime.svelte');
	return mod;
}

// The facade's `put` forces `synced: false`; to prime records with synced=true
// we must bypass it and call putRaw on the underlying DB handle directly.
async function markSynced(
	storeName: 'sessions' | 'biometrics',
	id: string
): Promise<void> {
	const { putRaw, openDatabase } = await import('../db');
	const db = await openDatabase();
	const tx = db.transaction(storeName, 'readonly');
	const store = tx.objectStore(storeName);
	const rec: unknown = await new Promise((resolve, reject) => {
		const req = store.get(id);
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error);
	});
	if (!rec) throw new Error(`no ${storeName} record for ${id}`);
	(rec as Record<string, unknown>).synced = true;
	await putRaw(db, storeName, rec as { id: string });
	db.close();
}

describe('offline — cleanupOldData retention', () => {
	beforeEach(async () => {
		await freshFakeIndexedDB();
	});

	afterEach(async () => {
		const { offline } = await loadModule();
		offline.tearDown();
	});

	it('deletes synced sessions older than cutoff but keeps unsynced ones', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const now = Date.now();
		const oneDay = 24 * 60 * 60 * 1000;

		const oldSynced = await offline.saveSession({
			timestamp: now - 60 * oneDay,
			duration: 100,
			coherenceAvg: 0.5,
			layer: 1,
			parameters: {}
		});
		const oldUnsynced = await offline.saveSession({
			timestamp: now - 60 * oneDay,
			duration: 100,
			coherenceAvg: 0.5,
			layer: 1,
			parameters: {}
		});
		const freshSynced = await offline.saveSession({
			timestamp: now - 5 * oneDay,
			duration: 100,
			coherenceAvg: 0.5,
			layer: 1,
			parameters: {}
		});

		// Flip `synced=true` on oldSynced + freshSynced via the DB directly
		// (the sync queue would normally do this after a successful drain; the
		// facade's `put` forces synced=false so we can't round-trip through it).
		for (const id of [oldSynced.id, freshSynced.id]) {
			await markSynced('sessions', id);
		}

		await offline.cleanupOldData(30);

		expect(await offline.get('sessions', oldSynced.id)).toBeUndefined();
		expect(await offline.get('sessions', oldUnsynced.id)).toBeDefined();
		expect(await offline.get('sessions', freshSynced.id)).toBeDefined();
	});

	it('deletes synced biometrics older than cutoff', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const now = Date.now();
		const oneDay = 24 * 60 * 60 * 1000;
		const oldRec = await offline.saveBiometricData({
			sessionId: 's1',
			timestamp: now - 60 * oneDay
		});
		const oldRecId = oldRec.id;
		const fresh = await offline.saveBiometricData({
			sessionId: 's1',
			timestamp: now - 5 * oneDay
		});

		for (const id of [oldRecId, fresh.id]) {
			await markSynced('biometrics', id);
		}

		await offline.cleanupOldData(30);

		expect(await offline.get('biometrics', oldRecId)).toBeUndefined();
		expect(await offline.get('biometrics', fresh.id)).toBeDefined();
	});

	it('default retention is 30 days when daysToKeep omitted', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const saved = await offline.saveSession({
			timestamp: Date.now() - 100 * 24 * 60 * 60 * 1000,
			duration: 1,
			coherenceAvg: 0,
			layer: 1,
			parameters: {}
		});
		await markSynced('sessions', saved.id);
		await offline.cleanupOldData();
		expect(await offline.get('sessions', saved.id)).toBeUndefined();
	});

	it('invokes the cache cleaner as part of the retention sweep', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		await offline.cacheData('expired', 'data', -1000); // already expired
		await offline.cacheData('live', 'data', 60_000);
		await offline.cleanupOldData(30);
		expect(await offline.getCachedData('expired')).toBeNull();
		expect(await offline.getCachedData('live')).toBe('data');
	});
});

describe('offline — tearDown + storage quota', () => {
	beforeEach(async () => {
		await freshFakeIndexedDB();
	});

	it('tearDown clears scheduler, listeners, and readiness', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		expect(offline.ready).toBe(true);
		offline.tearDown();
		expect(offline.ready).toBe(false);
	});

	it('tearDown is idempotent (safe to call twice)', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		offline.tearDown();
		expect(() => offline.tearDown()).not.toThrow();
	});

	it('bootstrap without IndexedDB warns and does not set ready', async () => {
		const original = (globalThis as unknown as { indexedDB?: IDBFactory }).indexedDB;
		delete (globalThis as unknown as { indexedDB?: IDBFactory }).indexedDB;
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
		try {
			vi.resetModules();
			const { offline } = await loadModule();
			await offline.bootstrap();
			expect(offline.ready).toBe(false);
			expect(warn).toHaveBeenCalled();
		} finally {
			warn.mockRestore();
			if (original) {
				(globalThis as unknown as { indexedDB: IDBFactory }).indexedDB = original;
			}
		}
	});

	it('checkStorageQuota returns null when navigator.storage is missing', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const originalStorage = (navigator as unknown as { storage?: StorageManager }).storage;
		(navigator as unknown as { storage?: StorageManager }).storage =
			undefined as unknown as StorageManager;
		try {
			const out = await offline.checkStorageQuota();
			expect(out).toBeNull();
		} finally {
			(navigator as unknown as { storage?: StorageManager }).storage = originalStorage;
		}
	});

	it('requestPersistentStorage returns false when navigator.storage is missing', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const originalStorage = (navigator as unknown as { storage?: StorageManager }).storage;
		(navigator as unknown as { storage?: StorageManager }).storage =
			undefined as unknown as StorageManager;
		try {
			expect(await offline.requestPersistentStorage()).toBe(false);
		} finally {
			(navigator as unknown as { storage?: StorageManager }).storage = originalStorage;
		}
	});

	it('checkStorageQuota computes usagePercent and dispatches warning above threshold', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const fakeEstimate = vi.fn().mockResolvedValue({ usage: 950, quota: 1000 });
		(navigator as unknown as { storage: StorageManager }).storage = {
			estimate: fakeEstimate,
			persist: async () => true,
			persisted: async () => true
		} as unknown as StorageManager;
		const events: Event[] = [];
		const listener = (e: Event) => events.push(e);
		window.addEventListener('fluctara:offline:storage-warning', listener);
		try {
			const info = await offline.checkStorageQuota();
			expect(info?.usagePercent).toBe(95);
			expect(events.length).toBeGreaterThan(0);
		} finally {
			window.removeEventListener('fluctara:offline:storage-warning', listener);
		}
	});
});

describe('offline — importData version guard', () => {
	beforeEach(async () => {
		await freshFakeIndexedDB();
	});

	afterEach(async () => {
		const { offline } = await loadModule();
		offline.tearDown();
	});

	it('rejects payloads missing the version field', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		await expect(offline.importData({} as unknown as { version: number })).rejects.toThrow(
			/invalid import payload/
		);
	});

	it('imports sessions + presets + settings and assigns fresh IDs', async () => {
		const { offline } = await loadModule();
		await offline.bootstrap();
		const events: CustomEvent[] = [];
		const listener = (e: Event) => events.push(e as CustomEvent);
		window.addEventListener('fluctara:offline:import-completed', listener);
		try {
			await offline.importData({
				version: 1,
				sessions: [
					{ id: 'old-1', timestamp: Date.now(), duration: 0, coherenceAvg: 0, layer: 1, parameters: {} }
				],
				presets: [{ id: 'old-p', name: 'X', createdAt: 0, updatedAt: 0 }],
				settings: { theme: 'dark' }
			});
			const sessions = await offline.getSessions();
			expect(sessions.length).toBe(1);
			expect(sessions[0].id).not.toBe('old-1'); // fresh id assigned
			expect(await offline.getSetting('theme')).toBe('dark');
			expect(events.length).toBe(1);
			expect(events[0].detail).toEqual({ sessions: 1, presets: 1 });
		} finally {
			window.removeEventListener('fluctara:offline:import-completed', listener);
		}
	});
});
