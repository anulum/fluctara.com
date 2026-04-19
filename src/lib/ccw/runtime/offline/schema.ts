// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Schema + Constants
//
// Object-store layout and domain record shapes shared across the offline
// runtime modules. Bumping DB_VERSION here also bumps the migration path in
// `db.ts#openDatabase()`.

export const DB_NAME = 'fluctara_offline_db';
export const DB_VERSION = 1;
export const DEFAULT_SYNC_INTERVAL_MS = 30_000;
export const DEFAULT_QUOTA_WARN_PCT = 80;
export const MAX_SYNC_RETRIES = 3;
export const SYNC_ENDPOINT_PREFIX = '/api/v1/sync';

export type StoreName =
	| 'sessions'
	| 'presets'
	| 'biometrics'
	| 'settings'
	| 'syncQueue'
	| 'cache';

export interface StoreSchema {
	keyPath: string;
	indexes?: string[];
}

export const STORES: Record<StoreName, StoreSchema> = {
	sessions: { keyPath: 'id', indexes: ['timestamp', 'synced', 'userId'] },
	presets: { keyPath: 'id', indexes: ['name', 'synced', 'isPublic'] },
	biometrics: { keyPath: 'id', indexes: ['sessionId', 'timestamp', 'synced'] },
	settings: { keyPath: 'key' },
	syncQueue: { keyPath: 'id', indexes: ['timestamp', 'type'] },
	cache: { keyPath: 'key', indexes: ['expiry'] }
};

// ---- Domain record shapes ----

export interface SessionRecord {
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

export interface PresetRecord {
	id: string;
	createdAt: number;
	updatedAt: number;
	synced?: boolean;
	[key: string]: unknown;
}

export interface BiometricRecord {
	id: string;
	sessionId: string;
	timestamp: number;
	synced?: boolean;
	[key: string]: unknown;
}

export interface SettingRecord {
	key: string;
	value: unknown;
	updatedAt: number;
}

export interface CacheRecord {
	key: string;
	data: unknown;
	expiry: number;
	createdAt: number;
}

export interface SyncQueueItem {
	id: string;
	operation: 'put' | 'delete';
	storeName: StoreName;
	data: { id: string } & Record<string, unknown>;
	timestamp: number;
	retries: number;
}

export interface StorageInfo {
	usage: number;
	quota: number;
	usagePercent: number;
}

export type OfflineStatus = 'idle' | 'syncing' | 'offline';

/** Short collision-resistant ID for queue items and anonymous records. */
export function generateId(): string {
	return `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
