// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Domain Helpers
//
// Thin typed wrappers that shape inbound data, generate IDs, and delegate to
// the generic CRUD layer provided by the facade. Accepting a `put` callback
// keeps these helpers agnostic of the facade's reactive state while still
// honouring its sync-queue policy.

import { deleteRaw, getAllRaw, getRaw, putRaw } from './db';
import {
	generateId,
	type BiometricRecord,
	type PresetRecord,
	type SessionRecord,
	type SettingRecord
} from './schema';

export type PutFn = <T extends { id?: string }>(
	storeName: 'sessions' | 'presets' | 'biometrics',
	data: T,
	options?: { queue?: boolean }
) => Promise<T & { id: string }>;

// ---- Sessions ----

export async function saveSession(put: PutFn, partial: Partial<SessionRecord>): Promise<SessionRecord> {
	return put<SessionRecord>('sessions', {
		id: partial.id ?? generateId(),
		timestamp: partial.timestamp ?? Date.now(),
		duration: partial.duration ?? 0,
		coherenceAvg: partial.coherenceAvg ?? 0,
		layer: partial.layer ?? 1,
		parameters: partial.parameters ?? {},
		...partial
	});
}

export async function listSessions(
	db: IDBDatabase,
	options: { startDate?: number; endDate?: number; limit?: number } = {}
): Promise<SessionRecord[]> {
	let sessions = await getAllRaw<SessionRecord>(db, 'sessions');
	if (options.startDate) sessions = sessions.filter((s) => s.timestamp >= options.startDate!);
	if (options.endDate) sessions = sessions.filter((s) => s.timestamp <= options.endDate!);
	sessions.sort((a, b) => b.timestamp - a.timestamp);
	if (options.limit) sessions = sessions.slice(0, options.limit);
	return sessions;
}

export function getSessionById(db: IDBDatabase, id: string): Promise<SessionRecord | undefined> {
	return getRaw<SessionRecord>(db, 'sessions', id);
}

// ---- Presets ----

export async function savePreset(put: PutFn, partial: Partial<PresetRecord>): Promise<PresetRecord> {
	return put<PresetRecord>('presets', {
		id: partial.id ?? generateId(),
		createdAt: partial.createdAt ?? Date.now(),
		updatedAt: Date.now(),
		...partial
	});
}

export function listPresets(db: IDBDatabase): Promise<PresetRecord[]> {
	return getAllRaw<PresetRecord>(db, 'presets');
}

export function getPresetById(db: IDBDatabase, id: string): Promise<PresetRecord | undefined> {
	return getRaw<PresetRecord>(db, 'presets', id);
}

// ---- Biometrics ----

export async function saveBiometricData(
	put: PutFn,
	data: { sessionId: string } & Partial<BiometricRecord> & Record<string, unknown>
): Promise<BiometricRecord> {
	return put<BiometricRecord>('biometrics', {
		id: generateId(),
		timestamp: Date.now(),
		...data
	});
}

export function getBiometricsBySession(db: IDBDatabase, sessionId: string): Promise<BiometricRecord[]> {
	return getAllRaw<BiometricRecord>(db, 'biometrics', 'sessionId', sessionId);
}

// ---- Settings (no sync queue) ----

export async function saveSetting(
	db: IDBDatabase,
	key: string,
	value: unknown
): Promise<SettingRecord> {
	const record: SettingRecord = { key, value, updatedAt: Date.now() };
	await putRaw<SettingRecord & { id: string }>(db, 'settings', { ...record, id: key });
	return record;
}

export async function getSetting<T = unknown>(
	db: IDBDatabase,
	key: string,
	defaultValue: T | null = null
): Promise<T | null> {
	const record = await getRaw<SettingRecord>(db, 'settings', key);
	return record ? (record.value as T) : defaultValue;
}

export async function getAllSettings(db: IDBDatabase): Promise<Record<string, unknown>> {
	const rows = await getAllRaw<SettingRecord>(db, 'settings');
	return rows.reduce<Record<string, unknown>>((acc, row) => {
		acc[row.key] = row.value;
		return acc;
	}, {});
}

// ---- Retention cleanup ----

export async function cleanupOldData(
	db: IDBDatabase,
	daysToKeep: number,
	clearExpiredCache: () => Promise<void>
): Promise<void> {
	const cutoff = Date.now() - daysToKeep * 24 * 60 * 60 * 1000;
	for (const s of await getAllRaw<SessionRecord>(db, 'sessions')) {
		if (s.timestamp < cutoff && s.synced) await deleteRaw(db, 'sessions', s.id);
	}
	for (const b of await getAllRaw<BiometricRecord>(db, 'biometrics')) {
		if (b.timestamp < cutoff && b.synced) await deleteRaw(db, 'biometrics', b.id);
	}
	await clearExpiredCache();
}
