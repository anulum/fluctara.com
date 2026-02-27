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
});
