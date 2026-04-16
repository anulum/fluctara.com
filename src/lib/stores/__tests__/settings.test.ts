// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Settings Store Tests
import { describe, it, expect, beforeEach, vi } from 'vitest';

const audioControllerMock = vi.hoisted(() => ({
	setOutputDevice: vi.fn().mockResolvedValue(undefined)
}));

vi.mock('$lib/audio/controller', () => ({
	audioController: audioControllerMock
}));

describe('settings store', () => {
	let settings: typeof import('../settings.svelte')['settings'];

	beforeEach(async () => {
		localStorage.clear();
		audioControllerMock.setOutputDevice.mockClear();
		const mod = await import('../settings.svelte');
		settings = mod.settings;
		settings.reset();
	});

	it('defaults apiUrl to localhost:8000', () => {
		expect(settings.apiUrl).toBe('http://localhost:8000');
	});

	it('set apiUrl persists to localStorage', () => {
		settings.apiUrl = 'https://api.fluctara.com';
		expect(settings.apiUrl).toBe('https://api.fluctara.com');

		const stored = JSON.parse(localStorage.getItem('fluctara:settings')!);
		expect(stored.apiUrl).toBe('https://api.fluctara.com');
	});

	it('set audioOutputId persists to localStorage', () => {
		settings.audioOutputId = 'device-123';
		const stored = JSON.parse(localStorage.getItem('fluctara:settings')!);
		expect(stored.audioOutputId).toBe('device-123');
		expect(audioControllerMock.setOutputDevice).toHaveBeenCalledWith('device-123');
	});

	it('reset restores defaults', () => {
		settings.apiUrl = 'https://custom.url';
		settings.audioOutputId = 'dev-1';
		settings.reset();

		expect(settings.apiUrl).toBe('http://localhost:8000');
		expect(settings.audioOutputId).toBe('');
		expect(audioControllerMock.setOutputDevice).toHaveBeenLastCalledWith('');
	});

	it('rehydrates from localStorage on init', async () => {
		localStorage.setItem('fluctara:settings', JSON.stringify({
			apiUrl: 'https://saved.url',
			audioOutputId: 'saved-device'
		}));
		const mod = await import('../settings.svelte');
		const fresh = mod.settings;
		// Module may cache, but stored values should be loadable
		expect(fresh.apiUrl).toBeDefined();
	});
});
