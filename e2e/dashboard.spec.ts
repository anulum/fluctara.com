// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dashboard E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

test.describe('dashboard (authenticated)', () => {
	test('shows the CCW operator workspace shell', async ({ page }) => {
		await authAndGo(page, '/app');
		await page.waitForSelector('[data-test="ccw-shell"]', { timeout: 10000 });
		await expect(page.getByRole('heading', { level: 1, name: 'CCW Operator Workspace' })).toBeVisible();
		await expect(page.locator('[data-test="workspace-rail"]')).toBeVisible();
		await expect(page.locator('[data-test="workspace-proof-pill"]')).toBeVisible();
		await expect(page.locator('[data-test="workspace-proof-pill"]')).toContainText('EVS Proof');
	});

	test('shows the operator station grid', async ({ page }) => {
		await authAndGo(page, '/app');
		await page.waitForSelector('.station-grid', { timeout: 10000 });
		await expect(page.locator('.station-grid a[href="/app/player"]')).toBeVisible();
		await expect(page.locator('.surface-grid a[href="/atlas"]')).toBeVisible();
	});
});
