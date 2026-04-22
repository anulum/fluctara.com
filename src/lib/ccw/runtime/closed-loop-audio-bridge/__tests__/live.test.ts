import { describe, expect, it } from 'vitest';
import {
	clampMetricSnapshot,
	normalizeClosedLoopRules
} from '../live';

describe('normalizeClosedLoopRules', () => {
	it('normalizes legacy rule payloads into typed adaptation rules', () => {
		const out = normalizeClosedLoopRules([
			{ trigger_metric: 'hrv_rmssd', action: 'deepen', threshold: 40, comparator: '>=' },
			{ metric: 'stress', action: 'pause', threshold: 0.7 },
			{ metric: '', action: 'ignore', threshold: 1 }
		]);

		expect(out).toEqual([
			{ metric: 'hrv_rmssd', action: 'deepen', threshold: 40, comparator: '>=' },
			{ metric: 'stress', action: 'pause', threshold: 0.7 }
		]);
	});
});

describe('clampMetricSnapshot', () => {
	it('keeps finite numeric values and falls back for missing fields', () => {
		const out = clampMetricSnapshot(
			{
				heart_rate: 66,
				hrv_rmssd: 'bad',
				eeg_alpha: 0.42
			},
			{
				heart_rate: 72,
				hrv_rmssd: 42,
				eeg_alpha: 0.3,
				coherence: 0.55
			}
		);

		expect(out).toEqual({
			heart_rate: 66,
			hrv_rmssd: 42,
			eeg_alpha: 0.42,
			coherence: 0.55
		});
	});
});
