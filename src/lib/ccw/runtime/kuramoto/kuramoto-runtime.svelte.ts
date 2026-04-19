// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Kuramoto Reactive Runtime
//
// Integrates the Kuramoto oscillator population at a fixed tick rate
// and exposes reactive getters for the facade page. Natural-frequency
// seed is the current time (ms) so successive sessions don't repeat
// exactly; callers who want determinism can pass a fixed seed to
// `start()`.

import { getTargetPreset, TARGET_PRESETS } from './presets';
import { initKuramoto, step } from './kuramoto';
import {
	KURAMOTO_TICK_MS,
	type KuramotoConfig,
	type KuramotoState,
	type TargetId,
	type TargetPreset
} from './types';

let active = $state<TargetPreset | null>(null);
let state = $state<KuramotoState | null>(null);
let playing = $state(false);

let tickHandle: ReturnType<typeof setInterval> | null = null;

function stopTimer(): void {
	if (tickHandle !== null) {
		clearInterval(tickHandle);
		tickHandle = null;
	}
}

function tick(): void {
	if (!playing || !active || !state) return;
	state = step(state, active.config);
}

function stopInternal(): void {
	stopTimer();
	playing = false;
}

export const kuramoto = {
	get targets(): ReadonlyArray<TargetPreset> {
		return Object.values(TARGET_PRESETS);
	},
	get active(): TargetPreset | null { return active; },
	get state(): KuramotoState | null { return state; },
	get playing(): boolean { return playing; },
	get orderParameter(): number { return state?.orderParameter ?? 0; },
	get meanPhaseRad(): number { return state?.meanPhaseRad ?? 0; },
	get stepCount(): number { return state?.stepCount ?? 0; },
	get elapsedSec(): number { return state?.elapsedSec ?? 0; },
	get oscillatorCount(): number { return active?.config.oscillatorCount ?? 0; },

	start(targetId: TargetId | string, seed: bigint = BigInt(Date.now())): TargetPreset {
		const preset = getTargetPreset(targetId);
		if (!preset) throw new Error(`unknown kuramoto target: ${targetId}`);
		stopInternal();
		active = preset;
		state = initKuramoto(preset.config, seed);
		playing = true;
		tickHandle = setInterval(tick, KURAMOTO_TICK_MS);
		return preset;
	},

	adjustCoupling(delta: number): void {
		if (!active) return;
		const nextCoupling = Math.max(0, active.config.couplingForce + delta);
		const nextConfig: KuramotoConfig = { ...active.config, couplingForce: nextCoupling };
		active = { ...active, config: nextConfig };
	},

	stop(): void {
		stopInternal();
		active = null;
		state = null;
	}
};
