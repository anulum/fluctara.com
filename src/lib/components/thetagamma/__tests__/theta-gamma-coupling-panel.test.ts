// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Theta-Gamma Coupling Panel Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const thetaGammaApiMock = vi.hoisted(() => ({
	protocols: vi.fn(),
	couplingModes: vi.fn(),
	cognitiveTargets: vi.fn(),
	calculateGamma: vi.fn(),
	personalize: vi.fn(),
	startSession: vi.fn(),
	sessionState: vi.fn(),
	adjustSession: vi.fn(),
	endSession: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	thetaGammaApi: thetaGammaApiMock
}));

import ThetaGammaCouplingPanel from '../ThetaGammaCouplingPanel.svelte';

describe('ThetaGammaCouplingPanel', () => {
	beforeEach(() => {
		for (const mock of Object.values(thetaGammaApiMock)) mock.mockReset();

		thetaGammaApiMock.protocols.mockResolvedValue({
			total_count: 2,
			protocols: [
				{
					name: 'Working Memory Enhancement',
					target: 'working_memory',
					coupling_mode: 'theta_gamma_nested',
					description: 'Nested theta-gamma oscillations',
					duration_minutes: 20,
					evidence_level: 'moderate',
					parameters: {
						theta_frequency: 6,
						gamma_frequency: 42,
						gamma_to_theta_ratio: 7,
						coupling_strength: 0.65
					}
				},
				{
					name: 'Attention Stabilisation',
					target: 'attention',
					coupling_mode: 'theta_beta',
					description: 'Attention coupling',
					duration_minutes: 18,
					evidence_level: 'emerging',
					parameters: {
						theta_frequency: 5.5,
						gamma_frequency: 38,
						gamma_to_theta_ratio: 6.9,
						coupling_strength: 0.55
					}
				}
			]
		});
		thetaGammaApiMock.couplingModes.mockResolvedValue({
			modes: [{ mode: 'theta_gamma_nested' }, { mode: 'theta_beta' }]
		});
		thetaGammaApiMock.cognitiveTargets.mockResolvedValue({
			targets: [{ target: 'working_memory' }, { target: 'attention' }]
		});
		thetaGammaApiMock.calculateGamma.mockResolvedValue({
			optimal_gamma: 42,
			gamma_to_theta_ratio: 7
		});
		thetaGammaApiMock.personalize.mockResolvedValue({
			protocol_name: 'Working Memory Enhancement',
			personalized_parameters: {
				theta_frequency: 6.2,
				gamma_frequency: 43.4,
				gamma_to_theta_ratio: 7,
				coupling_strength: 0.72
			}
		});
		thetaGammaApiMock.startSession.mockResolvedValue({ session_id: 'tg-1' });
		thetaGammaApiMock.sessionState.mockResolvedValue({
			session_id: 'tg-1',
			current_phase: 'induction',
			coupling_strength: 0.68
		});
		thetaGammaApiMock.adjustSession.mockResolvedValue({
			session_id: 'tg-1',
			current_phase: 'induction',
			coupling_strength: 0.73
		});
		thetaGammaApiMock.endSession.mockResolvedValue({
			session_id: 'tg-1',
			status: 'ended'
		});
	});

	afterEach(() => cleanup());

	it('loads catalogue endpoints and renders coupling metrics', async () => {
		render(ThetaGammaCouplingPanel);

		await waitFor(() => expect(thetaGammaApiMock.protocols).toHaveBeenCalledTimes(1));
		expect(thetaGammaApiMock.couplingModes).toHaveBeenCalledTimes(1);
		expect(thetaGammaApiMock.cognitiveTargets).toHaveBeenCalledTimes(1);
		expect(thetaGammaApiMock.calculateGamma).toHaveBeenCalledWith(6, 7);

		expect(screen.getByText('Theta-Gamma Coupling')).toBeTruthy();
		await waitFor(() => expect(screen.getAllByText('Working Memory Enhancement').length).toBeGreaterThan(0));
		expect(screen.getByText('42.00 Hz')).toBeTruthy();
		expect(screen.getByText('65%')).toBeTruthy();
	});

	it('personalises and starts a session from the selected target', async () => {
		render(ThetaGammaCouplingPanel);

		await waitFor(() => expect(screen.getAllByText('Working Memory Enhancement').length).toBeGreaterThan(0));

		await fireEvent.click(screen.getByText('Personalise'));
		expect(thetaGammaApiMock.personalize).toHaveBeenCalledWith('working_memory', 10);
		await waitFor(() => expect(screen.getByText('43.40 Hz')).toBeTruthy());

		await fireEvent.click(screen.getByText('Start Session'));
		expect(thetaGammaApiMock.startSession).toHaveBeenCalledWith('working_memory', 10);
		await waitFor(() => expect(thetaGammaApiMock.sessionState).toHaveBeenCalledWith('tg-1', 0));
		expect(screen.getByText('Active coupling')).toBeTruthy();

		await fireEvent.click(screen.getByText('Increase'));
		expect(thetaGammaApiMock.adjustSession).toHaveBeenCalledWith('tg-1', 0.05);
	});

	it('shows an unavailable state when the protocol catalogue fails', async () => {
		thetaGammaApiMock.protocols.mockRejectedValueOnce(new Error('down'));

		render(ThetaGammaCouplingPanel);

		await waitFor(() => expect(screen.getByText('Theta-gamma catalogue unavailable')).toBeTruthy());
	});
});
