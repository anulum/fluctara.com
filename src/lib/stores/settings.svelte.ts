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

export const settings = {
	get apiUrl() { return apiUrl; },
	set apiUrl(v: string) { apiUrl = v; save({ apiUrl, audioOutputId }); },
	get audioOutputId() { return audioOutputId; },
	set audioOutputId(v: string) { audioOutputId = v; save({ apiUrl, audioOutputId }); },
	reset() {
		apiUrl = DEFAULT_API_URL;
		audioOutputId = '';
		save({ apiUrl, audioOutputId });
	}
};
