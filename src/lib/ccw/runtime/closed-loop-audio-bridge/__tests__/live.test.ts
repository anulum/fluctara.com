import { describe, expect, it } from 'vitest';
import {
	buildClosedLoopTelemetrySnapshot,
	clampMetricSnapshot,
	LIVE_CLOSED_LOOP_DEFAULTS,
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

describe('buildClosedLoopTelemetrySnapshot', () => {
	it('builds a device-backed closed-loop snapshot with defaults', () => {
		const out = buildClosedLoopTelemetrySnapshot({
			heartRate: 67,
			hrvRmssd: 44,
			hrvSdnn: 51,
			hrvCoherence: 0.72,
			stress: 0.38,
			respiratoryRate: 7,
			eegBands: {
				alpha: 0.41,
				theta: 0.24,
				beta: 0.19,
				gamma: 0.12
			}
		});

		expect(out).toEqual({
			heart_rate: 67,
			hrv_rmssd: 44,
			hrv_sdnn: 51,
			coherence: 0.72,
			stress: 0.38,
			respiratory_rate: 7,
			eeg_alpha: 0.41,
			eeg_theta: 0.24,
			eeg_beta: 0.19,
			eeg_gamma: 0.12
		});
	});

	it('uses shared defaults for missing metrics', () => {
		const out = buildClosedLoopTelemetrySnapshot({});

		expect(out).toEqual(LIVE_CLOSED_LOOP_DEFAULTS);
	});
});
