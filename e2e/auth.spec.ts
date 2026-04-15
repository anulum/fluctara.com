// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth E2E Tests
import { test, expect } from '@playwright/test';

test.describe('auth pages', () => {
	test('canonical auth route renders the login tab', async ({ page }) => {
		await page.goto('/auth?tab=login');
		await expect(page).toHaveTitle(/CCW Access/);
		await expect(page.locator('[data-test="auth-entrypoint"]')).toBeVisible();
		await expect(page.locator('[data-test="auth-tab-login"]')).toHaveAttribute('aria-selected', 'true');
		await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible();
		await expect(page.locator('input[type="password"]')).toBeVisible();
	});

	test('canonical auth route renders the register tab', async ({ page }) => {
		await page.goto('/auth?tab=register');
		await expect(page).toHaveTitle(/CCW Access/);
		await expect(page.locator('[data-test="auth-tab-register"]')).toHaveAttribute('aria-selected', 'true');
		await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible();
		await expect(page.locator('input[type="password"]')).toBeVisible();
	});

	test('legacy /login and /register routes still render the new auth entrypoint', async ({ page }) => {
		await page.goto('/login');
		await expect(page.locator('[data-test="auth-entrypoint"]')).toBeVisible();
		await page.goto('/register');
		await expect(page.locator('[data-test="auth-entrypoint"]')).toBeVisible();
	});

	test('unauthenticated /app redirects to /auth', async ({ page }) => {
		await page.goto('/app');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
	});

	test('landing flow reaches canonical auth tabs', async ({ page }) => {
		await page.goto('/');
		await page.click('a[href="/auth?tab=register"]');
		await expect(page.locator('[data-test="auth-tab-register"]')).toHaveAttribute('aria-selected', 'true');
		await page.click('[data-test="auth-tab-login"]');
		await expect(page.locator('[data-test="auth-tab-login"]')).toHaveAttribute('aria-selected', 'true');
	});
});
