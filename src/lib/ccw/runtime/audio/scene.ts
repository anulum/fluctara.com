// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Scene Validation + Factories

import { DEFAULT_CROSSFADE_MS, type Scene, type SceneBody } from './types';

export class SceneValidationError extends Error {
	constructor(public readonly sceneId: string, message: string) {
		super(`scene "${sceneId}": ${message}`);
		this.name = 'SceneValidationError';
	}
}

function assertHz(sceneId: string, field: string, hz: number, min = 0.01, max = 20_000): void {
	if (!Number.isFinite(hz) || hz < min || hz > max) {
		throw new SceneValidationError(
			sceneId,
			`${field} ${hz} out of range [${min}, ${max}] Hz`
		);
	}
}

function assertAmplitude(sceneId: string, amplitude: number): void {
	if (!Number.isFinite(amplitude) || amplitude < 0 || amplitude > 1) {
		throw new SceneValidationError(
			sceneId,
			`amplitude ${amplitude} outside [0, 1]`
		);
	}
}

function assertDuty(sceneId: string, duty: number): void {
	if (!Number.isFinite(duty) || duty <= 0 || duty >= 1) {
		throw new SceneValidationError(
			sceneId,
			`dutyCycle ${duty} outside (0, 1)`
		);
	}
}

export function validateScene(scene: Scene): void {
	if (!scene.id) throw new SceneValidationError('<empty>', 'id must be non-empty');
	if (!Number.isFinite(scene.durationMs) || scene.durationMs <= 0) {
		throw new SceneValidationError(scene.id, `durationMs ${scene.durationMs} must be > 0`);
	}
	if (!Number.isFinite(scene.transitionInMs) || scene.transitionInMs < 0) {
		throw new SceneValidationError(
			scene.id,
			`transitionInMs ${scene.transitionInMs} must be >= 0`
		);
	}
	if (scene.transitionInMs > scene.durationMs) {
		throw new SceneValidationError(
			scene.id,
			`transitionInMs (${scene.transitionInMs}) exceeds durationMs (${scene.durationMs})`
		);
	}
	const body = scene.body;
	switch (body.type) {
		case 'binaural':
			assertHz(scene.id, 'carrierHz', body.carrierHz, 20, 20_000);
			assertHz(scene.id, 'beatHz', body.beatHz, 0.1, 100);
			assertAmplitude(scene.id, body.amplitude);
			break;
		case 'isochronic':
			assertHz(scene.id, 'carrierHz', body.carrierHz, 20, 20_000);
			assertHz(scene.id, 'pulseHz', body.pulseHz, 0.1, 100);
			assertAmplitude(scene.id, body.amplitude);
			assertDuty(scene.id, body.dutyCycle);
			break;
		case 'solfeggio':
			assertHz(scene.id, 'frequencyHz', body.frequencyHz, 20, 2_000);
			assertAmplitude(scene.id, body.amplitude);
			break;
		case 'noise':
			assertAmplitude(scene.id, body.amplitude);
			break;
		case 'silence':
			break;
	}
}

/**
 * Build a scene from shorthand. Defaults: 60s duration, 2s linear fade
 * in, raised-cosine transition curve. Validation runs before the scene
 * is returned so callers always receive a well-formed object.
 */
export function scene(
	id: string,
	label: string,
	body: SceneBody,
	options: { durationMs?: number; transitionInMs?: number } = {}
): Scene {
	const built: Scene = {
		id,
		label,
		durationMs: options.durationMs ?? 60_000,
		transitionInMs: options.transitionInMs ?? DEFAULT_CROSSFADE_MS,
		transitionCurve: 'raised-cosine',
		body
	};
	validateScene(built);
	return built;
}
