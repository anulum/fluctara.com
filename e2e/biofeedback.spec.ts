// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Biofeedback E2E Tests
import { test, expect, type Page } from '@playwright/test';
import { authAndGo } from './helpers/auth';

async function mockDeviceHubApis(page: Page) {
	await page.route(/\/api\/v1\/devices(?:\/.*)?$/, async (route) => {
		const path = new URL(route.request().url()).pathname;

		if (path.endsWith('/catalog')) {
			await route.fulfill({
				json: {
					devices: [{ device_type: 'muse', name: 'Muse S', description: 'EEG headband adapter' }]
				}
			});
			return;
		}

		if (path.endsWith('/status')) {
			await route.fulfill({
				json: [
					{
						device_id: 'runtime-muse',
						device_type: 'eeg_headband',
						name: 'Muse S',
						battery_pct: 88,
						rssi: -51
					}
				]
			});
			return;
		}

		if (path.endsWith('/data/aggregated')) {
			await route.fulfill({
				json: {
					aggregated: { heart_rate_mean: 64, hrv_mean: 42.2 }
				}
			});
			return;
		}

		if (path.endsWith('/data')) {
			await route.fulfill({
				json: {
					heart_rate: 64,
					hrv_rmssd: 42.2,
					spo2: 98,
					temperature: 36.8,
					eda: 4.2,
					eeg_bands: { delta: 0.2, theta: 0.18, alpha: 0.33, beta: 0.19, gamma: 0.1 }
				}
			});
			return;
		}

		if (path.endsWith('/dashboard')) {
			await route.fulfill({
				json: {
					service: 'Hardware Bridge',
					phase: 16,
					devices_connected: 1,
					devices_streaming: 1
				}
			});
			return;
		}

		if (path.endsWith('/health')) {
			await route.fulfill({
				json: {
					devices: [
						{
							device_id: 'bridge-muse',
							battery_pct: 82,
							rssi: -58,
							connected: true,
							last_seen: Date.now()
						}
					]
				}
			});
			return;
		}

		if (path === '/api/v1/devices') {
			await route.fulfill({
				json: {
					devices: [
						{
							device_id: 'bridge-muse',
							type: 'eeg',
							model: 'Muse 2',
							connected: true,
							battery_pct: 82,
							rssi: -58,
							port: '/dev/ttyUSB0'
						}
					]
				}
			});
			return;
		}

		await route.fulfill({ json: {} });
	});

	await page.route(/\/api\/v3\/devices(?:\/.*)?$/, async (route) => {
		const path = new URL(route.request().url()).pathname;

		if (path.endsWith('/available')) {
			await route.fulfill({
				json: {
					eeg: ['Muse S'],
					ble: ['Polar H10']
				}
			});
			return;
		}

		if (path.endsWith('/eeg/supported')) {
			await route.fulfill({
				json: {
					devices: [{ name: 'Muse S', channels: 4, sample_rate: 256 }]
				}
			});
			return;
		}

		if (path.endsWith('/ble/scan')) {
			await route.fulfill({
				json: {
					devices: [{ name: 'Polar H10', address: 'AA:BB:CC:DD', rssi: -60 }]
				}
			});
			return;
		}

		if (path.endsWith('/status')) {
			await route.fulfill({
				json: {
					service: 'Hardware Bridge',
					phase: 16,
					devices_connected: 1,
					devices_streaming: 1
				}
			});
			return;
		}

		if (path.endsWith('/data/current')) {
			await route.fulfill({
				json: {
					samples: { hrv_rmssd: 42.2 }
				}
			});
			return;
		}

		if (path.endsWith('/data/hrv')) {
			await route.fulfill({
				json: {
					hrv_rmssd: 42.2,
					hrv_sdnn: 51.4,
					hrv_lf_hf: 1.3
				}
			});
			return;
		}

		if (path.endsWith('/data/heart-rate')) {
			await route.fulfill({
				json: {
					heart_rate: 64,
					spo2: 98
				}
			});
			return;
		}

		if (path.endsWith('/libraries/status')) {
			await route.fulfill({
				json: {
					libraries: {
						brainflow: { installed: true, version: '5.12.1' }
					}
				}
			});
			return;
		}

		if (path.endsWith('/serial-ports')) {
			await route.fulfill({
				json: {
					ports: [{ path: '/dev/ttyUSB0', description: 'USB EEG bridge' }]
				}
			});
			return;
		}

		await route.fulfill({ json: {} });
	});
}

async function mockClosedLoopCompatApis(page: Page) {
	let loopState = 'idle';
	let aggressiveness = 0.6;
	let totalSamples = 12;
	let successfulAdaptations = 2;
	let adaptationHistory = [
		{
			rule_id: 'hrv_stabiliser',
			parameter: 'binaural_frequency',
			expected_effect: 'Raise coherence',
			target_value: 10.8,
			timestamp: 1713174000
		},
		{
			rule_id: 'stress_dampener',
			parameter: 'amplitude',
			expected_effect: 'Reduce sympathetic overdrive',
			target_value: 0.62,
			timestamp: 1713174060
		}
	];
	let signatureHistory = [
		{
			coherence_index: 0.54,
			relaxation_index: 0.61,
			stress_level: 0.38,
			focus_index: 0.47,
			flow_probability: 0.41,
			recovery_state: 0.56,
			source_count: 2,
			data_quality: 0.92,
			timestamp: 1713174000
		},
		{
			coherence_index: 0.63,
			relaxation_index: 0.67,
			stress_level: 0.31,
			focus_index: 0.52,
			flow_probability: 0.49,
			recovery_state: 0.61,
			source_count: 2,
			data_quality: 0.95,
			timestamp: 1713174060
		}
	];

	const rules = [
		{
			rule_id: 'hrv_stabiliser',
			name: 'HRV Stabiliser',
			trigger_metric: 'coherence_index',
			condition: '<',
			threshold: 0.55,
			parameter: 'binaural_frequency',
			adjustment: '+0.6Hz'
		},
		{
			rule_id: 'stress_dampener',
			name: 'Stress Dampener',
			trigger_metric: 'stress_level',
			condition: '>',
			threshold: 0.45,
			parameter: 'amplitude',
			adjustment: '-0.08'
		}
	];

	function statusPayload() {
		return {
			state: loopState,
			signature: signatureHistory[signatureHistory.length - 1],
			parameters: {
				aggressiveness,
				binaural_frequency: 10.2,
				amplitude: 0.64,
				verification_window: 12
			},
			metrics: {
				uptime_seconds: 420,
				total_samples: totalSamples,
				total_adaptations: adaptationHistory.length,
				successful_adaptations: successfulAdaptations
			}
		};
	}

	await page.route(/\/api\/v2\/closedloop(?:\/.*)?$/, async (route) => {
		const url = new URL(route.request().url());
		const path = url.pathname;
		const method = route.request().method();

		if (method === 'GET' && path.endsWith('/status')) {
			await route.fulfill({ json: statusPayload() });
			return;
		}

		if (method === 'GET' && path.endsWith('/rules')) {
			await route.fulfill({ json: rules });
			return;
		}

		if (method === 'GET' && path.endsWith('/history/adaptations')) {
			await route.fulfill({ json: adaptationHistory });
			return;
		}

		if (method === 'GET' && path.endsWith('/history/signatures')) {
			await route.fulfill({ json: signatureHistory });
			return;
		}

		if (method === 'POST' && path.endsWith('/start')) {
			loopState = 'running';
			await route.fulfill({ json: { message: 'Closed-loop calibration started' } });
			return;
		}

		if (method === 'POST' && path.endsWith('/stop')) {
			loopState = 'idle';
			await route.fulfill({ json: { message: 'Closed-loop engine stopped' } });
			return;
		}

		if (method === 'POST' && path.endsWith('/ingest')) {
			totalSamples += 1;
			successfulAdaptations += 1;
			loopState = 'adapting';
			signatureHistory = [
				...signatureHistory,
				{
					coherence_index: 0.71,
					relaxation_index: 0.74,
					stress_level: 0.24,
					focus_index: 0.58,
					flow_probability: 0.57,
					recovery_state: 0.66,
					source_count: 2,
					data_quality: 0.97,
					timestamp: 1713174120
				}
			];
			adaptationHistory = [
				...adaptationHistory,
				{
					rule_id: 'coherence_boost',
					parameter: 'binaural_frequency',
					expected_effect: 'Boost entrainment lock',
					target_value: 11.1,
					timestamp: 1713174120
				}
			];
			await route.fulfill({ json: statusPayload() });
			return;
		}

		if (method === 'POST' && path.includes('/aggressiveness/')) {
			const value = Number(path.split('/').pop());
			if (Number.isFinite(value)) aggressiveness = value;
			await route.fulfill({ json: statusPayload() });
			return;
		}

		await route.fulfill({ json: {} });
	});
}

test.describe('Biofeedback page', () => {
	test.beforeEach(async ({ page }) => {
		await mockDeviceHubApis(page);
		await mockClosedLoopCompatApis(page);
	});

	test('renders the CCW-style biofeedback dashboard shell', async ({ page }) => {
		await authAndGo(page, '/app/biofeedback');
		await page.waitForSelector('[data-test="biofeedback-dashboard"]', { timeout: 10000 });
		await expect(page.getByRole('heading', { level: 2, name: 'Biofeedback Dashboard' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Start Loop' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 3, name: 'Heart Rate Trend' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 3, name: 'Adaptation Rules' })).toBeVisible();
		await expect(page.getByText('HRV Stabiliser')).toBeVisible();
	});

	test('can start the loop and surface fresh adaptation history', async ({ page }) => {
		await authAndGo(page, '/app/biofeedback');
		await page.waitForSelector('[data-test="biofeedback-dashboard"]', { timeout: 10000 });
		await page.getByRole('button', { name: 'Start Loop' }).click();
		await expect(page.getByRole('button', { name: 'Stop Loop' })).toBeVisible();
		await page.getByRole('button', { name: 'Inject Sample' }).click();
		await expect(page.getByText('coherence_boost')).toBeVisible();
		await expect(page.getByText('Boost entrainment lock')).toBeVisible();
	});
});
