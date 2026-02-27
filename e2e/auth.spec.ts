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
