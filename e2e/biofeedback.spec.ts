// SPDX-License-Identifier: AGPL-3.0-or-later | Commercial license available
// © Concepts 1996–2026 Miroslav Šotek. All rights reserved.
// © Code 2020–2026 Miroslav Šotek. All rights reserved.
// ORCID: 0009-0009-3560-0851
// Contact: www.anulum.li | protoscience@anulum.li
// Fluctara — Biofeedback E2E Tests
import { test, expect } from '@playwright/test';
import { authAndGo } from './helpers/auth';

test.describe('Biofeedback page', () => {
	test('renders page title', async ({ page }) => {
		await authAndGo(page, '/app/biofeedback');
		await expect(page.locator('h2')).toHaveText('Biofeedback');
	});

	test('shows waiting state', async ({ page }) => {
		await authAndGo(page, '/app/biofeedback');
		await expect(page.locator('.waiting')).toContainText('Waiting for device data');
	});
});
