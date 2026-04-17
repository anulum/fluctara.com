// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Scene Validation Tests

import { describe, expect, it } from 'vitest';
import { scene, SceneValidationError, validateScene } from '../scene';
import type { Scene } from '../types';

function mk(body: Scene['body'], overrides: Partial<Scene> = {}): Scene {
	return {
		id: 'test',
		label: 'Test',
		durationMs: 60_000,
		transitionInMs: 2_000,
		transitionCurve: 'raised-cosine',
		body,
		...overrides
	};
}

describe('validateScene — binaural', () => {
	it('accepts valid binaural scene', () => {
		expect(() =>
			validateScene(mk({ type: 'binaural', carrierHz: 200, beatHz: 10, amplitude: 0.7 }))
		).not.toThrow();
	});

	it('rejects carrier out of audible range', () => {
		expect(() =>
			validateScene(mk({ type: 'binaural', carrierHz: 10, beatHz: 10, amplitude: 0.5 }))
		).toThrow(SceneValidationError);
	});

	it('rejects beatHz > 100 Hz', () => {
		expect(() =>
			validateScene(mk({ type: 'binaural', carrierHz: 200, beatHz: 500, amplitude: 0.5 }))
		).toThrow(/beatHz 500 out of range/);
	});

	it('rejects amplitude > 1', () => {
		expect(() =>
			validateScene(mk({ type: 'binaural', carrierHz: 200, beatHz: 10, amplitude: 2 }))
		).toThrow(/amplitude 2 outside/);
	});

	it('rejects NaN amplitude', () => {
		expect(() =>
			validateScene(mk({ type: 'binaural', carrierHz: 200, beatHz: 10, amplitude: NaN }))
		).toThrow(SceneValidationError);
	});
});

describe('validateScene — isochronic', () => {
	it('rejects duty cycle at boundaries', () => {
		for (const duty of [0, 1, -0.1, 1.5]) {
			expect(() =>
				validateScene(
					mk({
						type: 'isochronic',
						carrierHz: 300,
						pulseHz: 5,
						amplitude: 0.5,
						dutyCycle: duty
					})
				)
			).toThrow(/dutyCycle/);
		}
	});

	it('accepts duty=0.5', () => {
		expect(() =>
			validateScene(
				mk({
					type: 'isochronic',
					carrierHz: 300,
					pulseHz: 5,
					amplitude: 0.5,
					dutyCycle: 0.5
				})
			)
		).not.toThrow();
	});
});

describe('validateScene — solfeggio', () => {
	it('accepts 528 Hz', () => {
		expect(() =>
			validateScene(mk({ type: 'solfeggio', frequencyHz: 528, amplitude: 0.5 }))
		).not.toThrow();
	});

	it('rejects frequencies above 2 kHz', () => {
		expect(() =>
			validateScene(mk({ type: 'solfeggio', frequencyHz: 5000, amplitude: 0.5 }))
		).toThrow();
	});
});

describe('validateScene — noise', () => {
	it('accepts all noise colours', () => {
		for (const color of ['white', 'pink', 'brown'] as const) {
			expect(() => validateScene(mk({ type: 'noise', color, amplitude: 0.5 }))).not.toThrow();
		}
	});

	it('rejects negative amplitude', () => {
		expect(() =>
			validateScene(mk({ type: 'noise', color: 'pink', amplitude: -0.1 }))
		).toThrow();
	});
});

describe('validateScene — silence', () => {
	it('accepts silence scene with no body requirements', () => {
		expect(() => validateScene(mk({ type: 'silence' }))).not.toThrow();
	});
});

describe('validateScene — scene structure', () => {
	it('rejects empty id', () => {
		expect(() =>
			validateScene(mk({ type: 'silence' }, { id: '' }))
		).toThrow(/id must be non-empty/);
	});

	it('rejects non-positive duration', () => {
		expect(() =>
			validateScene(mk({ type: 'silence' }, { durationMs: 0 }))
		).toThrow(/durationMs/);
	});

	it('rejects negative transitionInMs', () => {
		expect(() =>
			validateScene(mk({ type: 'silence' }, { transitionInMs: -1 }))
		).toThrow(/transitionInMs/);
	});

	it('rejects transitionInMs greater than durationMs', () => {
		expect(() =>
			validateScene(
				mk({ type: 'silence' }, { durationMs: 1_000, transitionInMs: 2_000 })
			)
		).toThrow(/exceeds durationMs/);
	});
});

describe('scene factory', () => {
	it('returns a validated Scene with defaults', () => {
		const s = scene('id1', 'Label', {
			type: 'binaural',
			carrierHz: 200,
			beatHz: 10,
			amplitude: 0.7
		});
		expect(s.id).toBe('id1');
		expect(s.durationMs).toBe(60_000);
		expect(s.transitionInMs).toBe(2_000);
		expect(s.transitionCurve).toBe('raised-cosine');
	});

	it('accepts custom durationMs and transitionInMs', () => {
		const s = scene('id2', 'L', { type: 'silence' }, {
			durationMs: 5_000,
			transitionInMs: 500
		});
		expect(s.durationMs).toBe(5_000);
		expect(s.transitionInMs).toBe(500);
	});

	it('throws at construction time on invalid body', () => {
		expect(() =>
			scene('bad', 'B', { type: 'binaural', carrierHz: 1, beatHz: 10, amplitude: 0.5 })
		).toThrow(SceneValidationError);
	});
});
