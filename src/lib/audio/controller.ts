let ctx: AudioContext | null = null;
let source: AudioBufferSourceNode | null = null;
let gainNode: GainNode | null = null;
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
		this.stop();

		gainNode = ac.createGain();
		gainNode.connect(ac.destination);

		source = ac.createBufferSource();
		source.buffer = buf;
		source.connect(gainNode);
		source.start(0, pauseOffset);
		startTime = ac.currentTime - pauseOffset;
		playing = true;
	},

	pause() {
		if (!playing || !ctx || !source) return;
		pauseOffset = ctx.currentTime - startTime;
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
