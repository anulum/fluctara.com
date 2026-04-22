// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Breath live telemetry helper tests

import { describe, expect, it } from 'vitest';
import { buildLiveBreathTelemetry } from '../live-telemetry';

describe('buildLiveBreathTelemetry', () => {
	it('derives live breath inputs from telemetry', () => {
		expect(
			buildLiveBreathTelemetry({
				heartRate: 72,
				hrvRmssd: 48,
				hrvSdnn: 57
			})
		).toEqual({
			heartRate: '72',
			rrIntervals: '822, 846, 818, 850, 814, 854, 810, 858, 806, 861'
		});
	});

	it('falls back when telemetry is missing', () => {
		expect(buildLiveBreathTelemetry({})).toEqual({
			heartRate: '66',
			rrIntervals: '899, 920, 896, 924, 892, 927, 889, 931, 886, 934'
		});
	});
});
