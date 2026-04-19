// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Settings Store
// Audio cascade wiring
import { audioController } from '$lib/audio/controller';

const STORAGE_KEY = 'fluctara:settings';
const DEFAULT_API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

interface SettingsState {
	apiUrl: string;
	audioOutputId: string;
}

function load(): SettingsState {
	if (typeof localStorage === 'undefined') return { apiUrl: DEFAULT_API_URL, audioOutputId: '' };
	try {
		const raw = localStorage.getItem(STORAGE_KEY);
		if (raw) return JSON.parse(raw);
	} catch { /* corrupt data */ }
	return { apiUrl: DEFAULT_API_URL, audioOutputId: '' };
}

function save(s: SettingsState) {
	if (typeof localStorage !== 'undefined') {
		localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
	}
}

const initial = load();
let apiUrl = $state(initial.apiUrl);
let audioOutputId = $state(initial.audioOutputId);

void audioController.setOutputDevice(initial.audioOutputId);

function snapshot(): SettingsState {
	return { apiUrl, audioOutputId };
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
	reset() {
		apiUrl = DEFAULT_API_URL;
		audioOutputId = '';
		save(snapshot());
		void audioController.setOutputDevice('');
	}
};
