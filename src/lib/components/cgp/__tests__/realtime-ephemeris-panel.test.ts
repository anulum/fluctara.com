// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Realtime Ephemeris Panel Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

const cgpApiMock = vi.hoisted(() => ({
	realtimeStatus: vi.fn(),
	realtimeComplete: vi.fn(),
	realtimeAspects: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	cgpApi: cgpApiMock
}));

import RealtimeEphemerisPanel from '../RealtimeEphemerisPanel.svelte';

async function flushUpdates() {
	await Promise.resolve();
	await Promise.resolve();
}

describe('RealtimeEphemerisPanel', () => {
	beforeEach(() => {
		vi.useFakeTimers();
		cgpApiMock.realtimeStatus.mockReset();
		cgpApiMock.realtimeComplete.mockReset();
		cgpApiMock.realtimeAspects.mockReset();

		cgpApiMock.realtimeStatus.mockResolvedValue({ method: 'skyfield' });
		cgpApiMock.realtimeComplete.mockResolvedValue({
			timestamp: '2026-04-20T10:00:00Z',
			positions: {
				sun: { sign: 'aries', degree_in_sign: 1.2, longitude: 11.5, retrograde: false },
				moon: { sign: 'libra', degree_in_sign: 12.4, longitude: 202.8, retrograde: false }
			},
			lunar: { phase_name: 'full_moon', phase_angle_deg: 180, illumination: 1 },
			current_aspects: [
				{
					planet1: 'sun',
					planet2: 'moon',
					aspect_type: 'trine',
					orb: 1.2,
					strength: 0.9,
					applying: true
				}
			]
		});
		cgpApiMock.realtimeAspects.mockResolvedValue({
			current_aspects: [
				{
					planet1: 'mars',
					planet2: 'saturn',
					aspect_type: 'opposition',
					orb: 0.8,
					strength: 0.7,
					applying: false
				}
			]
		});
	});

	afterEach(() => {
		cleanup();
		vi.useRealTimers();
	});

	it('auto-refreshes every 60 seconds and reloads aspect data when the minor toggle changes', async () => {
		render(RealtimeEphemerisPanel);
		await flushUpdates();

		expect(cgpApiMock.realtimeStatus).toHaveBeenCalledTimes(1);
		expect(cgpApiMock.realtimeComplete).toHaveBeenCalledTimes(1);
		expect(screen.getByText(/Skyfield high-precision/)).toBeTruthy();

		await vi.advanceTimersByTimeAsync(60_000);
		expect(cgpApiMock.realtimeComplete).toHaveBeenCalledTimes(2);

		await fireEvent.click(screen.getByRole('checkbox'));
		await flushUpdates();

		expect(cgpApiMock.realtimeAspects).toHaveBeenCalledWith(false);
		expect(screen.getByText('Opposition')).toBeTruthy();
	});
});
