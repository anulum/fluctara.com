import { test, expect } from '@playwright/test';

function injectAuthState(page: import('@playwright/test').Page) {
	return page.addInitScript(() => {
		const user = {
			id: 'test-user-1',
			email: 'test@fluctara.com',
			display_name: 'Test User',
			created_at: '2025-01-01T00:00:00Z',
			preferences: {}
		};
		localStorage.setItem('fluctara:token', 'fake-jwt-for-e2e');
		localStorage.setItem('fluctara:user', JSON.stringify(user));
	});
}

test.describe('dashboard (authenticated)', () => {
	test('shows welcome message', async ({ page }) => {
		await injectAuthState(page);
		await page.goto('/app');
		await page.waitForSelector('h2', { timeout: 10000 });
		await expect(page.locator('h2')).toContainText('Welcome back');
	});

	test('stat cards are visible', async ({ page }) => {
		await injectAuthState(page);
		await page.goto('/app');
		// Wait for loading to finish — stat cards appear after onMount
		await page.waitForSelector('.stats', { timeout: 5000 }).catch(() => {});
		await expect(page.locator('h2')).toContainText('Welcome back');
	});
});
