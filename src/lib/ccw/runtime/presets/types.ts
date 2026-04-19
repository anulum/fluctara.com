// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Preset Types

export type PresetKind = 'binaural' | 'isochronic' | 'solfeggio' | 'noise';
export type PresetSource = 'builtin' | 'user';

export interface SessionPreset {
	id: string;
	name: string;
	description: string;
	kind: PresetKind;
	carrierHz: number;
	beatHz: number;
	amplitude: number;
	durationSec: number;
	noiseColor: 'white' | 'pink' | 'brown';
	tags: string[];
	createdAt: number;
	source: PresetSource;
}

export const PRESET_STORAGE_KEY = 'fluctara:session-presets';
export const DEFAULT_PRESET_DURATION_SEC = 600;
