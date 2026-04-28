// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Babylon Temporal Dashboard Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const cgpApiMock = vi.hoisted(() => ({
	cosmicContext: vi.fn(),
	ccwModulation: vi.fn(),
	alignments: vi.fn(),
	modulation: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	cgpApi: cgpApiMock
}));

import BabylonTemporalDashboard from '../BabylonTemporalDashboard.svelte';

describe('BabylonTemporalDashboard', () => {
	beforeEach(() => {
		cgpApiMock.cosmicContext.mockReset();
		cgpApiMock.ccwModulation.mockReset();
		cgpApiMock.alignments.mockReset();
		cgpApiMock.modulation.mockReset();

		cgpApiMock.cosmicContext.mockResolvedValue({
			status: 'ok',
			context: {
				overall_intensity: 0.62,
				net_frequency_shift: 0.124,
				net_amplitude_scale: 1.08,
				net_coherence_modifier: 0.032,
				alignments: {
					schumann: 0.94,
					lunar: 0.71,
					planetary: 0.53,
					geomagnetic: 0.82
				},
				warnings: ['Elevated geomagnetic activity'],
				influences: [
					{
						type: 'schumann',
						intensity: 0.94,
						direction: 'positive',
						frequency_shift: 0.04,
						amplitude_scale: 1.1,
						description: 'Schumann: 7.87 Hz'
					},
					{
						type: 'geomagnetic',
						intensity: 0.41,
						direction: 'neutral',
						frequency_shift: 0,
						amplitude_scale: 0.96,
						description: 'Geomagnetic: Kp=3.7'
					}
				]
			}
		});
		cgpApiMock.ccwModulation.mockResolvedValue({
			status: 'ok',
			modulation: {
				carrier_hz: 432.12,
				binaural_hz: 10.8,
				schumann_depth: 0.67,
				intensity_scale: 1.08,
				coherence_target: 0.73,
				phase_offset_deg: 21.3,
				optimal_session_duration_min: 20,
				recommended_start_delay_min: 0,
				safety_flags: {
					reduce_intensity: false,
					enhance_grounding: true,
					cosmic_storm_warning: false
				}
			}
		});
		cgpApiMock.alignments.mockResolvedValue({
			status: 'ok',
			alignments: {
				schumann: 0.94,
				lunar: 0.71
			},
			warnings: []
		});
		cgpApiMock.modulation.mockResolvedValue({
			status: 'ok',
			modulation: {
				recommended_carrier_hz: 432.12,
				recommended_binaural_hz: 10.8
			}
		});
	});

	afterEach(() => cleanup());

	it('loads the CosmicInfluence endpoints and switches to modulation values', async () => {
		render(BabylonTemporalDashboard);

		await waitFor(() => expect(cgpApiMock.cosmicContext).toHaveBeenCalledTimes(1));
		expect(cgpApiMock.ccwModulation).toHaveBeenCalledTimes(1);
		expect(cgpApiMock.alignments).toHaveBeenCalledTimes(1);
		expect(cgpApiMock.modulation).toHaveBeenCalledTimes(1);

		expect(screen.getByText('Babylon Temporal')).toBeTruthy();
		await waitFor(() => expect(screen.getAllByText('94%').length).toBeGreaterThan(0));
		expect(screen.getByText('Schumann: 7.87 Hz')).toBeTruthy();

		await fireEvent.click(screen.getByRole('tab', { name: 'Modulation' }));
		expect(screen.getByText('432.12 Hz')).toBeTruthy();
		expect(screen.getByText('Enhance Grounding: yes')).toBeTruthy();
	});

	it('shows an unavailable state when context and CCW modulation fail together', async () => {
		cgpApiMock.cosmicContext.mockRejectedValueOnce(new Error('context down'));
		cgpApiMock.ccwModulation.mockRejectedValueOnce(new Error('modulation down'));

		render(BabylonTemporalDashboard);

		await waitFor(() => expect(screen.getByText('Temporal field unavailable')).toBeTruthy());
	});
});
