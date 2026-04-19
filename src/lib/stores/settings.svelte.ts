// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Settings Store
// Audio cascade wiring
import { audioController } from '$lib/audio/controller';
import type { BitDepth, SampleRate } from '$lib/types/api';

const STORAGE_KEY = 'fluctara:settings';
const DEFAULT_API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';
const DEFAULT_SAMPLE_RATE: SampleRate = 44100;
const DEFAULT_BIT_DEPTH: BitDepth = 16;

export const SAMPLE_RATES: ReadonlyArray<SampleRate> = [
	44100, 48000, 88200, 96000, 176400, 192000
];
export const BIT_DEPTHS: ReadonlyArray<BitDepth> = [16, 24, 32];

export interface SettingsState {
	apiUrl: string;
	audioOutputId: string;
	audioSampleRate: SampleRate;
	audioBitDepth: BitDepth;
}

function coerceSampleRate(value: unknown): SampleRate {
	const n = Number(value);
	return (SAMPLE_RATES as ReadonlyArray<number>).includes(n) ? (n as SampleRate) : DEFAULT_SAMPLE_RATE;
}

function coerceBitDepth(value: unknown): BitDepth {
	const n = Number(value);
	return (BIT_DEPTHS as ReadonlyArray<number>).includes(n) ? (n as BitDepth) : DEFAULT_BIT_DEPTH;
}

function load(): SettingsState {
	const fallback: SettingsState = {
		apiUrl: DEFAULT_API_URL,
		audioOutputId: '',
		audioSampleRate: DEFAULT_SAMPLE_RATE,
		audioBitDepth: DEFAULT_BIT_DEPTH
	};
	if (typeof localStorage === 'undefined') return fallback;
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (!raw) return fallback;
		const parsed = JSON.parse(raw) as Partial<SettingsState>;
		return {
			apiUrl: typeof parsed.apiUrl === 'string' ? parsed.apiUrl : DEFAULT_API_URL,
			audioOutputId: typeof parsed.audioOutputId === 'string' ? parsed.audioOutputId : '',
			audioSampleRate: coerceSampleRate(parsed.audioSampleRate),
			audioBitDepth: coerceBitDepth(parsed.audioBitDepth)
		};
	} catch { /* corrupt data */ }
	return fallback;
}

function save(s: SettingsState) {
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
	}
}

const initial = load();
let apiUrl = $state(initial.apiUrl);
let audioOutputId = $state(initial.audioOutputId);
let audioSampleRate = $state<SampleRate>(initial.audioSampleRate);
let audioBitDepth = $state<BitDepth>(initial.audioBitDepth);

void audioController.setOutputDevice(initial.audioOutputId);

function snapshot(): SettingsState {
	return { apiUrl, audioOutputId, audioSampleRate, audioBitDepth };
}

export const settings = {
	get apiUrl() { return apiUrl; },
	set apiUrl(v: string) { apiUrl = v; save(snapshot()); },
	get audioOutputId() { return audioOutputId; },
	set audioOutputId(v: string) {
		audioOutputId = v;
		save(snapshot());
		void audioController.setOutputDevice(v);
	},
	get audioSampleRate() { return audioSampleRate; },
	set audioSampleRate(v: SampleRate) { audioSampleRate = v; save(snapshot()); },
	get audioBitDepth() { return audioBitDepth; },
	set audioBitDepth(v: BitDepth) { audioBitDepth = v; save(snapshot()); },
	reset() {
		apiUrl = DEFAULT_API_URL;
		audioOutputId = '';
		audioSampleRate = DEFAULT_SAMPLE_RATE;
		audioBitDepth = DEFAULT_BIT_DEPTH;
		save(snapshot());
		void audioController.setOutputDevice('');
	}
};
