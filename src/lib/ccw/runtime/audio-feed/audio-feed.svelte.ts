// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Shared audio feed facade
//
// Standalone synthesis pages all talk to the same low-level audio
// controller. This facade gives them a single playback path with a
// lightweight label so the app can treat generated audio as one shared
// feed instead of a pile of one-off controller calls.

import { audioController } from '$lib/audio/controller';

let currentLabel = $state<string | null>(null);
let lastPlayedAt = $state<number | null>(null);
let playing = $state(false);

export const audioFeed = {
	get volume() {
		return audioController.volume;
	},

	getAnalyserFrame() {
		return audioController.getAnalyserFrame();
	},

	getWaveformData() {
		return audioController.getWaveformData();
	},

	getFrequencyData() {
		return audioController.getFrequencyData();
	},

	get currentLabel() {
		return currentLabel;
	},

	get lastPlayedAt() {
		return lastPlayedAt;
	},

	get playing() {
		return playing;
	},

	setVolume(volume: number) {
		audioController.setVolume(volume);
	},

	setOutputDevice(deviceId: string) {
		void audioController.setOutputDevice(deviceId);
	},

	async playBlob(blob: Blob, label = 'audio feed') {
		currentLabel = label;
		lastPlayedAt = Date.now();
		await audioController.playWav(blob);
		playing = true;
	},

	async crossfadeTo(blob: Blob, seconds: number, label = currentLabel ?? 'audio feed') {
		currentLabel = label;
		lastPlayedAt = Date.now();
		await audioController.crossfadeTo(blob, seconds);
		playing = true;
	},

	resume(blob: Blob) {
		audioController.resume(blob);
		playing = true;
	},

	stop() {
		audioController.stop();
		playing = false;
	},

	pause() {
		audioController.pause();
		playing = false;
	}
};
