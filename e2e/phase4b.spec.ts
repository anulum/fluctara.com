// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Phase 4B E2E Tests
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

// --- Analytics ---

test.describe('analytics page', () => {
	test('unauthenticated redirects to login', async ({ page }) => {
		await page.goto('/app/analytics');
		await page.waitForURL('**/login');
		expect(page.url()).toContain('/login');
	});

	test('renders with title', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		await expect(page).toHaveTitle(/Analytics/);
		await expect(page.locator('h2')).toContainText('Analytics');
	});

	test('shows subtitle', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		await expect(page.locator('.subtitle')).toContainText('Session performance');
	});

	test('shows empty state or charts', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		const empty = page.locator('.empty');
		const charts = page.locator('.charts-grid');
		// One of the two should be visible depending on data
		const isVisible = await empty.isVisible() || await charts.isVisible();
		expect(isVisible).toBe(true);
	});
});

// --- Protocols ---

test.describe('protocols page', () => {
	test('unauthenticated redirects to login', async ({ page }) => {
		await page.goto('/app/protocols');
		await page.waitForURL('**/login');
		expect(page.url()).toContain('/login');
	});

	test('renders with title and search', async ({ page }) => {
		await authAndGo(page, '/app/protocols');
		await expect(page).toHaveTitle(/Protocols/);
		await expect(page.locator('h2')).toContainText('Protocols');
	});

	test('has an All filter chip', async ({ page }) => {
		await authAndGo(page, '/app/protocols');
		await expect(page.locator('.chip').first()).toContainText('All');
	});

	test('search input accepts text', async ({ page }) => {
		await authAndGo(page, '/app/protocols');
		const input = page.locator('input[placeholder*="Search"]');
		await expect(input).toBeVisible();
		await input.fill('gamma');
		expect(await input.inputValue()).toBe('gamma');
	});

	test('subtitle describes the page', async ({ page }) => {
		await authAndGo(page, '/app/protocols');
		await expect(page.locator('.subtitle')).toContainText('Browse');
	});
});

// --- SCPN Explorer ---

test.describe('SCPN explorer page', () => {
	test('unauthenticated redirects to login', async ({ page }) => {
		await page.goto('/app/scpn');
		await page.waitForURL('**/login');
		expect(page.url()).toContain('/login');
	});

	test('renders with title', async ({ page }) => {
		await authAndGo(page, '/app/scpn');
		await expect(page).toHaveTitle(/SCPN Explorer/);
	});

	test('shows subtitle describing oscillators', async ({ page }) => {
		await authAndGo(page, '/app/scpn');
		await expect(page.locator('.subtitle')).toContainText('coupled oscillator');
	});

	test('shows error panel or canvas', async ({ page }) => {
		await authAndGo(page, '/app/scpn');
		// Without backend, shows error panel or spinner
		const errPanel = page.locator('.error-panel');
		const spinner = page.locator('.center');
		const canvas = page.locator('.ring-canvas');
		const any = await errPanel.isVisible() || await spinner.isVisible() || await canvas.isVisible();
		expect(any).toBe(true);
	});
});

// --- Session Detail ---

test.describe('session detail enhancement', () => {
	test('unauthenticated redirects to login', async ({ page }) => {
		await page.goto('/app/sessions/test-id');
		await page.waitForURL('**/login');
		expect(page.url()).toContain('/login');
	});

	test('renders with title', async ({ page }) => {
		await authAndGo(page, '/app/sessions/test-id');
		await expect(page).toHaveTitle(/Session Detail/);
	});

	test('shows back link to sessions list', async ({ page }) => {
		await authAndGo(page, '/app/sessions/test-id');
		await expect(page.locator('a.back')).toContainText('Sessions');
	});

	test('shows error or session data', async ({ page }) => {
		await authAndGo(page, '/app/sessions/test-id');
		const error = page.locator('.error-msg');
		const heading = page.locator('h2');
		const isVisible = await error.isVisible() || await heading.isVisible();
		expect(isVisible).toBe(true);
	});
});

// --- Sidebar navigation ---

test.describe('sidebar navigation includes Phase 4B routes', () => {
	test('sidebar has Analytics link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('a[href="/app/analytics"]')).toBeVisible();
	});

	test('sidebar has Protocols link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('a[href="/app/protocols"]')).toBeVisible();
	});

	test('sidebar has SCPN Explorer link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('a[href="/app/scpn"]')).toBeVisible();
	});
});
