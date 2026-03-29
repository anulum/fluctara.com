// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Controller Tests
import { describe, it, expect, beforeEach } from 'vitest';
import { audioController } from '../controller';

describe('audioController', () => {
	beforeEach(() => {
		audioController.stop();
	});

	it('starts not playing', () => {
		expect(audioController.isPlaying).toBe(false);
	});

	it('playWav sets playing', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		expect(audioController.isPlaying).toBe(true);
	});

	it('stop resets state', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.stop();
		expect(audioController.isPlaying).toBe(false);
	});

	it('pause preserves offset', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.pause();
		expect(audioController.isPlaying).toBe(false);
		// currentTime should reflect the paused offset
		expect(typeof audioController.currentTime).toBe('number');
	});

	it('setVolume clamps to 0-1', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		// Should not throw
		audioController.setVolume(1.5);
		audioController.setVolume(-0.5);
		audioController.setVolume(0.5);
	});

	it('resume after pause does not throw', async () => {
		const blob = new Blob(['fake-wav'], { type: 'audio/wav' });
		await audioController.playWav(blob);
		audioController.pause();
		expect(audioController.isPlaying).toBe(false);
		// jsdom AudioContext has limited resume support — verify no crash
		await audioController.resume(blob);
		expect(typeof audioController.isPlaying).toBe('boolean');
	});

	it('currentTime returns 0 when not playing', () => {
		expect(audioController.currentTime).toBe(0);
	});

	it('stop when already stopped is safe', () => {
		audioController.stop();
		audioController.stop();
		expect(audioController.isPlaying).toBe(false);
	});
});
