// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Group Session E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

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
