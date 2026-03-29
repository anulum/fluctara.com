// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Export E2E Tests
import { test, expect } from '@playwright/test';

function authenticateViaLocalStorage(page: import('@playwright/test').Page) {
	return page.evaluate(() => {
		localStorage.setItem('fluctara:token', 'test-jwt');
		localStorage.setItem(
			'fluctara:user',
			JSON.stringify({
				id: '1',
				email: 'test@test.com',
				display_name: 'Test',
				created_at: '2026-01-01',
				preferences: {}
			})
		);
	});
}

async function authAndGo(page: import('@playwright/test').Page, path: string) {
	await page.goto('/login');
	await authenticateViaLocalStorage(page);
	await page.goto(path);
}

test.describe('Export page', () => {
	test('renders page title', async ({ page }) => {
		await authAndGo(page, '/app/export');
		await expect(page.locator('h2')).toHaveText('Export Sessions');
	});

	test('shows format picker with CSV and JSON', async ({ page }) => {
		await authAndGo(page, '/app/export');
		const csv = page.locator('input[type="radio"][value="csv"]');
		const json = page.locator('input[type="radio"][value="json"]');
		await expect(csv).toBeAttached();
		await expect(json).toBeAttached();
	});
});
