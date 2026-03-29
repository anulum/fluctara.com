// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Biofeedback Store

export interface BiofeedbackState {
	connected: boolean;
	running: boolean;
	hrv_rmssd: number;
	hrv_sdnn: number;
	hrv_lf_hf: number;
	breathing_rate: number;
	peak_hz: number;
	eeg_bands: Record<string, number>;
	event_count: number;
}

const defaults: BiofeedbackState = {
	connected: false,
	running: false,
	hrv_rmssd: 0,
	hrv_sdnn: 0,
	hrv_lf_hf: 0,
	breathing_rate: 0,
	peak_hz: 0,
	eeg_bands: { delta: 0, theta: 0, alpha: 0, beta: 0, gamma: 0 },
	event_count: 0
};

let state = $state<BiofeedbackState>({ ...defaults });

export const biofeedback = {
	get connected() { return state.connected; },
	get running() { return state.running; },
	get hrv_rmssd() { return state.hrv_rmssd; },
	get hrv_sdnn() { return state.hrv_sdnn; },
	get hrv_lf_hf() { return state.hrv_lf_hf; },
	get breathing_rate() { return state.breathing_rate; },
	get peak_hz() { return state.peak_hz; },
	get eeg_bands() { return state.eeg_bands; },
	get event_count() { return state.event_count; },

	setConnected(v: boolean) { state.connected = v; },
	setRunning(v: boolean) { state.running = v; },

	update(data: Partial<BiofeedbackState>) {
		if (data.hrv_rmssd !== undefined) state.hrv_rmssd = data.hrv_rmssd;
		if (data.hrv_sdnn !== undefined) state.hrv_sdnn = data.hrv_sdnn;
		if (data.hrv_lf_hf !== undefined) state.hrv_lf_hf = data.hrv_lf_hf;
		if (data.breathing_rate !== undefined) state.breathing_rate = data.breathing_rate;
		if (data.peak_hz !== undefined) state.peak_hz = data.peak_hz;
		if (data.eeg_bands !== undefined) state.eeg_bands = data.eeg_bands;
		state.event_count++;
	},

	reset() {
		Object.assign(state, { ...defaults });
	}
};
