// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Cosmic Geometry Panel Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const cosmicCompatApiMock = vi.hoisted(() => ({
	stats: vi.fn(),
	galacticCenter: vi.fn(),
	galacticPosition: vi.fn(),
	galacticFeatures: vi.fn(),
	galaxies: vi.fn(),
	clusters: vi.fn(),
	pleiades: vi.fn(),
	royalStars: vi.fn(),
	pulsars: vi.fn(),
	cosmicFrequencies: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	cosmicCompatApi: cosmicCompatApiMock
}));

import CosmicGeometryPanel from '../CosmicGeometryPanel.svelte';

describe('CosmicGeometryPanel', () => {
	afterEach(() => cleanup());

	beforeEach(() => {
		cosmicCompatApiMock.stats.mockReset();
		cosmicCompatApiMock.galacticCenter.mockReset();
		cosmicCompatApiMock.galacticPosition.mockReset();
		cosmicCompatApiMock.galacticFeatures.mockReset();
		cosmicCompatApiMock.galaxies.mockReset();
		cosmicCompatApiMock.clusters.mockReset();
		cosmicCompatApiMock.pleiades.mockReset();
		cosmicCompatApiMock.royalStars.mockReset();
		cosmicCompatApiMock.pulsars.mockReset();
		cosmicCompatApiMock.cosmicFrequencies.mockReset();

		cosmicCompatApiMock.stats.mockResolvedValue({
			total_bodies: 128,
			local_group_galaxies: 54,
			fixed_stars: 88,
			pulsars: 12
		});
		cosmicCompatApiMock.galacticCenter.mockResolvedValue({
			distance_ly: 42_000,
			frequency_mapping: 7.83,
			ecliptic: { zodiac_sign: 'Sagittarius', degree_in_sign: 27.1 }
		});
		cosmicCompatApiMock.galacticPosition.mockResolvedValue({
			solar_system: 'Orion Arm'
		});
		cosmicCompatApiMock.galacticFeatures.mockResolvedValue({
			spiral_arms: 4
		});
		cosmicCompatApiMock.galaxies.mockResolvedValue({
			galaxies: [
				{
					name: 'Andromeda',
					kind: 'spiral',
					distance_mly: 2.54,
					frequency_mapping: 8.2,
					ecliptic: { zodiac_sign: 'Aries', degree_in_sign: 3.5 }
				}
			]
		});
		cosmicCompatApiMock.clusters.mockResolvedValue({
			clusters: [
				{
					name: 'Virgo Cluster',
					member_galaxies: 1_500,
					distance_mly: 54,
					frequency_mapping: 4.2
				}
			]
		});
		cosmicCompatApiMock.pleiades.mockResolvedValue({
			stars: {
				alcyone: {
					name: 'Alcyone',
					magnitude: 2.9,
					ecliptic: { zodiac_sign: 'Taurus', degree_in_sign: 0.6 }
				}
			}
		});
		cosmicCompatApiMock.royalStars.mockResolvedValue({
			stars: [
				{
					name: 'Regulus',
					magnitude: 1.35,
					frequency_mapping: 12.3,
					ecliptic: { zodiac_sign: 'Leo', degree_in_sign: 29.1 }
				}
			]
		});
		cosmicCompatApiMock.pulsars.mockResolvedValue({
			pulsars: [
				{
					name: 'Vela Pulsar',
					period_s: 0.089,
					frequency_hz: 11.2
				}
			]
		});
		cosmicCompatApiMock.cosmicFrequencies.mockResolvedValue({
			by_band: {
				alpha: { earth: 7.83, sun: 10.5 }
			}
		});
	});

	it('loads all fixture endpoints on mount and supports the seven-panel tab surface', async () => {
		render(CosmicGeometryPanel);

		await waitFor(() => expect(cosmicCompatApiMock.cosmicFrequencies).toHaveBeenCalledTimes(1));
		expect(cosmicCompatApiMock.stats).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.galacticCenter).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.galacticPosition).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.galacticFeatures).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.galaxies).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.clusters).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.pleiades).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.royalStars).toHaveBeenCalledTimes(1);
		expect(cosmicCompatApiMock.pulsars).toHaveBeenCalledTimes(1);

		await waitFor(() => expect(screen.getByText('128')).toBeTruthy());
		expect(screen.getByText(/42,000/)).toBeTruthy();

		const tabLabels = [
			'Overview',
			'Galactic',
			'Galaxies',
			'Clusters',
			'Stars',
			'Pulsars',
			'Frequencies'
		];
		for (const label of tabLabels) {
			const tab = screen.getByRole('tab', { name: label });
			await fireEvent.click(tab);
			expect(tab.getAttribute('aria-selected')).toBe('true');
		}

		await fireEvent.click(screen.getByRole('tab', { name: 'Galaxies' }));
		expect(screen.getByText('Andromeda')).toBeTruthy();

		await fireEvent.click(screen.getByRole('tab', { name: 'Frequencies' }));
		expect(screen.getByText('Alpha (8-13 Hz)')).toBeTruthy();
	});
});
