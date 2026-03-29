// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Group Session E2E Tests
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

test.describe('Group session page', () => {
	test('renders page title', async ({ page }) => {
		await authAndGo(page, '/app/group');
		await expect(page.locator('h2')).toHaveText('Group Session');
	});

	test('shows create and join tabs', async ({ page }) => {
		await authAndGo(page, '/app/group');
		await expect(page.locator('[role="tab"]')).toHaveCount(2);
		await expect(page.locator('[role="tab"]').first()).toHaveText('Create');
		await expect(page.locator('[role="tab"]').last()).toHaveText('Join');
	});

	test('join tab has room code input', async ({ page }) => {
		await authAndGo(page, '/app/group');
		await page.locator('[role="tab"]').last().click();
		await expect(page.locator('input[placeholder="e.g. abc-123"]')).toBeVisible();
	});
});
