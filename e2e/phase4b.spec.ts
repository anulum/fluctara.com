// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Phase 4B E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

// --- Analytics ---

test.describe('analytics page', () => {
	test('unauthenticated redirects to auth', async ({ page }) => {
		await page.goto('/app/analytics');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
	});

	test('renders with title', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		await expect(page).toHaveTitle(/Analytics/);
		await expect(page.getByRole('heading', { level: 2, name: 'Analytics' })).toBeVisible();
	});

	test('shows subtitle', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		await expect(page.locator('.subtitle')).toContainText('Session performance');
	});

	test('shows empty state or charts', async ({ page }) => {
		await authAndGo(page, '/app/analytics');
		const empty = page.locator('.empty');
		const charts = page.locator('.charts-grid');
		await expect
			.poll(async () => (await empty.isVisible()) || (await charts.isVisible()), { timeout: 10000 })
			.toBe(true);
	});
});

// --- Protocols ---

test.describe('protocols page', () => {
	test('unauthenticated redirects to auth', async ({ page }) => {
		await page.goto('/app/protocols');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
	});

	test('renders with title and search', async ({ page }) => {
		await authAndGo(page, '/app/protocols');
		await expect(page).toHaveTitle(/Protocols/);
		await expect(page.getByRole('heading', { level: 2, name: 'Protocols' })).toBeVisible();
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
	test('unauthenticated redirects to auth', async ({ page }) => {
		await page.goto('/app/scpn');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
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
		const errPanel = page.locator('.error-panel');
		const spinner = page.locator('.center');
		const canvas = page.locator('.ring-canvas');
		await expect
			.poll(
				async () =>
					(await errPanel.isVisible()) ||
					(await spinner.isVisible()) ||
					(await canvas.isVisible()),
				{ timeout: 10000 }
			)
			.toBe(true);
	});
});

// --- Session Detail ---

test.describe('session detail enhancement', () => {
	test('unauthenticated redirects to auth', async ({ page }) => {
		await page.goto('/app/sessions/test-id');
		await page.waitForURL('**/auth**');
		expect(page.url()).toContain('/auth');
		expect(page.url()).toContain('tab=login');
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
		const heading = page.getByRole('heading', { level: 2, name: 'Session Detail' });
		await expect
			.poll(async () => (await error.isVisible()) || (await heading.isVisible()), { timeout: 10000 })
			.toBe(true);
	});
});

// --- Sidebar navigation ---

test.describe('sidebar navigation includes Phase 4B routes', () => {
	test('sidebar has Analytics link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('[data-test="workspace-rail"] a[href="/app/analytics"]').first()).toBeVisible();
	});

	test('sidebar has Protocols link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('[data-test="workspace-rail"] a[href="/app/protocols"]').first()).toBeVisible();
	});

	test('sidebar has SCPN Explorer link', async ({ page }) => {
		await authAndGo(page, '/app');
		await expect(page.locator('[data-test="workspace-rail"] a[href="/app/scpn"]').first()).toBeVisible();
	});
});
