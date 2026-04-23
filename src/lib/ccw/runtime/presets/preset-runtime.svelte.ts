// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Session Preset Runtime
//
// Reactive facade that owns the local preset registry (built-ins +
// user-saved) and dispatches a preset to the audio session-graph
// runtime by materialising a single-scene SessionPlan from its
// parameters.

import { startSessionAudioPlan, stopSessionAudioPlan } from '../audio-session/audio-session.svelte';
import type { SceneBody, SessionPlan } from '../audio/types';
import {
	BUILT_IN_PRESETS,
	allPresets,
	findPreset,
	loadUserPresets,
	saveUserPresets
} from './local-store';
import type { PresetKind, SessionPreset } from './types';

let builtins = $state<SessionPreset[]>([...BUILT_IN_PRESETS]);
let userPresets = $state<SessionPreset[]>(loadUserPresets());
let activePreset = $state<SessionPreset | null>(null);

function generatePresetId(): string {
	const rand = Math.random().toString(36).slice(2, 9);
	return `user-${Date.now()}-${rand}`;
}

function sceneBodyFor(preset: SessionPreset): SceneBody {
	switch (preset.kind) {
		case 'binaural':
			return {
				type: 'binaural',
				carrierHz: preset.carrierHz,
				beatHz: preset.beatHz,
				amplitude: preset.amplitude
			};
		case 'isochronic':
			return {
				type: 'isochronic',
				carrierHz: preset.carrierHz,
				pulseHz: preset.beatHz,
				amplitude: preset.amplitude,
				dutyCycle: 0.5
			};
		case 'solfeggio':
			return {
				type: 'solfeggio',
				frequencyHz: preset.carrierHz,
				amplitude: preset.amplitude
			};
		case 'noise':
			return {
				type: 'noise',
				color: preset.noiseColor,
				amplitude: preset.amplitude
			};
	}
}

function planFromPreset(preset: SessionPreset): SessionPlan {
	return {
		id: `preset-${preset.id}`,
		name: preset.name,
		description: preset.description,
		targetLayer: 7,
		scenes: [
			{
				id: preset.id,
				label: preset.name,
				durationMs: Math.max(30, preset.durationSec) * 1000,
				transitionInMs: 2_000,
				transitionCurve: 'raised-cosine',
				body: sceneBodyFor(preset)
			}
		],
		loop: false,
		masterVolume: 0.8
	};
}

export const presets = {
	get builtins(): ReadonlyArray<SessionPreset> { return builtins; },
	get user(): ReadonlyArray<SessionPreset> { return userPresets; },
	get all(): ReadonlyArray<SessionPreset> { return [...builtins, ...userPresets]; },
	get active(): SessionPreset | null { return activePreset; },

	getById(id: string): SessionPreset | null {
		return findPreset(id);
	},

	search(query: string): SessionPreset[] {
		const q = query.trim().toLowerCase();
		if (!q) return this.all as SessionPreset[];
		return allPresets().filter((p) => {
			const hay = `${p.name} ${p.description} ${p.tags.join(' ')}`.toLowerCase();
			return hay.includes(q);
		});
	},

	save(
		input: Omit<SessionPreset, 'id' | 'createdAt' | 'source'> & { id?: string }
	): SessionPreset {
		const id = input.id && input.id.startsWith('user-') ? input.id : generatePresetId();
		const next: SessionPreset = {
			...input,
			id,
			createdAt: Date.now(),
			source: 'user'
		};
		userPresets = [...userPresets.filter((p) => p.id !== id), next];
		saveUserPresets(userPresets);
		return next;
	},

	remove(id: string): void {
		userPresets = userPresets.filter((p) => p.id !== id);
		saveUserPresets(userPresets);
		if (activePreset?.id === id) activePreset = null;
	},

	play(id: string): SessionPreset {
		const preset = findPreset(id);
		if (!preset) throw new Error(`unknown preset: ${id}`);
		activePreset = preset;
		try {
			void startSessionAudioPlan(planFromPreset(preset));
		} catch {
			/* audio runtime unavailable — active preset still flagged for UI */
		}
		return preset;
	},

	stop(): void {
		activePreset = null;
		try {
			stopSessionAudioPlan();
		} catch {
			/* silent */
		}
	},

	kinds(): ReadonlyArray<PresetKind> {
		return ['binaural', 'isochronic', 'solfeggio', 'noise'];
	}
};
