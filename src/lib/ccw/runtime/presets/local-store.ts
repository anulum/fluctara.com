// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Local Session Preset Storage + Built-in Catalogue

import { PRESET_STORAGE_KEY, type SessionPreset } from './types';

export const BUILT_IN_PRESETS: ReadonlyArray<SessionPreset> = [
	{
		id: 'builtin-alpha-focus',
		name: 'Alpha focus',
		description: '10 Hz alpha binaural for sustained attention.',
		kind: 'binaural',
		carrierHz: 200,
		beatHz: 10,
		amplitude: 0.7,
		durationSec: 1_200,
		noiseColor: 'pink',
		tags: ['focus', 'alpha', 'work'],
		createdAt: 0,
		source: 'builtin'
	},
	{
		id: 'builtin-theta-meditation',
		name: 'Theta meditation',
		description: '6 Hz theta binaural for deep meditation.',
		kind: 'binaural',
		carrierHz: 180,
		beatHz: 6,
		amplitude: 0.65,
		durationSec: 2_400,
		noiseColor: 'pink',
		tags: ['meditation', 'theta'],
		createdAt: 0,
		source: 'builtin'
	},
	{
		id: 'builtin-delta-sleep',
		name: 'Delta sleep',
		description: '2 Hz delta binaural for sleep onset.',
		kind: 'binaural',
		carrierHz: 150,
		beatHz: 2,
		amplitude: 0.5,
		durationSec: 3_600,
		noiseColor: 'brown',
		tags: ['sleep', 'delta', 'rest'],
		createdAt: 0,
		source: 'builtin'
	},
	{
		id: 'builtin-gamma-insight',
		name: 'Gamma insight',
		description: '40 Hz gamma binaural for flow-state and insight.',
		kind: 'binaural',
		carrierHz: 220,
		beatHz: 40,
		amplitude: 0.7,
		durationSec: 1_800,
		noiseColor: 'white',
		tags: ['gamma', 'insight', 'flow'],
		createdAt: 0,
		source: 'builtin'
	},
	{
		id: 'builtin-solfeggio-528',
		name: 'Solfeggio 528 Hz',
		description: 'Pure 528 Hz tone — "love frequency" in the solfeggio scale.',
		kind: 'solfeggio',
		carrierHz: 528,
		beatHz: 0,
		amplitude: 0.55,
		durationSec: 600,
		noiseColor: 'pink',
		tags: ['solfeggio', '528', 'heart'],
		createdAt: 0,
		source: 'builtin'
	},
	{
		id: 'builtin-pink-rest',
		name: 'Pink noise rest',
		description: 'Broadband pink noise for background masking.',
		kind: 'noise',
		carrierHz: 0,
		beatHz: 0,
		amplitude: 0.45,
		durationSec: 2_400,
		noiseColor: 'pink',
		tags: ['noise', 'pink', 'rest'],
		createdAt: 0,
		source: 'builtin'
	}
];

export function loadUserPresets(): SessionPreset[] {
	if (typeof localStorage === 'undefined') return [];
	try {
		const raw = localStorage.getItem(PRESET_STORAGE_KEY);
		if (!raw) return [];
		const parsed = JSON.parse(raw) as unknown;
		if (!Array.isArray(parsed)) return [];
		return parsed.filter(isSessionPreset);
	} catch {
		return [];
	}
}

export function saveUserPresets(presets: ReadonlyArray<SessionPreset>): void {
	if (typeof localStorage === 'undefined') return;
	try {
		const sanitized = presets.filter((p) => p.source === 'user');
		localStorage.setItem(PRESET_STORAGE_KEY, JSON.stringify(sanitized));
	} catch {
		/* quota full / disabled — silent */
	}
}

export function allPresets(): SessionPreset[] {
	return [...BUILT_IN_PRESETS, ...loadUserPresets()];
}

export function findPreset(id: string): SessionPreset | null {
	return allPresets().find((p) => p.id === id) ?? null;
}

function isSessionPreset(value: unknown): value is SessionPreset {
	if (!value || typeof value !== 'object') return false;
	const p = value as Record<string, unknown>;
	return (
		typeof p.id === 'string' &&
		typeof p.name === 'string' &&
		typeof p.kind === 'string' &&
		typeof p.carrierHz === 'number' &&
		typeof p.beatHz === 'number' &&
		typeof p.amplitude === 'number' &&
		typeof p.durationSec === 'number'
	);
}
