// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Biofeedback Store Tests
import { describe, it, expect, beforeEach } from 'vitest';

describe('biofeedback store', () => {
	let biofeedback: typeof import('$lib/stores/biofeedback.svelte')['biofeedback'];

	beforeEach(async () => {
		const mod = await import('$lib/stores/biofeedback.svelte');
		biofeedback = mod.biofeedback;
		biofeedback.reset();
	});

	it('starts with defaults', () => {
		expect(biofeedback.connected).toBe(false);
		expect(biofeedback.running).toBe(false);
		expect(biofeedback.hrv_rmssd).toBe(0);
		expect(biofeedback.event_count).toBe(0);
	});

	it('updates from partial data', () => {
		biofeedback.update({ hrv_rmssd: 42.5, peak_hz: 10.2 });
		expect(biofeedback.hrv_rmssd).toBe(42.5);
		expect(biofeedback.peak_hz).toBe(10.2);
		expect(biofeedback.event_count).toBe(1);
	});

	it('tracks connection status', () => {
		biofeedback.setConnected(true);
		expect(biofeedback.connected).toBe(true);
		biofeedback.setConnected(false);
		expect(biofeedback.connected).toBe(false);
	});

	it('resets to defaults', () => {
		biofeedback.update({ hrv_rmssd: 50, breathing_rate: 16 });
		biofeedback.setConnected(true);
		biofeedback.reset();
		expect(biofeedback.hrv_rmssd).toBe(0);
		expect(biofeedback.connected).toBe(false);
		expect(biofeedback.event_count).toBe(0);
	});

	it('tracks running state', () => {
		biofeedback.setRunning(true);
		expect(biofeedback.running).toBe(true);
		biofeedback.setRunning(false);
		expect(biofeedback.running).toBe(false);
	});

	it('updates all HRV fields', () => {
		biofeedback.update({
			hrv_rmssd: 45,
			hrv_sdnn: 60,
			hrv_lf_hf: 1.2,
			breathing_rate: 14,
			peak_hz: 10.5,
		});
		expect(biofeedback.hrv_sdnn).toBe(60);
		expect(biofeedback.hrv_lf_hf).toBe(1.2);
		expect(biofeedback.breathing_rate).toBe(14);
	});

	it('updates eeg_bands', () => {
		biofeedback.update({
			eeg_bands: { delta: 1, theta: 2, alpha: 5, beta: 3, gamma: 1 },
		});
		expect(biofeedback.eeg_bands.alpha).toBe(5);
	});

	it('increments event_count on each update', () => {
		biofeedback.update({ hrv_rmssd: 10 });
		biofeedback.update({ hrv_rmssd: 20 });
		biofeedback.update({ hrv_rmssd: 30 });
		expect(biofeedback.event_count).toBe(3);
	});
});
