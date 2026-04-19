// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Pre-baked Session Plans Tests

import { describe, expect, it } from 'vitest';
import { validateScene } from '../scene';
import {
	BUILT_IN_PLANS,
	alphaFocusPlan,
	breathPacerPlan,
	gammaFocusPlan,
	getBuiltInPlan,
	thetaMeditationPlan
} from '../session-plans';
import { totalPlanDurationMs } from '../timeline';

describe('built-in plans', () => {
	it('alphaFocusPlan lasts 20 minutes', () => {
		expect(totalPlanDurationMs(alphaFocusPlan())).toBe(20 * 60_000);
	});

	it('thetaMeditationPlan lasts 40 minutes', () => {
		expect(totalPlanDurationMs(thetaMeditationPlan())).toBe(40 * 60_000);
	});

	it('breathPacerPlan lasts 5 minutes', () => {
		expect(totalPlanDurationMs(breathPacerPlan())).toBe(5 * 60_000);
	});

	it('gammaFocusPlan lasts 30 minutes', () => {
		expect(totalPlanDurationMs(gammaFocusPlan())).toBe(30 * 60_000);
	});

	it('every scene passes validation', () => {
		for (const factory of Object.values(BUILT_IN_PLANS)) {
			const plan = factory();
			for (const s of plan.scenes) {
				expect(() => validateScene(s)).not.toThrow();
			}
		}
	});

	it('each plan has a unique id', () => {
		const ids = new Set<string>();
		for (const factory of Object.values(BUILT_IN_PLANS)) ids.add(factory().id);
		expect(ids.size).toBe(Object.keys(BUILT_IN_PLANS).length);
	});

	it('alpha plan targets 10 Hz beat during peak', () => {
		const plan = alphaFocusPlan();
		const peak = plan.scenes.find((s) => s.id === 'peak');
		expect(peak?.body).toMatchObject({ type: 'binaural', beatHz: 10 });
	});

	it('theta plan has a solfeggio 528 Hz layer', () => {
		const plan = thetaMeditationPlan();
		const solf = plan.scenes.find((s) => s.id === 'solfeggio');
		expect(solf?.body).toMatchObject({ type: 'solfeggio', frequencyHz: 528 });
	});

	it('gamma plan includes pink-noise taper', () => {
		const plan = gammaFocusPlan();
		const taper = plan.scenes.find((s) => s.id === 'taper');
		expect(taper?.body).toMatchObject({ type: 'noise', color: 'pink' });
	});
});

describe('getBuiltInPlan', () => {
	it('returns the plan for a known id', () => {
		expect(getBuiltInPlan('alpha-focus-20')?.id).toBe('alpha-focus-20');
	});

	it('returns null for an unknown id', () => {
		expect(getBuiltInPlan('no-such-plan')).toBeNull();
	});

	it('returns a fresh instance on each call (no shared state)', () => {
		const a = getBuiltInPlan('alpha-focus-20');
		const b = getBuiltInPlan('alpha-focus-20');
		expect(a).not.toBe(b);
		expect(a?.scenes).not.toBe(b?.scenes);
	});
});
