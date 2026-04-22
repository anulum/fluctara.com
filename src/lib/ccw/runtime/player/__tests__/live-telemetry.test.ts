// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Player live telemetry helper tests

import { describe, expect, it } from 'vitest';
import { selectLivePlayerTelemetry } from '../live-telemetry';

describe('selectLivePlayerTelemetry', () => {
	it('prefers live device values when available', () => {
		expect(
			selectLivePlayerTelemetry(
				{ heartRate: 74, hrvRmssd: 49, hrvCoherence: 0.71 },
				{ heartRate: 64, hrvRmssd: 41, hrvCoherence: 0.55 }
			)
		).toEqual({ heartRate: 74, hrvRmssd: 49, hrvCoherence: 0.71 });
	});

	it('falls back to session values when live devices are absent', () => {
		expect(selectLivePlayerTelemetry({}, { heartRate: 64, hrvRmssd: 41, hrvCoherence: 0.55 })).toEqual({
			heartRate: 64,
			hrvRmssd: 41,
			hrvCoherence: 0.55
		});
	});
});
