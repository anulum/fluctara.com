// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Protocol Template Browser Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/svelte';

const protocolsApiMock = vi.hoisted(() => ({
	templateList: vi.fn(),
	templateCategories: vi.fn(),
	templatePopular: vi.fn(),
	templateSearch: vi.fn(),
	templateByCategory: vi.fn(),
	templateAudio: vi.fn(),
	templateSessionStart: vi.fn(),
	templateSession: vi.fn(),
	templateSessionNext: vi.fn(),
	templateSessionStop: vi.fn()
}));

const playbackMock = vi.hoisted(() => ({
	playSharedAudioBlob: vi.fn(),
	stopSharedAudioPlayback: vi.fn()
}));

vi.mock('$lib/api/endpoints', () => ({
	protocolsApi: protocolsApiMock
}));

vi.mock('$lib/ccw/runtime/audio-feed/audio-playback.svelte', () => playbackMock);

import ProtocolTemplateBrowser from '../ProtocolTemplateBrowser.svelte';

const focusTemplate = {
	id: 'deep_focus',
	name: 'Deep Focus & Flow State',
	category: 'focus',
	difficulty: 'intermediate',
	total_duration_minutes: 60,
	popularity_score: 92,
	phases: [
		{
			name: 'Activation',
			phase_type: 'induction',
			duration_minutes: 5,
			description: 'Calm alertness',
			transition_time_seconds: 30,
			frequencies: {
				carrier_hz: 400,
				beat_hz: 10,
				modulation_depth: 0.5,
				pan_frequency: 0.1,
				volume: 0.7
			}
		},
		{
			name: 'Focus Block 1',
			phase_type: 'main',
			duration_minutes: 25,
			description: 'SMR-low beta',
			transition_time_seconds: 30,
			frequencies: {
				carrier_hz: 440,
				beat_hz: 14,
				modulation_depth: 0.55,
				pan_frequency: 0.1,
				volume: 0.7
			}
		}
	]
};

describe('ProtocolTemplateBrowser', () => {
	beforeEach(() => {
		for (const mock of Object.values(protocolsApiMock)) mock.mockReset();
		playbackMock.playSharedAudioBlob.mockReset();
		playbackMock.stopSharedAudioPlayback.mockReset();

		protocolsApiMock.templateList.mockResolvedValue([focusTemplate]);
		protocolsApiMock.templateCategories.mockResolvedValue([
			{ id: 'focus', name: 'Focus', count: 1 }
		]);
		protocolsApiMock.templatePopular.mockResolvedValue([focusTemplate]);
		protocolsApiMock.templateSearch.mockResolvedValue([focusTemplate]);
		protocolsApiMock.templateByCategory.mockResolvedValue([focusTemplate]);
		protocolsApiMock.templateAudio.mockResolvedValue(new Blob(['wav'], { type: 'audio/wav' }));
		protocolsApiMock.templateSessionStart.mockResolvedValue({
			session_id: 'sess-1',
			protocol_id: 'deep_focus',
			protocol_name: 'Deep Focus & Flow State',
			user_id: 'default',
			status: 'active',
			current_phase_index: 0,
			phase_started_at: '2026-05-12T00:00:00Z',
			session_started_at: '2026-05-12T00:00:00Z',
			total_phases: 2,
			total_duration_minutes: 60,
			current_phase: focusTemplate.phases[0]
		});
		protocolsApiMock.templateSessionNext.mockResolvedValue({
			session_id: 'sess-1',
			protocol_id: 'deep_focus',
			protocol_name: 'Deep Focus & Flow State',
			user_id: 'default',
			status: 'active',
			current_phase_index: 1,
			phase_started_at: '2026-05-12T00:05:00Z',
			session_started_at: '2026-05-12T00:00:00Z',
			total_phases: 2,
			total_duration_minutes: 60,
			current_phase: focusTemplate.phases[1]
		});
		protocolsApiMock.templateSessionStop.mockResolvedValue({
			session_id: 'sess-1',
			protocol_id: 'deep_focus',
			protocol_name: 'Deep Focus & Flow State',
			user_id: 'default',
			status: 'stopped',
			current_phase_index: 1,
			phase_started_at: '2026-05-12T00:05:00Z',
			session_started_at: '2026-05-12T00:00:00Z',
			stopped_at: '2026-05-12T00:06:00Z',
			total_phases: 2,
			total_duration_minutes: 60,
			current_phase: focusTemplate.phases[1]
		});
	});

	afterEach(() => cleanup());

	it('loads categories, popular templates, and the template catalogue', async () => {
		render(ProtocolTemplateBrowser);

		await waitFor(() => expect(protocolsApiMock.templateList).toHaveBeenCalledTimes(1));
		expect(protocolsApiMock.templateCategories).toHaveBeenCalledTimes(1);
		expect(protocolsApiMock.templatePopular).toHaveBeenCalledWith(5);
		await waitFor(() =>
			expect(screen.getAllByText('Deep Focus & Flow State').length).toBeGreaterThan(0)
		);
		expect(screen.getAllByText('Focus Block 1').length).toBeGreaterThan(0);
	});

	it('searches and filters using backend template endpoints', async () => {
		render(ProtocolTemplateBrowser);

		await waitFor(() =>
			expect(screen.getAllByText('Deep Focus & Flow State').length).toBeGreaterThan(0)
		);
		await fireEvent.input(screen.getByPlaceholderText('Search pre-built protocols…'), {
			target: { value: 'focus' }
		});
		await waitFor(() => expect(protocolsApiMock.templateSearch).toHaveBeenCalledWith('focus'));

		await fireEvent.click(screen.getByText('Focus'));
		await waitFor(() => expect(protocolsApiMock.templateByCategory).toHaveBeenCalledWith('focus'));
	});

	it('starts a backend session, plays generated audio, advances, and stops', async () => {
		render(ProtocolTemplateBrowser);

		await waitFor(() =>
			expect(screen.getAllByText('Deep Focus & Flow State').length).toBeGreaterThan(0)
		);
		await fireEvent.click(screen.getByText('Start + Play'));
		expect(protocolsApiMock.templateSessionStart).toHaveBeenCalledWith('deep_focus');
		expect(protocolsApiMock.templateAudio).toHaveBeenCalledWith('deep_focus', {
			duration_s: 30,
			sample_rate: 44100,
			bit_depth: 16,
			amplitude_scale: 0.8
		});
		expect(playbackMock.playSharedAudioBlob).toHaveBeenCalledWith(
			expect.any(Blob),
			'protocol template: Deep Focus & Flow State'
		);
		await waitFor(() => expect(screen.getByText('Activation')).toBeTruthy());

		await fireEvent.click(screen.getByText('Next Phase'));
		expect(protocolsApiMock.templateSessionNext).toHaveBeenCalledWith('sess-1');
		await waitFor(() => expect(screen.getAllByText('Focus Block 1').length).toBeGreaterThan(0));

		await fireEvent.click(screen.getByText('Stop'));
		expect(protocolsApiMock.templateSessionStop).toHaveBeenCalledWith('sess-1');
		expect(playbackMock.stopSharedAudioPlayback).toHaveBeenCalledTimes(1);
	});
});
