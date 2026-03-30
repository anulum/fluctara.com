// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Audio Controller
let ctx: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
let currentBuffer: AudioBuffer | null = null;
let playing = false;
let pauseOffset = 0;
let startTime = 0;

function ensureContext(): AudioContext {
	if (!ctx) ctx = new AudioContext();
	return ctx;
}

export const audioController = {
	async playWav(blob: Blob) {
		const ac = ensureContext();
		if (ac.state === 'suspended') await ac.resume();

		const buf = await ac.decodeAudioData(await blob.arrayBuffer());
		currentBuffer = buf;
		this.stop();

		gainNode = ac.createGain();
		gainNode.connect(ac.destination);

		source = ac.createBufferSource();
		source.buffer = buf;
		source.loop = true;
		source.connect(gainNode);
		source.start(0, pauseOffset);
		startTime = ac.currentTime - pauseOffset;
		playing = true;
	},

	pause() {
		if (!playing || !ctx || !source) return;
		pauseOffset = (ctx.currentTime - startTime) % (currentBuffer?.duration ?? 1);
		source.stop();
		source.disconnect();
		source = null;
		playing = false;
	},

	resume(blob: Blob) {
		if (playing) return;
		this.playWav(blob);
	},

	stop() {
		if (source) {
			try { source.stop(); } catch { /* already stopped */ }
			source.disconnect();
			source = null;
		}
		playing = false;
		pauseOffset = 0;
		currentBuffer = null;
	},

	setVolume(v: number) {
		if (gainNode) gainNode.gain.value = Math.max(0, Math.min(1, v));
	},

	get isPlaying() { return playing; },
	get currentTime() {
		if (!playing || !ctx) return pauseOffset;
		return ctx.currentTime - startTime;
	}
};
