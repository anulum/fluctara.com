// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Landing E2E Tests
import { test, expect } from '@playwright/test';

test.describe('landing page', () => {
	test('renders the page', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('h1')).toBeVisible();
	});

	test('has correct title', async ({ page }) => {
		await page.goto('/');
		await expect(page).toHaveTitle(/Fluctara/);
	});

	test('CTA buttons are visible', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('a.btn-primary', { hasText: 'Get started' })).toBeVisible();
		await expect(page.locator('a.btn-secondary', { hasText: 'Log in' })).toBeVisible();
	});

	test('CTA buttons point to canonical auth tabs', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('a.btn-primary')).toHaveAttribute('href', '/auth?tab=register');
		await expect(page.locator('a.btn-secondary')).toHaveAttribute('href', '/auth?tab=login');
	});
});
