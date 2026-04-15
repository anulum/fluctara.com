// SPDX-License-Identifier: AGPL-3.0-or-later
// Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Dedicated CCW Entrypoint E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

const dedicatedRoutes = [
	{ path: '/atlas', heading: 'Body Atlas' },
	{ path: '/biofeedback', heading: 'Biofeedback' },
	{ path: '/biometric-dashboard', heading: 'Biometric Dashboard' },
	{ path: '/lazarus', heading: 'Lazarus System' },
	{ path: '/multiperson-session', heading: 'Multiperson Session' },
	{ path: '/onboarding', heading: 'Get Started with Fluctara' },
	{ path: '/settings', heading: 'Settings' }
] as const;

for (const route of dedicatedRoutes) {
	test(`renders ${route.path} inside the CCW workspace shell`, async ({ page }) => {
		await authAndGo(page, route.path);
		await page.waitForSelector('[data-test="ccw-shell"]', { timeout: 10000 });
		await expect(page.getByRole('heading', { level: 2, name: route.heading })).toBeVisible();
		await expect(page.locator('[data-test="workspace-rail"]')).toBeVisible();
	});
}

test('workspace rail exposes dedicated CCW entrypoints', async ({ page }) => {
	await authAndGo(page, '/app');
	const rail = page.locator('[data-test="workspace-rail"]');
	await expect(rail.locator('a[href="/atlas"]')).toBeVisible();
	await expect(rail.locator('a[href="/biofeedback"]')).toBeVisible();
	await expect(rail.locator('a[href="/biometric-dashboard"]')).toBeVisible();
	await expect(rail.locator('a[href="/lazarus"]')).toBeVisible();
	await expect(rail.locator('a[href="/multiperson-session"]')).toBeVisible();
	await expect(rail.locator('a[href="/onboarding"]')).toBeVisible();
	await expect(rail.locator('a[href="/settings"]')).toBeVisible();
});
