// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Onboarding E2E Tests
import { test, expect } from '@playwright/test';

test.describe('onboarding pages', () => {
	test('unauthenticated /app/onboarding redirects to /auth', async ({ page }) => {
		await page.goto('/app/onboarding');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
	});

	test('onboarding page renders with title', async ({ page }) => {
		// Simulate auth by setting localStorage before navigating
		await page.goto('/auth?tab=login');
		await page.evaluate(() => {
			localStorage.setItem('fluctara:token', 'test-jwt');
			localStorage.setItem(
				'fluctara:user',
				JSON.stringify({ id: '1', email: 'test@test.com', display_name: 'Test', created_at: '2026-01-01', preferences: {} })
			);
		});
		await page.goto('/app/onboarding');
		await expect(page).toHaveTitle(/Get Started/);
		await expect(page.locator('h2')).toContainText('Get Started');
	});

	test('onboarding shows step progress indicators', async ({ page }) => {
		await page.goto('/auth?tab=login');
		await page.evaluate(() => {
			localStorage.setItem('fluctara:token', 'test-jwt');
			localStorage.setItem(
				'fluctura:user',
				JSON.stringify({ id: '1', email: 'test@test.com', display_name: 'Test', created_at: '2026-01-01', preferences: {} })
			);
		});
		await page.goto('/app/onboarding');
		// Step dots should be visible
		const dots = page.locator('.step-dot');
		await expect(dots).toHaveCount(4);
	});
});

test.describe('calibration pages', () => {
	test('unauthenticated /app/calibration redirects to /auth', async ({ page }) => {
		await page.goto('/app/calibration');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
	});

	test('calibration page renders with title', async ({ page }) => {
		await page.goto('/auth?tab=login');
		await page.evaluate(() => {
			localStorage.setItem('fluctara:token', 'test-jwt');
			localStorage.setItem(
				'fluctara:user',
				JSON.stringify({ id: '1', email: 'test@test.com', display_name: 'Test', created_at: '2026-01-01', preferences: {} })
			);
		});
		await page.goto('/app/calibration');
		await expect(page).toHaveTitle(/Baseline Calibration/);
		await expect(page.locator('h2')).toContainText('Baseline Calibration');
	});

	test('calibration shows instructions and begin button', async ({ page }) => {
		await page.goto('/auth?tab=login');
		await page.evaluate(() => {
			localStorage.setItem('fluctara:token', 'test-jwt');
			localStorage.setItem(
				'fluctara:user',
				JSON.stringify({ id: '1', email: 'test@test.com', display_name: 'Test', created_at: '2026-01-01', preferences: {} })
			);
		});
		await page.goto('/app/calibration');
		await expect(page.locator('text=Before you begin')).toBeVisible();
		await expect(page.locator('text=Begin Calibration')).toBeVisible();
		await expect(page.locator('text=Skip for now')).toBeVisible();
	});
});
