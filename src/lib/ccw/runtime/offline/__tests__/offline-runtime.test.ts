// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline runtime tests
import 'fake-indexeddb/auto';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

type OfflineModule = typeof import('../offline-runtime.svelte');

async function freshFakeIndexedDB(): Promise<void> {
	// Wipe the fake IDB between tests so each test opens a clean DB.
	const mod = (await import('fake-indexeddb')) as unknown as {
		indexedDB: IDBFactory & { constructor: new () => IDBFactory };
		IDBKeyRange: unknown;
	};
	Object.defineProperty(globalThis, 'indexedDB', {
		value: new mod.indexedDB.constructor(),
		writable: true,
		configurable: true
	});
	Object.defineProperty(globalThis, 'IDBKeyRange', {
		value: mod.IDBKeyRange,
		writable: true,
		configurable: true
	});
}

describe('offline runtime', () => {
	let offline: OfflineModule['offline'];

	beforeEach(async () => {
		await freshFakeIndexedDB();
		vi.resetModules();
		vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
		const mod = await import('../offline-runtime.svelte');
		offline = mod.offline;
		await offline.bootstrap();
	});

	afterEach(() => {
		offline.tearDown();
		vi.unstubAllGlobals();
	});

	it('reports ready after bootstrap', () => {
		expect(offline.ready).toBe(true);
		expect(offline.status).toBe('idle');
	});

	it('saves and reloads a session record', async () => {
		const saved = await offline.saveSession({
			duration: 1500,
			coherenceAvg: 0.82,
			layer: 7,
			parameters: { carrier: 432 }
		});
		expect(saved.id).toBeDefined();
		const reloaded = await offline.getSessionById(saved.id);
		expect(reloaded?.duration).toBe(1500);
		expect(reloaded?.coherenceAvg).toBe(0.82);
		expect(reloaded?.layer).toBe(7);
		expect(reloaded?.parameters).toEqual({ carrier: 432 });
	});

	it('filters session list by date range and sorts newest first', async () => {
		await offline.saveSession({ id: 'old', timestamp: 1000, duration: 0, coherenceAvg: 0, layer: 1, parameters: {} });
		await offline.saveSession({ id: 'mid', timestamp: 5000, duration: 0, coherenceAvg: 0, layer: 1, parameters: {} });
		await offline.saveSession({ id: 'new', timestamp: 9000, duration: 0, coherenceAvg: 0, layer: 1, parameters: {} });
		const sessions = await offline.getSessions({ startDate: 4000, endDate: 9500 });
		expect(sessions.map((s) => s.id)).toEqual(['new', 'mid']);
	});

	it('stores biometrics by session and queries via index', async () => {
		await offline.saveBiometricData({ sessionId: 'abc', hr: 72 } as unknown as { sessionId: string });
		await offline.saveBiometricData({ sessionId: 'abc', hr: 74 } as unknown as { sessionId: string });
		await offline.saveBiometricData({ sessionId: 'other', hr: 99 } as unknown as { sessionId: string });
		const forSession = await offline.getBiometricsBySession('abc');
		expect(forSession).toHaveLength(2);
	});

	it('saves and reads settings', async () => {
		await offline.saveSetting('locale', 'de');
		expect(await offline.getSetting('locale')).toBe('de');
		expect(await offline.getSetting('missing', 'default')).toBe('default');
		const all = await offline.getAllSettings();
		expect(all.locale).toBe('de');
	});

	it('cacheData honours TTL and returns null after expiry', async () => {
		await offline.cacheData('foo', { x: 1 }, 50);
		expect(await offline.getCachedData('foo')).toEqual({ x: 1 });
		await new Promise((resolve) => setTimeout(resolve, 80));
		expect(await offline.getCachedData('foo')).toBeNull();
	});

	it('clearExpiredCache removes only stale rows', async () => {
		await offline.cacheData('alive', { x: 1 }, 5_000);
		await offline.cacheData('dead', { x: 2 }, 1);
		await new Promise((resolve) => setTimeout(resolve, 10));
		await offline.clearExpiredCache();
		expect(await offline.getCachedData('alive')).toEqual({ x: 1 });
		expect(await offline.getCachedData('dead')).toBeNull();
	});

	it('queues mutations while offline and drains them when back online', async () => {
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
		window.dispatchEvent(new Event('offline'));
		await offline.saveSession({ duration: 100, coherenceAvg: 0, layer: 1, parameters: {} });
		expect(offline.queueLength).toBeGreaterThan(0);
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
		window.dispatchEvent(new Event('online'));
		// The online handler fires processSync in the background; run our own
		// drain loop until the queue settles (with a safety cap).
		for (let i = 0; i < 10 && offline.queueLength > 0; i++) {
			await offline.processSync();
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(offline.queueLength).toBe(0);
		expect(offline.lastSyncTime).not.toBeNull();
	});

	it('retries failing sync items up to 3 times then drops them', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () => new Response('error', { status: 500 }))
		);
		await offline.saveSession({ duration: 100, coherenceAvg: 0, layer: 1, parameters: {} });
		for (let i = 0; i < 10 && offline.queueLength > 0; i++) {
			await offline.processSync();
			await new Promise((resolve) => setTimeout(resolve, 10));
		}
		expect(offline.queueLength).toBe(0);
	});

	it('export/import preserves session and preset data', async () => {
		await offline.saveSession({ id: 'A', duration: 1, coherenceAvg: 0, layer: 1, parameters: {} });
		await offline.savePreset({ id: 'p1', name: 'P1', createdAt: 1, updatedAt: 1 });
		const exported = await offline.exportData();
		expect(exported.version).toBe(1);
		expect(exported.sessions).toHaveLength(1);
		expect(exported.presets).toHaveLength(1);
		await offline.clear('sessions');
		await offline.clear('presets');
		await offline.importData(exported);
		expect((await offline.getSessions()).length).toBe(1);
		expect((await offline.getPresets()).length).toBe(1);
	});

	it('import rejects payload without a version', async () => {
		await expect(offline.importData({} as never)).rejects.toThrow(/invalid import payload/);
	});

	it('dispatches fluctara:offline:online on transition', async () => {
		const listener = vi.fn();
		window.addEventListener('fluctara:offline:online', listener as EventListener);
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
		window.dispatchEvent(new Event('offline'));
		Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
		window.dispatchEvent(new Event('online'));
		expect(listener).toHaveBeenCalledTimes(1);
		window.removeEventListener('fluctara:offline:online', listener as EventListener);
	});
});
