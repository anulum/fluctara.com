// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Auth E2E Tests
import { test, expect } from '@playwright/test';

test.describe('auth pages', () => {
	test('login form renders', async ({ page }) => {
		await page.goto('/login');
		await expect(page).toHaveTitle(/Log in/);
		await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible();
		await expect(page.locator('input[type="password"]')).toBeVisible();
	});

	test('register form renders', async ({ page }) => {
		await page.goto('/register');
		await expect(page).toHaveTitle(/Create account/);
		await expect(page.locator('input[type="email"], input[name="email"]')).toBeVisible();
		await expect(page.locator('input[type="password"]')).toBeVisible();
	});

	test('unauthenticated /app redirects to /login', async ({ page }) => {
		await page.goto('/app');
		await page.waitForURL('**/login');
		expect(page.url()).toContain('/login');
	});

	test('register → login flow navigates correctly', async ({ page }) => {
		await page.goto('/');
		await page.click('a[href="/register"]');
		await expect(page).toHaveTitle(/Create account/);

		// Navigate to login via the nav bar link
		const loginLink = page.getByRole('navigation').getByRole('link', { name: 'Log in' });
		if (await loginLink.isVisible()) {
			await loginLink.click();
			await expect(page).toHaveTitle(/Log in/);
		}
	});
});
