import type { PlaybackState, EVSSnapshot, EntrainmentSnapshot, Protocol } from '$lib/types/api';

let playbackState = $state<PlaybackState>('idle');
let elapsed = $state(0);
let evsScore = $state(0);
let evsVerified = $state(false);
let protocol = $state<Protocol | null>(null);
let phase = $state<EntrainmentSnapshot | null>(null);
let latestEvs = $state<EVSSnapshot | null>(null);

export const session = {
	get playbackState() { return playbackState; },
	set playbackState(v: PlaybackState) { playbackState = v; },

	get elapsed() { return elapsed; },
	set elapsed(v: number) { elapsed = v; },

	get evsScore() { return evsScore; },
	set evsScore(v: number) { evsScore = v; },

	get evsVerified() { return evsVerified; },
	set evsVerified(v: boolean) { evsVerified = v; },

	get protocol() { return protocol; },
	set protocol(v: Protocol | null) { protocol = v; },

	get phase() { return phase; },
	set phase(v: EntrainmentSnapshot | null) { phase = v; },

	get latestEvs() { return latestEvs; },
	set latestEvs(v: EVSSnapshot | null) { latestEvs = v; },

	reset() {
		playbackState = 'idle';
		elapsed = 0;
		evsScore = 0;
		evsVerified = false;
		protocol = null;
		phase = null;
		latestEvs = null;
	}
};
