// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Target Presets
//
// Built-in target states. The coupling force tends upward for states
// that need tighter locking (deep_sleep, gamma_burst); the natural-
// frequency spread narrows for states that want a single dominant
// band. The client uses these when the Lazarus server is unreachable
// so the simulator still has a useful default set.

import type { TargetId, TargetPreset } from './types';
import { DEFAULT_OSCILLATOR_COUNT, DEFAULT_STEP_DT } from './types';

export const TARGET_PRESETS: Record<TargetId, TargetPreset> = {
	deep_sleep: {
		id: 'deep_sleep',
		label: 'Deep sleep',
		description: 'Low-frequency delta locking — 1 Hz carrier, tight coupling.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 6,
			naturalFrequencyMeanHz: 1,
			naturalFrequencySpreadHz: 0.2,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.05
		}
	},
	vagal_reset: {
		id: 'vagal_reset',
		label: 'Vagal reset',
		description: 'Resonance breathing — 0.1 Hz with moderate coupling.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 4.5,
			naturalFrequencyMeanHz: 0.1,
			naturalFrequencySpreadHz: 0.03,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.05
		}
	},
	focus: {
		id: 'focus',
		label: 'Focus',
		description: 'Mid-alpha (10 Hz) with broader natural spread.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 3.5,
			naturalFrequencyMeanHz: 10,
			naturalFrequencySpreadHz: 1.5,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.08
		}
	},
	meditation: {
		id: 'meditation',
		label: 'Meditation',
		description: 'Theta (6 Hz) coherence with light coupling.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 4,
			naturalFrequencyMeanHz: 6,
			naturalFrequencySpreadHz: 0.8,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.06
		}
	},
	gamma_burst: {
		id: 'gamma_burst',
		label: 'Gamma burst',
		description: '40 Hz high-coupling insight state.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 7,
			naturalFrequencyMeanHz: 40,
			naturalFrequencySpreadHz: 2,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.1
		}
	},
	theta_alpha_bridge: {
		id: 'theta_alpha_bridge',
		label: 'Theta-alpha bridge',
		description: 'Wide 4–12 Hz coupling for creative flow.',
		config: {
			oscillatorCount: DEFAULT_OSCILLATOR_COUNT,
			couplingForce: 3,
			naturalFrequencyMeanHz: 8,
			naturalFrequencySpreadHz: 2.5,
			stepDt: DEFAULT_STEP_DT,
			noiseLevel: 0.1
		}
	}
};

export function getTargetPreset(id: string): TargetPreset | null {
	return (TARGET_PRESETS as Record<string, TargetPreset | undefined>)[id] ?? null;
}

export function listTargetIds(): TargetId[] {
	return Object.keys(TARGET_PRESETS) as TargetId[];
}
