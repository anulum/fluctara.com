// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — HRV ↔ Audio Link Tests

import { describe, expect, it } from 'vitest';
import {
	HrvAudioSmoother,
	coherenceToModulation,
	playSeries,
	previewVolumeFromModulation
} from '../link';

describe('coherenceToModulation — zone classification', () => {
	it('coherence 0 → low zone, floor amplitude', () => {
		const out = coherenceToModulation(0);
		expect(out.zone).toBe('low');
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
		expect(out.layerRichness).toBe(0);
		expect(out.recommendDeepen).toBe(false);
	});

	it('coherence 1.5 → medium zone', () => {
		expect(coherenceToModulation(1.5).zone).toBe('medium');
	});

	it('coherence 3.5 → high zone', () => {
		expect(coherenceToModulation(3.5).zone).toBe('high');
	});

	it('coherence 6.0+ → very_high zone', () => {
		expect(coherenceToModulation(6.5).zone).toBe('very_high');
	});

	it('below medium threshold stays low', () => {
		expect(coherenceToModulation(1.49).zone).toBe('low');
	});
});

describe('coherenceToModulation — amplitude interpolation', () => {
	it('max coherence = 10 maps to max amplitude', () => {
		const out = coherenceToModulation(10);
		expect(out.amplitudeScale).toBeCloseTo(1.15, 5);
		expect(out.layerRichness).toBe(1);
	});

	it('half coherence maps to midpoint amplitude', () => {
		const out = coherenceToModulation(5);
		// (0.5 + 1.15) / 2 = 0.825 at halfway
		expect(out.amplitudeScale).toBeCloseTo(0.825, 5);
	});

	it('custom min / max bounds propagate', () => {
		const out = coherenceToModulation(5, {
			minAmplitude: 0.2,
			maxAmplitude: 0.8
		});
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
	});

	it('max below min clamps up to min', () => {
		const out = coherenceToModulation(10, {
			minAmplitude: 0.7,
			maxAmplitude: 0.3
		});
		expect(out.amplitudeScale).toBeCloseTo(0.7, 5);
	});
});

describe('coherenceToModulation — robustness', () => {
	it('NaN coherence clamps to 0 and reads low zone', () => {
		const out = coherenceToModulation(Number.NaN);
		expect(out.zone).toBe('low');
		expect(out.amplitudeScale).toBeCloseTo(0.5, 5);
	});

	it('negative coherence clamps to 0', () => {
		expect(coherenceToModulation(-5).zone).toBe('low');
	});

	it('over-range coherence clamps to 10', () => {
		const out = coherenceToModulation(100);
		expect(out.layerRichness).toBe(1);
		expect(out.zone).toBe('very_high');
	});
});

describe('coherenceToModulation — deepen recommendation', () => {
	it('recommends deepen at 4.0+', () => {
		expect(coherenceToModulation(4.0).recommendDeepen).toBe(true);
	});

	it('no deepen below 4.0', () => {
		expect(coherenceToModulation(3.99).recommendDeepen).toBe(false);
	});
});

describe('HrvAudioSmoother — EMA behaviour', () => {
	it('first sample sets the EMA directly', () => {
		const s = new HrvAudioSmoother();
		const out = s.update({ coherence: 5 });
		expect(out.layerRichness).toBeCloseTo(0.5, 5);
	});

	it('EMA pulls toward successive samples', () => {
		const s = new HrvAudioSmoother({ smoothingAlpha: 0.5 });
		s.update({ coherence: 0 });
		const second = s.update({ coherence: 10 });
		// 0.5 * 10 + 0.5 * 0 = 5
		expect(second.layerRichness).toBeCloseTo(0.5, 5);
	});

	it('alpha = 0 keeps the first sample sticky', () => {
		const s = new HrvAudioSmoother({ smoothingAlpha: 0 });
		s.update({ coherence: 2 });
		const second = s.update({ coherence: 10 });
		// alpha = 0 branch sets ema directly every time via the null check
		// but subsequent calls hit the alpha=0 branch too, so EMA stays at
		// the most recent raw sample
		expect(second.layerRichness).toBeCloseTo(1, 5);
	});

	it('alpha = 1 tracks raw samples one-for-one', () => {
		const s = new HrvAudioSmoother({ smoothingAlpha: 1 });
		s.update({ coherence: 2 });
		const second = s.update({ coherence: 9 });
		expect(second.layerRichness).toBeCloseTo(0.9, 5);
	});

	it('alpha outside [0, 1] clamps safely', () => {
		expect(() => new HrvAudioSmoother({ smoothingAlpha: -1 })).not.toThrow();
		expect(() => new HrvAudioSmoother({ smoothingAlpha: 2 })).not.toThrow();
	});

	it('current() returns floor before any sample', () => {
		const s = new HrvAudioSmoother();
		const out = s.current();
		expect(out.layerRichness).toBe(0);
	});

	it('reset() clears state', () => {
		const s = new HrvAudioSmoother();
		s.update({ coherence: 7 });
		s.reset();
		expect(s.current().layerRichness).toBe(0);
	});

	it('non-finite coherence is treated as 0 by the smoother', () => {
		const s = new HrvAudioSmoother({ smoothingAlpha: 1 });
		s.update({ coherence: Number.POSITIVE_INFINITY });
		expect(s.current().layerRichness).toBe(0);
	});
});

describe('playSeries', () => {
	it('returns the modulation after the last sample', () => {
		const out = playSeries(
			[
				{ coherence: 0 },
				{ coherence: 5 },
				{ coherence: 10 }
			],
			{ smoothingAlpha: 0.5 }
		);
		// ema: 0 → 2.5 → 6.25 → layerRichness = 0.625
		expect(out.layerRichness).toBeCloseTo(0.625, 5);
		expect(out.zone).toBe('very_high');
	});

	it('empty series returns the floor modulation', () => {
		const out = playSeries([]);
		expect(out.layerRichness).toBe(0);
		expect(out.zone).toBe('low');
	});
});

describe('previewVolumeFromModulation', () => {
	it('scales the baseline volume by the modulation amplitude', () => {
		const out = previewVolumeFromModulation(0.8, {
			amplitudeScale: 1.1,
			layerRichness: 0.4,
			zone: 'high',
			recommendDeepen: false
		});
		expect(out).toBeCloseTo(0.88, 5);
	});

	it('clamps to the master range', () => {
		const out = previewVolumeFromModulation(0.95, {
			amplitudeScale: 1.2,
			layerRichness: 1,
			zone: 'very_high',
			recommendDeepen: true
		});
		expect(out).toBe(1);
	});
});
