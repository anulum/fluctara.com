// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Session Graph Runtime (facade)
//
// Reactive orchestration above `$lib/audio/controller`. A `SessionPlan`
// drives which scene is active; the timeline walks itself forward on
// each requestAnimationFrame tick; crossfades gate the low-level
// controller via `masterVolume` sweeps. Phase sync lets a collab peer
// report its own position so the local client can correct drift.

import { audioController } from '$lib/audio/controller';
import { computePhaseCorrection, type PhaseSyncResult } from './phase-sync';
import { getBuiltInPlan } from './session-plans';
import type { SceneBody } from './types';

type SceneBodyType = SceneBody['type'];
const ALL_SCENE_TYPES: readonly SceneBodyType[] = [
	'binaural',
	'isochronic',
	'solfeggio',
	'noise',
	'silence'
] as const;
import {
	fadeGain,
	complementaryFadeGain
} from './crossfade';
import {
	nextScene as computeNext,
	positionAt,
	sceneAt
} from './timeline';
import {
	DEFAULT_MASTER_VOLUME,
	type PhaseFrame,
	type PlanPosition,
	type Scene,
	type SessionPlan
} from './types';

let plan = $state<SessionPlan | null>(null);
let position = $state<PlanPosition | null>(null);
let playing = $state(false);
let masterVolume = $state(DEFAULT_MASTER_VOLUME);
let lastPhaseResult = $state<PhaseSyncResult | null>(null);
let enabledSceneTypes = $state<Record<SceneBodyType, boolean>>({
	binaural: true,
	isochronic: true,
	solfeggio: true,
	noise: true,
	silence: true
});

let startedAt = 0;
let pausedAt = 0;
let pauseOffsetMs = 0;
let rafHandle: number | null = null;
let phaseCorrectionMs = 0;
const peerFrames: PhaseFrame[] = [];

function now(): number {
	return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function schedule(cb: () => void): number {
	if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(cb);
	// Node / jsdom fallback: 16ms tick.
	return setTimeout(cb, 16) as unknown as number;
}

function cancel(handle: number): void {
	if (typeof cancelAnimationFrame === 'function') cancelAnimationFrame(handle);
	else clearTimeout(handle as unknown as ReturnType<typeof setTimeout>);
}

function elapsedMs(): number {
	if (!playing || !plan) return pauseOffsetMs;
	return now() - startedAt + pauseOffsetMs + phaseCorrectionMs;
}

async function renderScene(scene: Scene): Promise<void> {
	const body = scene.body;
	if (!enabledSceneTypes[body.type]) {
		// User-disabled scene type — fall through to silence while the
		// timeline keeps walking forward. The scene still counts toward
		// elapsed time; only the tone rendering is skipped.
		audioController.stop();
		return;
	}
	try {
		const durationSec = scene.durationMs / 1000;
		switch (body.type) {
			case 'binaural':
				await audioController.playWasmBinaural(
					body.carrierHz,
					body.beatHz,
					body.amplitude,
					durationSec
				);
				return;
			case 'isochronic':
				await audioController.playWasmIsochronic(
					body.carrierHz,
					body.pulseHz,
					body.amplitude,
					body.dutyCycle,
					durationSec
				);
				return;
			case 'solfeggio':
				await audioController.playSolfeggio(body.frequencyHz, body.amplitude, durationSec);
				return;
			case 'noise':
				await audioController.playNoise(body.color, body.amplitude, durationSec);
				return;
			case 'silence':
				audioController.stop();
				return;
		}
	} catch {
		/* offline / missing WASM — facade stays in state-machine mode */
	}
}

function applyCrossfadeGain(): void {
	if (!plan || !position) return;
	const scene = sceneAt(plan, position);
	if (!position.isInTransition) {
		audioController.setVolume(masterVolume * plan.masterVolume);
		return;
	}
	const outGain = complementaryFadeGain(scene.transitionCurve, position.transitionProgress);
	const inGain = fadeGain(scene.transitionCurve, position.transitionProgress);
	// Simple mix: one source at a time in the controller, so we take the
	// combined envelope as the incoming gain and treat the outgoing as a
	// ducked overlap. Future multi-source mixing will split these.
	const combined = Math.min(1, Math.max(inGain, outGain * 0.3));
	audioController.setVolume(combined * masterVolume * plan.masterVolume);
}

function tick(): void {
	if (!playing || !plan) {
		rafHandle = null;
		return;
	}
	const pos = positionAt(plan, elapsedMs());
	if (!pos) {
		rafHandle = null;
		return;
	}
	const prevScene = position ? position.sceneIndex : -1;
	position = pos;
	applyCrossfadeGain();
	if (pos.sceneIndex !== prevScene) {
		const scene = sceneAt(plan, pos);
		void renderScene(scene);
	}
	if (!plan.loop && pos.totalElapsedMs >= totalDuration(plan)) {
		stopInternal();
		return;
	}
	rafHandle = schedule(tick);
}

function totalDuration(p: SessionPlan): number {
	return p.scenes.reduce((sum, s) => sum + s.durationMs, 0);
}

function stopInternal(): void {
	if (rafHandle !== null) {
		cancel(rafHandle);
		rafHandle = null;
	}
	playing = false;
	audioController.stop();
}

export const audio = {
	get plan(): SessionPlan | null { return plan; },
	get position(): PlanPosition | null { return position; },
	get playing(): boolean { return playing; },
	get masterVolume(): number { return masterVolume; },
	get currentScene(): Scene | null { return plan && position ? sceneAt(plan, position) : null; },
	get nextScene(): Scene | null { return plan && position ? computeNext(plan, position) : null; },
	get lastPhaseResult(): PhaseSyncResult | null { return lastPhaseResult; },
	get enabledSceneTypes(): Readonly<Record<SceneBodyType, boolean>> { return enabledSceneTypes; },
	get sceneTypes(): ReadonlyArray<SceneBodyType> { return ALL_SCENE_TYPES; },

	async startPlan(source: SessionPlan | string): Promise<SessionPlan> {
		const next =
			typeof source === 'string' ? getBuiltInPlan(source) : source;
		if (!next) throw new Error(`unknown plan: ${source}`);
		plan = next;
		pauseOffsetMs = 0;
		phaseCorrectionMs = 0;
		startedAt = now();
		playing = true;
		position = positionAt(next, 0);
		if (position) void renderScene(sceneAt(next, position));
		rafHandle = schedule(tick);
		return next;
	},

	pause(): void {
		if (!playing) return;
		pausedAt = now();
		pauseOffsetMs = elapsedMs();
		playing = false;
		if (rafHandle !== null) {
			cancel(rafHandle);
			rafHandle = null;
		}
	},

	resume(): void {
		if (playing || !plan) return;
		startedAt = now();
		playing = true;
		rafHandle = schedule(tick);
		void pausedAt; // retained for future pause-telemetry
	},

	stop(): void {
		stopInternal();
		plan = null;
		position = null;
		pauseOffsetMs = 0;
		phaseCorrectionMs = 0;
	},

	advanceTo(sceneId: string): void {
		if (!plan) return;
		const idx = plan.scenes.findIndex((s) => s.id === sceneId);
		if (idx < 0) return;
		let offset = 0;
		for (let i = 0; i < idx; i++) offset += plan.scenes[i].durationMs;
		startedAt = now();
		pauseOffsetMs = offset;
		phaseCorrectionMs = 0;
		position = positionAt(plan, offset);
		if (position) void renderScene(sceneAt(plan, position));
	},

	setVolume(v: number): void {
		masterVolume = Math.max(0, Math.min(1, v));
		if (plan) audioController.setVolume(masterVolume * plan.masterVolume);
	},

	reportPeerPhase(frame: PhaseFrame): void {
		const existingIdx = peerFrames.findIndex(
			(f) => f.participantId === frame.participantId
		);
		if (existingIdx >= 0) peerFrames[existingIdx] = frame;
		else peerFrames.push(frame);
		if (!plan || !position) return;
		const result = computePhaseCorrection(position, peerFrames);
		lastPhaseResult = result;
		if (result.correctionMs !== 0) {
			phaseCorrectionMs += result.correctionMs;
		}
	},

	clearPeerFrames(): void {
		peerFrames.length = 0;
		lastPhaseResult = null;
	},

	setSceneTypeEnabled(type: SceneBodyType, enabled: boolean): void {
		enabledSceneTypes = { ...enabledSceneTypes, [type]: enabled };
		// Re-render the currently active scene so the toggle takes effect
		// immediately rather than waiting for the next scene boundary.
		if (playing && plan && position) {
			void renderScene(sceneAt(plan, position));
		}
	},

	toggleSceneType(type: SceneBodyType): boolean {
		this.setSceneTypeEnabled(type, !enabledSceneTypes[type]);
		return enabledSceneTypes[type];
	},

	getLocalPhaseFrame(participantId: string): PhaseFrame | null {
		if (!plan || !position) return null;
		return {
			participantId,
			planId: plan.id,
			sceneIndex: position.sceneIndex,
			elapsedMs: position.totalElapsedMs,
			reportedAt: Date.now()
		};
	}
};
