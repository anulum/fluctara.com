// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Offline Export / Import

import { getAllRaw } from './db';
import { getAllSettings, savePreset, saveSession, saveSetting, type PutFn } from './domain';
import {
	DB_VERSION,
	generateId,
	type PresetRecord,
	type SessionRecord
} from './schema';

export interface ExportPayload {
	sessions: SessionRecord[];
	presets: PresetRecord[];
	settings: Record<string, unknown>;
	exportedAt: number;
	version: number;
}

export async function exportData(db: IDBDatabase): Promise<ExportPayload> {
	return {
		sessions: await getAllRaw<SessionRecord>(db, 'sessions'),
		presets: await getAllRaw<PresetRecord>(db, 'presets'),
		settings: await getAllSettings(db),
		exportedAt: Date.now(),
		version: DB_VERSION
	};
}

export interface ImportPayload {
	version?: number;
	sessions?: Partial<SessionRecord>[];
	presets?: Partial<PresetRecord>[];
	settings?: Record<string, unknown>;
}

/**
 * Replay an export snapshot into the local store. Records get fresh IDs so
 * imports never collide with local state. Missing `version` rejects the
 * payload outright — callers should validate against the current
 * {@link DB_VERSION} or run a migration before importing older snapshots.
 */
export async function importData(
	db: IDBDatabase,
	put: PutFn,
	payload: ImportPayload
): Promise<{ sessions: number; presets: number }> {
	if (!payload?.version) throw new Error('invalid import payload');
	for (const s of payload.sessions ?? []) {
		await saveSession(put, { ...s, id: generateId() });
	}
	for (const p of payload.presets ?? []) {
		await savePreset(put, { ...p, id: generateId() });
	}
	for (const [key, value] of Object.entries(payload.settings ?? {})) {
		await saveSetting(db, key, value);
	}
	return { sessions: payload.sessions?.length ?? 0, presets: payload.presets?.length ?? 0 };
}
