// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Quality Picker Tests
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/svelte';

const audioControllerMock = vi.hoisted(() => ({
	setOutputDevice: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('$lib/audio/controller', () => ({
	audioController: audioControllerMock
}));

import AudioQualityPicker from '../AudioQualityPicker.svelte';
import { settings } from '$lib/stores/settings.svelte';

describe('AudioQualityPicker', () => {
	afterEach(() => cleanup());

	beforeEach(() => {
		localStorage.clear();
		audioControllerMock.setOutputDevice.mockClear();
		settings.reset();
	});

	it('roundtrips sample rate and bit depth through the settings store', async () => {
		const { unmount } = render(AudioQualityPicker);
		const [rateSelect, depthSelect] = screen.getAllByRole('combobox') as HTMLSelectElement[];

		await fireEvent.change(rateSelect, { target: { value: '96000' } });
		await fireEvent.change(depthSelect, { target: { value: '32' } });

		expect(settings.audioSampleRate).toBe(96_000);
		expect(settings.audioBitDepth).toBe(32);

		const stored = JSON.parse(localStorage.getItem('fluctara:settings') ?? '{}');
		expect(stored.audioSampleRate).toBe(96_000);
		expect(stored.audioBitDepth).toBe(32);

		unmount();
		render(AudioQualityPicker);
		const [reloadedRate, reloadedDepth] = screen.getAllByRole('combobox') as HTMLSelectElement[];

		expect(reloadedRate.value).toBe('96000');
		expect(reloadedDepth.value).toBe('32');
	});
});
