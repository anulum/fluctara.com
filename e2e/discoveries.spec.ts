// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Discoveries + Readiness E2E Tests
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

test.describe('Discoveries page', () => {
	test('renders page title', async ({ page }) => {
		await authAndGo(page, '/app/discoveries');
		await expect(page.locator('h2')).toHaveText('Your Discoveries');
	});

	test('shows subtitle', async ({ page }) => {
		await authAndGo(page, '/app/discoveries');
		await expect(page.locator('.subtitle')).toContainText('Cross-domain patterns');
	});
});

test.describe('Player page has readiness', () => {
	test('player page renders', async ({ page }) => {
		await authAndGo(page, '/app/player');
		await expect(page.locator('.player-page')).toBeVisible();
	});
});

test.describe('Sidebar navigation', () => {
	test('discoveries link present', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('a[href="/app/discoveries"]')).toBeVisible();
	});
});
