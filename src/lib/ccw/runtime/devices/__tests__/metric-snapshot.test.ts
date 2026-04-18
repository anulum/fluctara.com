// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Metric Snapshot Tests

import { describe, expect, it } from 'vitest';
import { applyMetricSnapshot, metricsToPayload } from '../metric-snapshot';
import { defaultMetrics, type LiveDeviceMetrics } from '../types';

function base(): LiveDeviceMetrics {
	return { ...defaultMetrics };
}

describe('applyMetricSnapshot — single fields', () => {
	it('reads heart_rate', () => {
		const patch = applyMetricSnapshot(base(), { heart_rate: 72 });
		expect(patch.changed).toBe(true);
		expect(patch.next.heartRate).toBe(72);
		expect(patch.hrPush).toBe(72);
	});

	it('reads hrv_rmssd', () => {
		const patch = applyMetricSnapshot(base(), { hrv_rmssd: 45 });
		expect(patch.next.hrvRmssd).toBe(45);
		expect(patch.hrvPush).toBe(45);
	});

	it('reads hrv_sdnn without pushing to history', () => {
		const patch = applyMetricSnapshot(base(), { hrv_sdnn: 60 });
		expect(patch.next.hrvSdnn).toBe(60);
		expect(patch.hrPush).toBeNull();
		expect(patch.hrvPush).toBeNull();
	});

	it('reads spo2 / temperature / eda / glucose', () => {
		const patch = applyMetricSnapshot(base(), {
			spo2: 97,
			temperature: 36.6,
			eda: 1.2,
			glucose: 92
		});
		expect(patch.next.spo2).toBe(97);
		expect(patch.next.temperature).toBe(36.6);
		expect(patch.next.eda).toBe(1.2);
		expect(patch.next.glucose).toBe(92);
	});

	it('reads hrv_lf_hf + hrv_coherence', () => {
		const patch = applyMetricSnapshot(base(), {
			hrv_lf_hf: 1.4,
			hrv_coherence: 0.6
		});
		expect(patch.next.hrvLfHf).toBe(1.4);
		expect(patch.next.hrvCoherence).toBe(0.6);
	});
});

describe('applyMetricSnapshot — alias fields', () => {
	it('uses `bpm` as heart-rate alias', () => {
		const patch = applyMetricSnapshot(base(), { bpm: 75 });
		expect(patch.next.heartRate).toBe(75);
	});

	it('uses `rmssd` as hrv_rmssd alias', () => {
		const patch = applyMetricSnapshot(base(), { rmssd: 40 });
		expect(patch.next.hrvRmssd).toBe(40);
	});

	it('uses `sdnn` as hrv_sdnn alias', () => {
		const patch = applyMetricSnapshot(base(), { sdnn: 50 });
		expect(patch.next.hrvSdnn).toBe(50);
	});

	it('uses `celsius` as temperature alias', () => {
		const patch = applyMetricSnapshot(base(), { celsius: 37.2 });
		expect(patch.next.temperature).toBe(37.2);
	});

	it('uses `mg_dl` as glucose alias', () => {
		const patch = applyMetricSnapshot(base(), { mg_dl: 105 });
		expect(patch.next.glucose).toBe(105);
	});
});

describe('applyMetricSnapshot — hint-routed single-value payloads', () => {
	it('routes value=72 with hint=hr_data to heart rate', () => {
		const patch = applyMetricSnapshot(base(), { value: 72 }, 'hr_data');
		expect(patch.next.heartRate).toBe(72);
	});

	it('routes value=40 with hint=hrv_update to hrv_rmssd', () => {
		const patch = applyMetricSnapshot(base(), { value: 40 }, 'hrv_update');
		expect(patch.next.hrvRmssd).toBe(40);
	});

	it('routes value=97 with hint=spo2 to spo2', () => {
		const patch = applyMetricSnapshot(base(), { value: 97 }, 'spo2');
		expect(patch.next.spo2).toBe(97);
	});

	it('routes value=36.6 with hint=temperature to temperature', () => {
		const patch = applyMetricSnapshot(base(), { value: 36.6 }, 'temperature');
		expect(patch.next.temperature).toBe(36.6);
	});

	it('routes value=1.5 with hint=eda to eda', () => {
		const patch = applyMetricSnapshot(base(), { value: 1.5 }, 'eda');
		expect(patch.next.eda).toBe(1.5);
	});

	it('routes value=110 with hint=glucose to glucose', () => {
		const patch = applyMetricSnapshot(base(), { value: 110 }, 'glucose');
		expect(patch.next.glucose).toBe(110);
	});
});

describe('applyMetricSnapshot — EEG bands + trace push', () => {
	it('reads top-level eeg_bands payload', () => {
		const patch = applyMetricSnapshot(base(), {
			eeg_bands: { delta: 1, theta: 2, alpha: 3, beta: 4, gamma: 5 }
		});
		expect(patch.next.eegBands).toEqual({ delta: 1, theta: 2, alpha: 3, beta: 4, gamma: 5 });
		expect(patch.eegPush).toEqual([1, 2, 3, 4, 5]);
	});

	it('accepts `powers` alias', () => {
		const patch = applyMetricSnapshot(base(), {
			powers: { alpha: 8, gamma: 1 }
		});
		expect(patch.next.eegBands?.alpha).toBe(8);
		expect(patch.eegPush).toEqual([0, 0, 8, 0, 1]);
	});

	it('reads bands from payload body when hint=band_powers', () => {
		const patch = applyMetricSnapshot(base(), { delta: 2, alpha: 3 }, 'band_powers');
		expect(patch.next.eegBands).toEqual({ delta: 2, theta: 0, alpha: 3, beta: 0, gamma: 0 });
	});
});

describe('applyMetricSnapshot — no-change guard', () => {
	it('changed=false when payload has no recognised field', () => {
		const patch = applyMetricSnapshot(base(), { unrelated: 'x' });
		expect(patch.changed).toBe(false);
		expect(patch.next).toEqual(base());
		expect(patch.hrPush).toBeNull();
		expect(patch.hrvPush).toBeNull();
		expect(patch.eegPush).toBeNull();
	});

	it('does not mutate the input metrics object', () => {
		const current = base();
		applyMetricSnapshot(current, { heart_rate: 80 });
		expect(current.heartRate).toBeNull();
	});
});

describe('metricsToPayload', () => {
	it('returns null when no field is set', () => {
		expect(metricsToPayload(base())).toBeNull();
	});

	it('serialises each field with its payload name', () => {
		const metrics: LiveDeviceMetrics = {
			...base(),
			heartRate: 72,
			hrvRmssd: 40,
			hrvSdnn: 50,
			hrvLfHf: 1.4,
			hrvCoherence: 0.6,
			spo2: 97,
			temperature: 36.6,
			eda: 1.2,
			glucose: 92,
			eegBands: { delta: 1, theta: 2, alpha: 3, beta: 4, gamma: 5 },
			updatedAt: 1_700_000_000
		};
		expect(metricsToPayload(metrics)).toEqual({
			heart_rate: 72,
			hrv_rmssd: 40,
			hrv_sdnn: 50,
			hrv_lf_hf: 1.4,
			hrv_coherence: 0.6,
			spo2: 97,
			temperature: 36.6,
			eda: 1.2,
			glucose: 92,
			eeg_bands: { delta: 1, theta: 2, alpha: 3, beta: 4, gamma: 5 },
			updated: 1_700_000_000
		});
	});
});
