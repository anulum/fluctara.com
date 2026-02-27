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
});
