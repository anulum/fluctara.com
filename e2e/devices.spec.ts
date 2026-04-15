// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Device Hub E2E Tests
import { test, expect, type Page } from '@playwright/test';
import { authAndGo } from './helpers/auth';

async function mockDeviceHubApis(page: Page) {
	await page.route(/\/api\/v1\/devices(?:\/.*)?$/, async (route) => {
		const path = new URL(route.request().url()).pathname;

		if (path.endsWith('/catalog')) {
			await route.fulfill({
				json: {
					devices: [
						{ device_type: 'muse', name: 'Muse S', description: 'EEG headband adapter' }
					]
				}
			});
			return;
		}

		if (path.endsWith('/status')) {
			await route.fulfill({
				json: [
					{ device_id: 'runtime-muse', device_type: 'eeg_headband', name: 'Muse S', battery_pct: 88, rssi: -51 }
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
						{ device_id: 'bridge-muse', battery_pct: 82, rssi: -58, connected: true, last_seen: Date.now() }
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

test.describe('device hub', () => {
	test.beforeEach(async ({ page }) => {
		await mockDeviceHubApis(page);
	});

	test('renders the CCW-style device hub shell', async ({ page }) => {
		await authAndGo(page, '/app/devices');
		await page.waitForSelector('[data-test="device-hub"]', { timeout: 10000 });
		await expect(page.getByRole('heading', { level: 2, name: 'Device Hub' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Scan All' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Start All Streams' })).toBeVisible();
	});

	test('shows bridge and adapter sections', async ({ page }) => {
		await authAndGo(page, '/app/devices');
		await expect(page.getByRole('heading', { level: 3, name: 'Hardware Bridge' })).toBeVisible({ timeout: 10000 });
		await expect(page.getByRole('heading', { level: 3, name: 'Connected Devices' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 3, name: 'Runtime Adapter Catalog' })).toBeVisible();
	});
});
